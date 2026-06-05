# Waggle Desktop 前端 UI / UX 实现需求文档 v0.1

> 文档用途：提交给 Gemini / 前端实现 Agent 后，可直接用于 `waggle-desktop` 独立仓库的界面开发。  
> 产品：Waggle Desktop  
> 仓库：`waggle-desktop`  
> 目标版本：P0 / Reference Client + Dev Console + Run Inspector  
> 技术基线：Electron + Vite + React + TypeScript + `@waggle-ai/sdk`  
> 设计原则：极简主义、真实可运行、高可用、高性能、高视觉质量、长期可维护。  
> 美术基线：Waggle Icon + CrewBee 视觉系统 + CrewBeeStudio IDE-like 工作台基线。  
> 重要约束：Waggle Desktop 不是 OpenCode Desktop clone，不是完整 IDE，不是业务后台；它是 Waggle 的桌面级运行、确认、解释和治理观察界面。

---

## 0. 给 Gemini 的执行摘要

请基于本文档直接实现 `waggle-desktop` 的 P0 前端界面。实现目标不是静态 Demo，而是一个可以连接 Waggle Control Plane、选择 Project、选择 AgentPackage、创建/观察 AgentRun、处理 Confirmation、查看 RunPermissionBoundary、Trace、ToolCall、Permission Decision 和 Compatibility 的现代桌面客户端。

最终产品一句话：

> **Waggle Desktop 是 Waggle 的桌面级 Reference Client 与 Run Governance Console，让用户在 Project 上运行 AgentPackage，并清楚看到每次 AgentRun 为什么能行动、如何行动、哪些动作需要确认，以及整个过程如何被审计。**

核心差异化表达：

```text
OpenCode Desktop 让用户看见 Agent 如何读写代码。
Waggle Desktop 让用户看见 Agent 为什么被允许行动。
```

P0 实现必须满足：

```text
1. 启动 Electron 桌面应用。
2. 支持配置 / 连接 Waggle Control Plane URL。
3. 使用 @waggle-ai/sdk，而不是直接调用 Waggle core/runtime/database。
4. 支持 Project-first 入口，普通用户不需要理解 workspaceId。
5. 支持 Project 列表 / 创建 / 选择。
6. 支持 AgentPackage 选择。
7. 支持创建 Run 或打开已有 Run。
8. 支持 SSE stream；如果不可用，使用 polling fallback。
9. 支持 Run Console 显示消息流、tool call、permission、confirmation、状态。
10. 支持 Confirmation Inbox 和单个确认卡片 approve / deny。
11. 支持 RunPermissionBoundary Viewer。
12. 支持 Trace Timeline。
13. 支持 Tool Call Detail / Evidence Panel。
14. 支持 Compatibility / Doctor 页面。
15. 支持 graceful empty / loading / error / disconnected / degraded states。
16. 支持 fixture mode 进行 UI 开发，但最终主路径必须是 SDK + HTTP API。
```

明确禁止：

```text
1. 不要把 renderer 做成拥有 Node.js fs/shell 权限的执行器。
2. 不要在 Desktop 中直接执行 tool、shell、filesystem 操作。
3. 不要绕过 Control Plane / Tool Proxy / RunPermissionBoundary。
4. 不要让 UI 自己决定权限 allow / deny；UI 只能提交用户 decision。
5. 不要把 Workspace 作为普通用户主对象；Workspace 只在 Debug / Trace 中显示。
6. 不要做重型 IDE、完整代码编辑器、完整 terminal、workflow builder、marketplace。
7. 不要做高饱和 AI 渐变、蓝紫赛博霓虹、厚重游戏 3D、复杂装饰插画。
```

---

## 1. 产品定位与 P0 范围

### 1.1 Waggle Desktop 是什么

Waggle Desktop 是：

```text
Reference Client
Dev Console
Run Inspector
Run Console
Permission / Confirmation Console
RunPermissionBoundary Viewer
Trace / Audit / Evidence Viewer
Compatibility / Doctor Console
第三方产品聊天窗口和运行控制台的 UI 参考实现
```

它服务四类用户：

```text
1. Waggle 工程开发者：验证 Control Plane、SDK、Runtime Adapter、Tool Proxy、Trace/Audit 是否闭环。
2. AgentPackage 作者：调试 package mission、tool usage、permission、输出合同。
3. 外部产品接入方：学习 Project-first Run Console、Confirmation、Evidence 的 UI/UX 模式。
4. 治理 / 安全 / 运维角色：查看 RunPermissionBoundary、permission decisions、audit evidence、compatibility warning。
```

### 1.2 Waggle Desktop 不是什么

```text
不是完整 OpenCode Desktop；
不是完整 VS Code / JetBrains IDE；
不是代码编辑器产品；
不是普通 ChatGPT-like chat UI；
不是 Honeydo / CrewBeeStudio 的业务 UI；
不是权限策略编辑器；
不是 AgentPackage marketplace；
不是 runtime 调试器；
不是绕过 Control Plane 的本地执行器。
```

### 1.3 P0 主路径

P0 主路径必须非常短：

```text
Connect Server
  → Pick / Create Project
  → Pick AgentPackage
  → Start Run
  → Watch Run Stream
  → Inspect Tool Calls / Permission
  → Approve / Deny Confirmation
  → View Boundary / Trace / Evidence
  → Export Redacted Evidence JSON
```

P0 的第一交付目标不是“功能很多”，而是：

```text
真实可运行；
视觉专业；
状态清楚；
信息结构稳定；
用户始终知道 Agent 正在做什么、为什么能做、是否需要自己确认。
```

---

## 2. 与 OpenCode Desktop 的对齐与差异

### 2.1 需要吸收的 OpenCode Desktop 基线

Waggle Desktop 在体验基线上需要对齐 OpenCode Desktop / Web / TUI 已证明有效的模式：

```text
1. Desktop 是 Electron shell + shared app，而不是另一套业务逻辑。
2. Renderer 作为 client，通过 HTTP/SSE 连接本地或远程 server。
3. 支持 project/session/run 的长期工作台心智。
4. 支持消息流、工具调用、权限请求、文件 / diff / trace 类信息的可视化。
5. 左侧 rail + sidebar，中间主工作区，右侧 inspector，底部状态区。
6. 命令面板、快捷键、低摩擦 project open 是高效体验的关键。
7. Connection / Doctor / Compatibility 是开发者工具可用性的基础。
```

### 2.2 Waggle 必须不同的地方

OpenCode 是 coding-first；Waggle 是 governed Agent RunLoop。Waggle Desktop 的界面核心不是编辑器，而是运行治理：

```text
Waggle Desktop 必须突出：
- 本次 Run 绑定哪个 Project；
- 使用哪个 AgentPackage；
- 本次 RunPermissionBoundary 如何编译；
- 哪些工具 allow / ask / deny；
- 哪些工具调用已发生；
- 哪些业务效果需要 confirmation；
- Trace / Audit 如何回放；
- Worker / model / runtime 是否兼容；
- 所有证据是否已经 redacted。
```

界面主语从“文件编辑”变成“Run Governance”：

```text
OpenCode Card: command / file edit / diff / terminal result
Waggle Card: run / boundary / tool decision / confirmation / trace evidence
```

### 2.3 OpenCode Desktop 参考，但不要复制

可以参考 OpenCode Desktop 的布局、Electron 技术栈、server/client 分离和 session 工作台体验；不要复制其 coding-first 信息架构。Waggle P0 不需要做：

```text
完整 Monaco editor；
完整 xterm terminal；
完整 file tree；
完整 source control；
完整 diff management；
多窗口 IDE；
复杂 AI coding workflow。
```

P0 仅提供 lightweight file/diff/evidence preview：当 tool call 涉及 `workspace.patch`、`workspace.read`、`workspace.search` 时，右侧 inspector 可显示 path、summary、redacted input/output、diff preview。复杂编辑、accept/reject/revert 放 P1。

---

## 3. 美术风格总方向

### 3.1 视觉总定义

Waggle Desktop 的视觉方向：

> **Warm Dark Governance Workbench**  
> 一个以现代 IDE 工作台为骨架、以 Waggle dark icon 气质为主视觉、以 CrewBee warm paper / ink / honey 为品牌底色、以 cyan trace light 表示可信信号与审计路径的低噪声桌面产品。

中文定义：

> **Waggle Desktop 是一个温暖暗色、低噪声、高密度、面向 Agent Run 治理的现代桌面工作台。**

### 3.2 与 CrewBee 品牌系统的关系

CrewBee 品牌的母基调是：

```text
温暖的工程秩序；
克制的东方科技感；
warm paper / ink / honey；
细边框、编号、卡片、文件树、代码面板、流程线、review gate、completion checklist；
低噪声高级感；
不要赛博霓虹、不要蓝紫 AI 渐变、不要国潮堆叠、不要古风山水、不要卡通吉祥物。
```

Waggle Desktop 继承其中的：

```text
Ink / Honey / Fine Border / Engineering Grid / Low-noise Premium / Context Ring / Workflow Nodes / Evidence Cards
```

但需要基于自身 icon 做变化：

```text
1. 更暗：以 warm black / ink surface 为主，而不是 warm paper 大面积背景。
2. 更控制面：强调 boundary、trace、permission、audit、run timeline。
3. 更立体但克制：允许来自 Waggle icon 的 soft depth / translucent panels / honey-cyan edge light，但不要游戏化 3D。
4. 更技术：可使用细线、hex node、trace line、server block、floating panel 隐喻，但不要大面积插画。
5. 更少东方显性元素：东方感保留在线条、留白、材料温度，不使用传统符号。
```

### 3.3 Waggle Icon 视觉解读

附件 1 是 Waggle icon。实现时请将该图片作为 app icon / welcome hero / empty state watermark 的唯一主图形来源。

Icon 可提取的产品视觉语言：

```text
深色圆角容器：可信、稳定、私有化、运行控制面。
中心立方服务器：Control Plane / runtime / governed core。
左侧 amber panel：input / instruction / product context。
右侧 dark paper panel：result / artifact / evidence。
底部 hex nodes：tool / boundary / trace / audit 的可验证路径。
Honey light：行动、活力、当前 run、ask / active。
Cyan light：可信信号、trace、audit、verified path。
```

Icon 在 UI 中的使用原则：

```text
使用位置：
- macOS / Windows / Linux app icon；
- Welcome / Connect screen 的大图；
- 空状态小图；
- About dialog；
- Sidebar 顶部小品牌标识；
- Very subtle watermark，透明度 3% - 6%。

不使用位置：
- 每个按钮；
- 每个 tab；
- 每个 tool card；
- 每条消息头像；
- 每个通知；
- 所有状态徽章。
```

### 3.4 视觉关键词

英文关键词：

```text
Warm Dark IDE
Governance Console
Ink Surface
Honey Accent
Cyan Trace Light
Panel-based Workbench
Activity Rail
Run Console
Boundary Viewer
Trace Timeline
Evidence Cards
Low-noise Density
Engineering Calm
Soft Depth
Readable Inspector
Command Palette
```

中文关键词：

```text
暖黑工作台
墨色界面
蜂蜜金强调
青色可信光
治理控制台
面板化
活动栏
运行控制台
边界查看器
证据卡片
执行时间线
低噪声高密度
工程冷静感
克制纵深
可读检查器
命令面板
```

### 3.5 负面风格约束

不要出现：

```text
高饱和 AI 渐变；
蓝紫赛博霓虹；
大面积玻璃拟态；
游戏式厚重 3D；
夸张外发光；
卡通蜜蜂；
写实昆虫；
古风山水；
祥云 / 印章 / 龙纹等传统符号；
复杂科幻 HUD；
强烈 cyber grid；
廉价 SaaS 圆角大卡片；
普通后台管理系统样式。
```

---

## 4. Design Tokens v0

P0 必须实现 CSS variables / Tailwind theme tokens。所有颜色、间距、圆角、阴影、字体、状态色必须 token 化，不要在组件中散落 magic color。

### 4.1 色彩系统

基于 Waggle icon 和 CrewBee style，建议 tokens：

```ts
export const waggleTokens = {
  color: {
    bg: {
      app: "#080B0B",
      shell: "#0D1111",
      surface: "#141818",
      panel: "#1B2020",
      elevated: "#222828",
      overlay: "rgba(8, 11, 11, 0.72)",
    },
    text: {
      primary: "#F4EFE2",
      secondary: "#C8BEA9",
      muted: "#8B8375",
      faint: "#5F665F",
      inverse: "#0A0D0D",
    },
    border: {
      subtle: "#2A3030",
      default: "#363D3D",
      strong: "#505A58",
      honey: "rgba(242, 168, 42, 0.42)",
      cyan: "rgba(112, 228, 226, 0.36)",
    },
    accent: {
      honey: "#F2A82A",
      honeySoft: "#FFD77A",
      amber: "#C98220",
      honeyDim: "#5A3A10",
      cyan: "#70E4E2",
      cyanSoft: "#B7FFFA",
      cyanDim: "#225C5E",
      paper: "#EFE4C8",
      ink: "#171A19",
    },
    state: {
      allow: "#70E4E2",
      ask: "#F2A82A",
      deny: "#F06A5F",
      success: "#7BCB86",
      warning: "#F2A82A",
      danger: "#F06A5F",
      info: "#70E4E2",
      pending: "#8B8375",
      running: "#F2A82A",
    },
  },
  radius: {
    xs: "4px",
    sm: "6px",
    md: "10px",
    lg: "14px",
    xl: "20px",
    pill: "999px",
  },
  spacing: {
    1: "4px",
    2: "8px",
    3: "12px",
    4: "16px",
    5: "20px",
    6: "24px",
    8: "32px",
    10: "40px",
  },
  shadow: {
    panel: "0 18px 60px rgba(0, 0, 0, 0.36)",
    softHoney: "0 0 24px rgba(242, 168, 42, 0.14)",
    softCyan: "0 0 24px rgba(112, 228, 226, 0.12)",
    focus: "0 0 0 1px rgba(242,168,42,0.72), 0 0 0 4px rgba(242,168,42,0.14)",
  },
  font: {
    ui: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    mono: "'JetBrains Mono', 'SF Mono', ui-monospace, Menlo, Consolas, monospace",
    cn: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', system-ui, sans-serif",
  },
};
```

### 4.2 状态色语义

```text
allow / verified / audit signal  → cyan
ask / active / running / current → honey
deny / failed / dangerous        → muted red
success                          → muted green, only small-area
pending / disabled               → warm gray
```

不要用大面积绿色表示成功。成功状态可用小 badge / dot；Waggle 的主 active 色仍然是 honey，可信/trace 色是 cyan。

### 4.3 密度与尺寸

```text
默认密度：compact but breathable。
内容区字号：13px / 14px。
辅助说明：12px。
代码 / JSON：12px / 13px monospace。
左侧 Activity Rail：48px。
Primary Sidebar：260px - 320px，可 resize。
Right Inspector：360px - 480px，可 resize，可 collapse。
Bottom Status Bar：24px - 28px。
Top Toolbar：40px - 48px。
卡片 padding：12px - 16px。
```

### 4.4 圆角与边框

Waggle icon 是大圆角，但产品 UI 不要变成强圆角 SaaS。规则：

```text
Shell / big panel: 14px - 20px
Cards: 10px - 14px
Buttons / inputs: 8px - 10px
Badges: pill
Divider / border: 1px, low contrast
```

### 4.5 纹理与光效

P0 可以使用非常轻微的 grain / noise 作为 shell 背景，但不要干扰阅读：

```css
.waggle-shell::before {
  content: "";
  position: fixed;
  inset: 0;
  pointer-events: none;
  opacity: 0.035;
  background-image: radial-gradient(rgba(255,255,255,.18) 1px, transparent 1px);
  background-size: 3px 3px;
}
```

光效只用于：

```text
active run dot；
selected Activity Rail indicator；
pending confirmation card top line；
trace current event node；
welcome icon halo。
```

不要对每个 hover 都发光。

### 4.6 Focus Ring 与可访问性

```text
focus ring: honey 40% + 1px outline + 4px translucent ring。
不要使用浏览器默认蓝色 outline。
键盘焦点必须可见。
鼠标 hover 和 keyboard focus 要区分。
所有按钮、tab、card action、command item 可键盘访问。
```

---

## 5. 信息架构与 App Shell

### 5.1 总体布局

Waggle Desktop 使用现代 IDE-like workbench：

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Title Bar / Global Toolbar                                                   │
│ Waggle · Project · AgentPackage · Model · Server · Command Palette           │
├──────┬──────────────────────────┬───────────────────────────────┬───────────┤
│ Rail │ Primary Side Bar          │ Main Work Area                │ Inspector │
│      │ Projects / Sessions /     │ Run Console / Run Detail /    │ Boundary  │
│      │ Runs / Confirmations      │ Trace / Permission / Evidence │ Tool      │
│      │                           │                               │ Audit     │
├──────┴──────────────────────────┴───────────────────────────────┴───────────┤
│ Bottom Panel: Events · Logs · Diagnostics · Raw JSON                         │
├──────────────────────────────────────────────────────────────────────────────┤
│ Status Bar: Server · Stream · Project · Package · Model · Worker · Warnings  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 5.2 五个核心区域

| 区域 | 作用 | P0 要求 |
|---|---|---|
| Title Bar / Global Toolbar | 全局上下文、Command Palette、连接状态 | 显示 app、server、project、package、run status |
| Activity Rail | 全局模块切换 | Home / Projects / Runs / Confirmations / Trace / Compatibility / Settings |
| Primary Sidebar | 当前模块列表 | Project list、session list、run list、pending confirmation list |
| Main Work Area | 主要操作区 | Run Console 为核心；其余页面在这里切换 |
| Right Inspector | 解释与证据 | ToolCall / Boundary / Trace / Audit / Raw JSON |
| Bottom Panel | 日志与诊断 | P0 可简化为 collapsible diagnostics drawer |
| Status Bar | 实时状态 | server、stream、worker、model、warnings、latency |

### 5.3 Routes

使用 React Router 或 TanStack Router。

```text
/                         Welcome / Server Connect / Recent Projects
/projects                 Project List
/projects/:projectId      Project Dashboard
/projects/:projectId/run  New Run / Chat Console
/runs/:runId              Run Detail / Run Console
/runs/:runId/permission   RunPermissionBoundary Viewer
/runs/:runId/trace        Trace Timeline
/runs/:runId/evidence     Evidence Bundle
/confirmations            Confirmation Inbox
/compatibility            Compatibility / Doctor
/settings                 Settings
/about                    About Waggle Desktop
```

### 5.4 Activity Rail

P0 Activity Rail items：

```ts
const activityItems = [
  { id: "home", icon: "Hexagon", label: "Home", path: "/" },
  { id: "projects", icon: "FolderKanban", label: "Projects", path: "/projects" },
  { id: "runs", icon: "PlayCircle", label: "Runs", path: "/runs" },
  { id: "confirmations", icon: "ShieldQuestion", label: "Confirmations", path: "/confirmations" },
  { id: "trace", icon: "GitGraph", label: "Trace", path: "/runs/:lastRunId/trace" },
  { id: "compatibility", icon: "Activity", label: "Doctor", path: "/compatibility" },
  { id: "settings", icon: "Settings", label: "Settings", path: "/settings" },
];
```

设计要求：

```text
active item 使用 honey vertical bar + subtle glow。
pending confirmations 在 rail icon 上显示 small honey badge。
connection error 在 settings / doctor 上显示 red dot。
不要在 rail 中使用大量文字。
```

---

## 6. 核心页面需求

## 6.1 Welcome / Server Connect

### 目标

让用户一打开 Desktop 就知道：连接哪个 Waggle Control Plane，以及下一步可以做什么。

### 页面结构

```text
Left: Waggle icon + tagline + quick actions
Right: Server connection card + Recent projects
```

### 内容

```text
Hero title:
Waggle Desktop
Run agents within trusted boundaries.

Subtitle:
Connect to a Waggle Control Plane, start an AgentRun, and inspect every tool call, permission decision, confirmation and trace.

Primary actions:
- Connect Local Server
- Connect Remote Server
- Open Project
- View Demo Run (fixture mode only)
```

### Server Connection Card

字段：

```text
Server URL
Auth Token / Local Token
Connection mode: local dev / remote / desktop sidecar unavailable
Test Connection button
Last connected server
```

状态：

```text
Disconnected
Connecting
Connected
Degraded
Unauthorized
Unsupported protocol
Server unreachable
```

### 视觉

使用附件 Waggle icon 大图，居中或左上，带 8% - 12% soft honey/cyan halo。背景使用 warm dark surface + subtle grain。不要使用大面积插画。

---

## 6.2 Project List / Project Picker

### 目标

Project 是对外工作单元。普通用户只理解 Project，不理解 Workspace。

### 功能

```text
List projects
Search projects
Create / upsert project
Open local folder as coding_project
Open project by externalRef
Show project kind
Show recent runs
Show pending confirmations
Show last activity
Show compatibility warning if project cannot run
```

### Project Card 字段

```ts
interface ProjectCardView {
  projectId: string;
  displayName: string;
  kind: "coding_project" | "task_project" | "decision_project" | "document_project" | "generic_project";
  externalRef?: string;
  source?: { type: "local_fs" | "managed" | "logical" | "product_api"; rootPath?: string };
  recentRunCount: number;
  pendingConfirmationCount: number;
  lastRunStatus?: RunStatus;
  updatedAt?: string;
  warnings?: string[];
}
```

### 交互

```text
Click project → Project Dashboard。
Open local folder → Electron openDirectoryPicker → SDK project upsert。
If API fails → show inline error + retry。
If no projects → empty state with Waggle icon and 2 quick actions。
```

---

## 6.3 Project Dashboard

### 目标

展示一个 Project 的可运行能力和最近活动。

### 主要区域

```text
Header: Project name / kind / externalRef / health badge
AgentPackage Picker: available packages
Quick Run Card: task input + package + model optional
Recent Sessions
Recent Runs
Pending Confirmations
Artifacts / Evidence Export shortcuts
Compatibility warnings
```

### AgentPackage Card

```ts
interface AgentPackageCardView {
  id: string;
  name: string;
  version: string;
  mission: string;
  tools: Array<{ name: string; risk: "low" | "medium" | "high" | "critical" }>;
  policySummary?: string;
  evalStatus?: "unknown" | "passed" | "warning" | "failed";
}
```

### Quick Run

必须支持：

```text
选择 AgentPackage；
输入 task；
点击 Run；
创建 session/run；
跳转 /runs/:runId。
```

P0 可不做完整 Chat 多轮，仅需 Run Console 能显示一次 run 和后续输入框。

---

## 6.4 Run Console

### 目标

Run Console 是核心页面。它必须让用户在一个屏幕内看到：消息流、工具调用、权限判断、确认请求、运行阶段、结果和右侧解释。

### 布局

```text
Main column:
  Run header
  Message stream
  Tool call cards inline
  Permission / Confirmation cards inline
  Final result
  Composer

Right inspector:
  Selected tool call / boundary summary / trace current event / raw redacted JSON

Bottom status:
  stream mode / latency / model / worker / runtime / sequence
```

### Run Header

字段：

```text
Run ID
Project
AgentPackage + version
Status
Model / Runtime adapter
Worker status
Boundary ID
Started time / duration
Cancel / Retry / Export buttons
```

### Message Stream

消息类型：

```ts
type ClientMessageRole = "user" | "assistant" | "system" | "tool";
```

显示规则：

```text
User message：compact card。
Assistant streaming：逐字或 chunk 更新；长内容 virtualized。
System safety / boundary events：默认折叠为 event row。
Tool result：显示摘要，不默认展开大 JSON。
```

### Composer

P0 支持：

```text
textarea task input；
send button；
package/model readonly summary；
attach button disabled with tooltip “P1”；
keyboard: Cmd/Ctrl+Enter send, Shift+Enter newline。
```

---

## 6.5 Tool Call Card

### 目标

Waggle 的核心差异之一是工具调用可解释。Tool Call Card 必须比普通日志更清楚。

### 字段

```ts
interface ToolCallCardProps {
  toolCallId: string;
  toolName: string;
  status: "requested" | "allowed" | "waiting_confirmation" | "denied" | "running" | "succeeded" | "failed";
  decision: "allow" | "ask" | "deny";
  risk: "low" | "medium" | "high" | "critical";
  inputSummary: string;
  outputSummary?: string;
  redactedInput?: unknown;
  redactedOutput?: unknown;
  latencyMs?: number;
  idempotencyKey?: string;
  traceEventRefs?: string[];
  auditRecordRefs?: string[];
  changedFiles?: Array<{ path: string; status: "added" | "modified" | "deleted"; diffPreview?: string }>;
}
```

### 视觉层级

```text
顶部：tool name + decision badge + risk badge + status。
中部：一句 input summary / output summary。
底部：latency、trace refs、audit refs、idempotency key。
右上：Explain / Open Trace / View Raw 按钮。
```

### 状态色

```text
allow → cyan badge
ask → honey badge
deny → red badge
running → honey pulsing dot
succeeded → muted green dot
failed → red dot
```

### 交互

```text
Click card → right inspector 展开详情。
Explain → 跳转 / 打开 Boundary Explain panel。
Open Trace → Trace Timeline filter toolCallId。
View Raw → JsonInspector，必须 redacted。
For workspace.patch → show diff preview；P0 不做 accept/reject/revert。
```

---

## 6.6 Permission / Confirmation Card

### 目标

处理两类确认：

```text
Permission Ask：工具调用需要用户批准。
BusinessEffectProposal：Agent 生成业务效果提案，需要确认后由外部产品执行。
```

### Permission Ask Card

字段：

```ts
interface PermissionAskView {
  confirmationId: string;
  runId: string;
  projectId: string;
  toolName: string;
  commandOrTarget?: string;
  risk: "low" | "medium" | "high" | "critical";
  reason: string;
  boundaryRuleRef?: string;
  requestedAt: string;
  status: "pending" | "approved" | "denied" | "expired";
}
```

按钮：

```text
Approve once
Deny
View evidence
View boundary explain
```

P0 不做：

```text
Allow and remember；
Bulk approve；
Edit boundary；
Policy mutation。
```

### BusinessEffectProposal Card

字段：

```ts
interface BusinessEffectProposalView {
  confirmationId: string;
  effectType: string;
  risk: "low" | "medium" | "high" | "critical";
  previewTitle: string;
  previewItems: string[];
  redactedPayload?: unknown;
  productCallback?: string;
}
```

按钮：

```text
Approve proposal
Deny proposal
View payload
View trace
```

### 文案原则

审批卡必须明确：

```text
Waggle Desktop 不直接执行业务写入；
UI 只提交 user decision；
最终权限和业务执行由 Control Plane / 外部产品边界处理。
```

---

## 6.7 RunPermissionBoundary Viewer

### 目标

这是 Waggle Desktop 的差异化页面，必须做得专业、清晰、可导出。

### 页面结构

```text
Header: Boundary ID / Run ID / Policy Hash / TTL / Status
Summary: Allowed / Ask / Denied counts
Sources: Global policy / Project policy / AgentPackage policy / ToolRegistry / Runtime environment
Tool Rules: table
Path Rules: table, debug only if relevant
Confirmation Rules: cards
Sandbox / Environment: compact summary
Audit Requirements: checklist
Explain Panel: why tool call was allow / ask / deny
Raw JSON: redacted export
```

### Tool Rules Table

列：

```text
Tool
Namespace
Effect
Risk
Decision
Reason
Requires Confirmation
Source
```

### 操作

```text
Copy summary
Export redacted JSON
Open related trace events
Open permission decisions
Filter by tool
```

### 视觉

```text
Allowed group 使用 cyan edge。
Ask group 使用 honey edge。
Denied group 使用 red edge。
Source stack 使用细线和小节点，隐喻 boundary compiled from multiple sources。
```

---

## 6.8 Trace Timeline

### 目标

让 AgentRun 可回放。Trace Timeline 不是 raw log dump，而是结构化执行轨迹。

### 必须支持的事件类型

```text
run.created
session.resolved
package.loaded
permission_boundary.compiled
context.packed
worker.scheduled
run.started
model.message.delta
tool.call.requested
permission.decision
confirmation.required
tool.call.completed
artifact.created
run.succeeded
run.failed
run.cancelled
```

### UI

```text
左侧 vertical timeline；
每个 event 是小节点 + timestamp + type + summary；
当前 / running event 使用 honey pulse；
verified / completed event 使用 cyan dot；
failed 使用 red dot；
点击 event → right inspector 显示 redacted JSON；
支持 event type filter；
支持 tool call / permission / model filter；
支持 copy event id。
```

### 性能

如果 events 超过 300 条，必须 virtualize list。JSON 展开必须 lazy render。

---

## 6.9 Evidence Bundle / Audit Panel

### 目标

面向开发者和治理人员导出 run evidence，不让敏感信息泄露。

### 内容

```text
Run summary
Boundary summary
Tool calls
Permission decisions
Confirmations
Trace events
Audit records
Artifacts
Errors
Compatibility snapshot
```

### 操作

```text
Export redacted JSON
Copy run summary
Copy support bundle id
Open raw redacted JSON
```

### Redaction 原则

```text
UI 永远不尝试还原 redacted fields；
标记 [redacted] / [secret] / [omitted large payload]；
默认不展示完整 input/output；
用户点击 View Raw 也只能看到 redacted raw。
```

---

## 6.10 Confirmation Inbox

### 目标

聚合所有 pending confirmations。

### 页面结构

```text
Left filter: All / Permission Ask / Business Proposal / High Risk
Main list: grouped by Project / Run
Right detail: selected confirmation evidence
```

### Card 字段

```text
risk
confirmation type
tool / effect type
project
agent package
requested by
created at
reason
buttons: approve once / deny / view evidence
```

P0 不做 bulk approve。高风险卡片必须有明显 warning copy。

---

## 6.11 Compatibility / Doctor

### 目标

让用户知道当前 Desktop 是否能正常跑真实 AgentRun。

### 显示项

```text
Control Plane version
Protocol version
SDK version / compatibility
Server connection status
Auth status
Event streaming mode: SSE / polling / none
PI adapter status
Model gateway status
Worker pool status
Storage profile
Sandbox status
Known warnings
Desktop version
Electron version
```

### 状态等级

```text
ready
ready_with_warnings
degraded
broken
unsupported
```

### 操作

```text
Test connection
Refresh compatibility
Copy diagnostics
Export diagnostics JSON
Open logs
Open settings
```

---

## 6.12 Settings

### P0 设置

```text
Server URL
Auth token
Connection mode
Theme: dark only in P0, light disabled with coming soon
Density: compact / comfortable
SSE enabled / polling fallback
Telemetry: off by default
Open external links confirmation
Clear local settings
```

### Security copy

```text
Desktop will never execute tools directly. All tool calls must go through Waggle Control Plane, Tool Proxy and RunPermissionBoundary validation.
```

---

## 7. 组件清单

### 7.1 Layout Components

```text
AppShell
TitleBar
GlobalToolbar
ActivityRail
PrimarySidebar
MainWorkArea
RightInspector
BottomPanel
StatusBar
ResizablePane
PanelTabs
SplitView
```

### 7.2 Product Components

```text
ServerConnectCard
ProjectPicker
ProjectCard
AgentPackageSelector
RunConsole
RunHeader
MessageStream
MessageBubble
Composer
RunStatusBadge
ToolCallCard
PermissionDecisionCard
ConfirmationCard
BoundarySummaryCard
BoundaryViewer
ToolRuleTable
TraceTimeline
TraceEventRow
AuditPanel
EvidenceBundlePanel
CompatibilityPanel
DiagnosticCard
ArtifactList
JsonInspector
DiffPreview
EmptyState
LoadingSkeleton
ErrorState
```

### 7.3 UI Primitives

可使用 Radix UI / shadcn/ui 风格，但需要改造成 Waggle tokens。

```text
Button
IconButton
Input
Textarea
Select
Dialog
Popover
Tooltip
Badge
Tabs
Accordion
DropdownMenu
CommandPalette
Toast
ScrollArea
Table
Card
Callout
CodeBlock
```

### 7.4 图标系统

建议使用 `lucide-react`。所有图标线宽统一 1.5。不要使用多彩图标。状态颜色由 badge/dot 而不是图标本身承载。

推荐映射：

```text
Project: FolderKanban
Run: PlayCircle / Activity
Boundary: ShieldCheck / ShieldQuestion
Tool: Wrench
Trace: GitGraph
Audit: ScrollText
Evidence: FileJson
Confirmation: CircleAlert / ShieldQuestion
Compatibility: Activity / Stethoscope
Settings: Settings
Search / Command: Search / Command
```

---

## 8. 交互规范

### 8.1 Progressive Disclosure

Waggle 信息复杂，P0 必须渐进展示：

```text
默认展示摘要；
点击卡片进入 inspector；
高级 JSON 默认折叠；
workspaceId 只在 debug section；
audit 只在 Evidence / Advanced tabs；
large input/output 默认 summary + redacted raw。
```

### 8.2 Keyboard Shortcuts

P0 支持：

```text
Cmd/Ctrl+K       Command Palette
Cmd/Ctrl+Enter   Send Run / Send message
Esc              Close dialog / clear selection
Cmd/Ctrl+B       Toggle sidebar
Cmd/Ctrl+I       Toggle inspector
Cmd/Ctrl+J       Toggle bottom panel
Cmd/Ctrl+R       Refresh current view
Cmd/Ctrl+Shift+D Open Doctor
Cmd/Ctrl+Shift+E Export evidence for current run
```

### 8.3 Command Palette

P0 命令：

```text
Connect server
Open project
Create project
Start new run
Open confirmations
Open compatibility doctor
Export current run evidence
Copy current run id
Toggle sidebar
Toggle inspector
Open settings
```

### 8.4 Empty States

空状态必须有品牌温度但克制。

#### Welcome Empty

```text
Icon: Waggle icon
Title: Connect a Control Plane
Text: Start with a local or remote Waggle server to run your first governed AgentRun.
Actions: Connect Local / Connect Remote / Open Project
```

#### No Project

```text
Title: No Project yet
Text: A Project is the work unit where Waggle runs AgentPackages. Open a local folder or connect an external project.
Actions: Open Folder / Create Logical Project
```

#### No Run

```text
Title: Start a governed AgentRun
Text: Choose an AgentPackage and describe the task. Waggle will stream the run and show tool calls, permissions and trace evidence.
Action: New Run
```

#### No Boundary

```text
Title: Boundary not compiled yet
Text: RunPermissionBoundary appears after a run is created and compiled by the Control Plane.
```

### 8.5 Error States

错误必须可操作：

```text
Connection failed → retry / open settings / copy diagnostics
Unauthorized → update token
Protocol mismatch → show server protocol vs sdk protocol
Stream failed → fallback to polling
Run failed → show error summary + trace link
Confirmation expired → refresh run / view trace
```

### 8.6 Loading States

使用 skeleton 而非 spinner 大面积铺满。

```text
Project list skeleton
Run timeline skeleton
Tool card skeleton
Boundary viewer skeleton
Trace row skeleton
```

### 8.7 Motion

动效只用于状态变化：

```text
streaming cursor；
running dot pulse；
card expand/collapse 120ms；
route transition very subtle fade；
confirmation card honey edge pulse；
trace current node pulse。
```

禁止：

```text
复杂页面入场动画；
大面积粒子；
持续旋转背景；
炫光扫描线；
高频 hover 动画。
```

---

## 9. 数据与 SDK 集成

### 9.1 依赖 `@waggle-ai/sdk`

Desktop 只依赖 SDK，不依赖 Waggle core。

```ts
import { createWaggleClient } from "@waggle-ai/sdk";
import { watchRun } from "@waggle-ai/sdk/interactive";
import type { RunViewState } from "@waggle-ai/sdk/view";
```

### 9.2 Client 初始化

```ts
const client = createWaggleClient({
  baseUrl: settings.serverUrl,
  authToken: settings.authToken,
});
```

### 9.3 Bootstrap

```ts
const bootstrap = await client.client.bootstrap();
```

Expected shape：

```ts
interface ClientBootstrapResponse {
  server: {
    version: string;
    protocolVersion: string;
    implementationStatus: "dev" | "local_executable" | "production";
  };
  capabilities: {
    eventStream: "sse" | "polling" | "none";
    confirmation: boolean;
    projects: boolean;
    workerPool?: boolean;
    sandbox?: boolean;
  };
  defaults?: {
    project?: ProjectSummary;
    agentPackage?: AgentPackageSummary;
  };
}
```

### 9.4 Run Watch

```ts
const controller = watchRun({
  client,
  runId,
  mode: "sse-first",
  onState: setRunViewState,
  onEvent: appendEvent,
  onError: showStreamError,
});

// cleanup
controller.dispose();
```

### 9.5 Polling Fallback

如果 SSE 不可用：

```text
poll /runs/{runId}/events?afterSequence=lastSequence every 1000ms while running；
when waiting_confirmation, poll confirmations every 1000ms；
when terminal, stop polling and fetch evidence bundle；
```

### 9.6 Required API Surface

P0 UI 期望这些 API 或 SDK 方法存在；若未实现，UI 必须显示 degraded state，并可使用 fixture mode 开发界面。

```http
GET  /waggle/v1/client/bootstrap
GET  /waggle/v1/compatibility
GET  /waggle/v1/projects
POST /waggle/v1/projects:upsert
GET  /waggle/v1/projects/{projectId}
GET  /waggle/v1/projects/{projectId}/agent-packages
GET  /waggle/v1/projects/{projectId}/runs
POST /waggle/v1/projects/{projectId}/runs
GET  /waggle/v1/runs/{runId}
GET  /waggle/v1/runs/{runId}/events
GET  /waggle/v1/runs/{runId}/events:stream
GET  /waggle/v1/runs/{runId}/trace
GET  /waggle/v1/runs/{runId}/audit
GET  /waggle/v1/runs/{runId}/tool-calls
GET  /waggle/v1/runs/{runId}/permission-decisions
GET  /waggle/v1/runs/{runId}/run-permission-boundary
GET  /waggle/v1/runs/{runId}/evidence
GET  /waggle/v1/confirmations?status=pending
POST /waggle/v1/confirmations/{confirmationId}/decide
POST /waggle/v1/runs/{runId}/cancel
```

---

## 10. 状态模型

### 10.1 RunViewState

```ts
export interface RunViewState {
  runId: string;
  projectId: string;
  sessionId?: string;
  agentPackageId: string;
  status:
    | "created"
    | "queued"
    | "running"
    | "waiting_for_tool"
    | "waiting_for_permission"
    | "waiting_for_confirmation"
    | "succeeded"
    | "failed"
    | "cancelled"
    | "expired";
  phase?: string;
  messages: ClientMessage[];
  toolCalls: ToolCallView[];
  permissionDecisions: PermissionDecisionView[];
  confirmations: ConfirmationView[];
  boundary?: RunPermissionBoundaryView;
  trace: TraceEventView[];
  auditSummary?: AuditSummaryView;
  artifacts: ArtifactView[];
  model?: ModelView;
  worker?: WorkerView;
  runtime?: RuntimeView;
  error?: ClientErrorView;
  lastSequence?: number;
  streamMode: "sse" | "polling" | "none";
}
```

### 10.2 UI Store

建议使用 Zustand 或 Jotai 做 local UI state；server state 用 TanStack Query。

```ts
interface UIState {
  selectedProjectId?: string;
  selectedRunId?: string;
  selectedInspectorTab: "summary" | "tool" | "boundary" | "trace" | "audit" | "raw";
  selectedToolCallId?: string;
  sidebarCollapsed: boolean;
  inspectorCollapsed: boolean;
  bottomPanelOpen: boolean;
  density: "compact" | "comfortable";
  theme: "dark";
}
```

### 10.3 Fixture Mode

为便于 Gemini 实现 UI，在 `src/renderer/fixtures` 提供 fixture client：

```text
fixtures/projects.ts
fixtures/agentPackages.ts
fixtures/runEvents.ts
fixtures/boundary.ts
fixtures/trace.ts
fixtures/confirmations.ts
fixtures/compatibility.ts
```

启用方式：

```text
VITE_WAGGLE_FIXTURE_MODE=1
```

但验收主路径必须是：

```text
VITE_WAGGLE_FIXTURE_MODE=0
SDK + HTTP/SSE + real Control Plane
```

---

## 11. 技术栈与仓库结构

### 11.1 技术栈

P0 推荐：

```text
Runtime: Node.js 22+
Package manager: pnpm
Language: TypeScript strict
Desktop shell: Electron
Build: Vite + electron-vite
Packaging: electron-builder
UI: React 19 或 React 18
Routing: React Router 或 TanStack Router
Server state: TanStack Query
Local UI state: Zustand 或 Jotai
Styling: Tailwind CSS + CSS variables
UI primitives: Radix UI 或 shadcn/ui style primitives
Icons: lucide-react
Code / JSON viewer: Shiki or lightweight CodeBlock; P0 可先 monospace pre
Diff preview: diff package or simple unified diff renderer
Virtualization: @tanstack/react-virtual or virtua for long traces
SDK: @waggle-ai/sdk
```

OpenCode Desktop 参考使用 Electron、electron-vite、electron-builder 和共享 app/sdk 的方式；Waggle Desktop 应采用同类技术，但保持自己的 `@waggle-ai/sdk` 和治理 UI。

### 11.2 推荐仓库结构

P0 极简结构，单仓库单 app：

```text
waggle-desktop/
  package.json
  pnpm-lock.yaml
  tsconfig.json
  electron.vite.config.ts
  electron-builder.config.ts
  index.html
  README.md
  assets/
    waggle-icon.png
  src/
    main/
      index.ts
      window.ts
      menu.ts
      settings-store.ts
      desktop-services.ts
    preload/
      index.ts
      types.ts
    renderer/
      main.tsx
      App.tsx
      routes/
        Welcome.tsx
        Projects.tsx
        ProjectDashboard.tsx
        RunDetail.tsx
        BoundaryPage.tsx
        TracePage.tsx
        EvidencePage.tsx
        Confirmations.tsx
        Compatibility.tsx
        Settings.tsx
      shell/
        AppShell.tsx
        TitleBar.tsx
        GlobalToolbar.tsx
        ActivityRail.tsx
        PrimarySidebar.tsx
        RightInspector.tsx
        StatusBar.tsx
        CommandPalette.tsx
      components/
        run/
          RunConsole.tsx
          RunHeader.tsx
          MessageStream.tsx
          MessageBubble.tsx
          Composer.tsx
          ToolCallCard.tsx
          ConfirmationCard.tsx
          PermissionDecisionCard.tsx
        boundary/
          BoundarySummaryCard.tsx
          BoundaryViewer.tsx
          ToolRuleTable.tsx
        trace/
          TraceTimeline.tsx
          TraceEventRow.tsx
        evidence/
          EvidenceBundlePanel.tsx
          AuditPanel.tsx
          JsonInspector.tsx
        project/
          ProjectCard.tsx
          ProjectPicker.tsx
          AgentPackageSelector.tsx
        compatibility/
          CompatibilityPanel.tsx
          DiagnosticCard.tsx
        common/
          Badge.tsx
          Button.tsx
          Card.tsx
          EmptyState.tsx
          ErrorState.tsx
          LoadingSkeleton.tsx
          CodeBlock.tsx
      sdk/
        client.ts
        queries.ts
        run-watch.ts
        fixtures-client.ts
      store/
        ui-store.ts
        settings-store.ts
      styles/
        globals.css
        tokens.css
      fixtures/
        projects.ts
        run-events.ts
        boundary.ts
        trace.ts
        confirmations.ts
        compatibility.ts
      lib/
        cn.ts
        format.ts
        time.ts
        redaction.ts
        risk.ts
      tests/
        run-reducer.test.ts
        components.test.tsx
```

P1 如果需要拆共享 Web app，可演进为：

```text
apps/client-web
apps/desktop
packages/ui
```

P0 不建议一开始 monorepo 化，除非团队已有模板。

---

## 12. Electron Main / Preload / Renderer 边界

### 12.1 Main Process 职责

```ts
interface DesktopMainServices {
  getServerConfig(): Promise<ServerConfig>;
  setServerConfig(config: ServerConfig): Promise<void>;
  openDirectoryPicker(): Promise<string | undefined>;
  openFilePicker(): Promise<string[] | undefined>;
  showNotification(title: string, body?: string): void;
  openExternal(url: string): void;
  openPath(path: string): Promise<void>;
  getAppInfo(): Promise<DesktopAppInfo>;
  getLogsPath(): Promise<string>;
  exportTextFile(defaultName: string, content: string): Promise<string | undefined>;
}
```

P1 Sidecar：

```ts
interface SidecarManager {
  startControlPlane(options: SidecarOptions): Promise<SidecarInfo>;
  stopControlPlane(): Promise<void>;
  status(): Promise<SidecarStatus>;
}
```

P0 可不实现 sidecar，只连接已有 Control Plane。

### 12.2 Preload API

只暴露最小 API：

```ts
export interface WaggleDesktopAPI {
  getServerConfig(): Promise<ServerConfig>;
  setServerConfig(config: ServerConfig): Promise<void>;
  openDirectoryPicker(): Promise<string | undefined>;
  openFilePicker(): Promise<string[] | undefined>;
  showNotification(title: string, body?: string): void;
  openExternal(url: string): void;
  openPath(path: string): Promise<void>;
  getAppInfo(): Promise<DesktopAppInfo>;
  exportTextFile(defaultName: string, content: string): Promise<string | undefined>;
}

declare global {
  interface Window {
    waggleDesktop: WaggleDesktopAPI;
  }
}
```

### 12.3 Renderer 禁止事项

```text
Renderer 不直接使用 fs/path/child_process/os；
Renderer 不直接启动 Control Plane；
Renderer 不直接运行 shell；
Renderer 不直接打开任意外部 URL，必须经 Main 校验；
Renderer 不保存 provider secret；
Renderer 不接触 raw unredacted evidence；
Renderer 不修改 RunPermissionBoundary；
Renderer 不做工具执行。
```

### 12.4 Electron Security

实现时必须：

```ts
new BrowserWindow({
  webPreferences: {
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
  }
});
```

额外要求：

```text
生产环境只 load local bundled renderer 或明确 HTTPS；
设置 Content-Security-Policy；
禁用不必要的 new window；
openExternal 必须 allowlist http/https；
不使用 webview；
不打印 auth token；
日志默认 redacted；
```

---

## 13. 高性能要求

### 13.1 性能目标

```text
Cold start to first window: < 2.5s on dev machine。
Route switch: < 120ms。
Run event append visible latency: < 100ms after event arrival。
Trace list 1000 events still scrollable。
Tool output large JSON lazy render。
No UI freeze for 1MB redacted evidence JSON。
Memory stable during long run; no unbounded event listener leak。
```

### 13.2 性能策略

```text
Use virtualization for TraceTimeline and large event lists。
Use memoized selectors for RunViewState。
Do not pretty-print huge JSON on render path。
Collapse raw sections by default。
Lazy load heavy pages: Trace, Evidence, Boundary raw JSON。
Keep message stream incremental。
Throttle UI updates if event burst > 20 events/sec。
Stop polling after terminal state。
Dispose EventSource on route leave。
```

---

## 14. 视觉实现细节

### 14.1 CSS Variables

`src/renderer/styles/tokens.css`：

```css
:root {
  --wg-bg-app: #080b0b;
  --wg-bg-shell: #0d1111;
  --wg-bg-surface: #141818;
  --wg-bg-panel: #1b2020;
  --wg-bg-elevated: #222828;

  --wg-text-primary: #f4efe2;
  --wg-text-secondary: #c8bea9;
  --wg-text-muted: #8b8375;
  --wg-text-faint: #5f665f;

  --wg-border-subtle: #2a3030;
  --wg-border-default: #363d3d;
  --wg-border-strong: #505a58;

  --wg-honey: #f2a82a;
  --wg-honey-soft: #ffd77a;
  --wg-amber: #c98220;
  --wg-cyan: #70e4e2;
  --wg-cyan-soft: #b7fffa;
  --wg-danger: #f06a5f;
  --wg-success: #7bcb86;

  --wg-radius-sm: 6px;
  --wg-radius-md: 10px;
  --wg-radius-lg: 14px;
  --wg-radius-xl: 20px;

  --wg-font-ui: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --wg-font-mono: "JetBrains Mono", "SF Mono", ui-monospace, Menlo, Consolas, monospace;
}
```

### 14.2 App Shell 背景

```css
body {
  margin: 0;
  color: var(--wg-text-primary);
  background:
    radial-gradient(circle at 22% 12%, rgba(242,168,42,.10), transparent 28%),
    radial-gradient(circle at 82% 24%, rgba(112,228,226,.08), transparent 26%),
    linear-gradient(145deg, #080b0b 0%, #0d1111 46%, #101514 100%);
  font-family: var(--wg-font-ui);
}
```

### 14.3 Card Style

```css
.wg-card {
  background: linear-gradient(180deg, rgba(31,36,36,.96), rgba(20,24,24,.96));
  border: 1px solid var(--wg-border-subtle);
  border-radius: var(--wg-radius-lg);
  box-shadow: 0 18px 60px rgba(0,0,0,.28);
}

.wg-card[data-active="true"] {
  border-color: rgba(242,168,42,.42);
  box-shadow: 0 0 0 1px rgba(242,168,42,.12), 0 18px 60px rgba(0,0,0,.32);
}
```

### 14.4 Badge Style

```css
.badge-allow { color: var(--wg-cyan); border-color: rgba(112,228,226,.4); background: rgba(112,228,226,.08); }
.badge-ask { color: var(--wg-honey); border-color: rgba(242,168,42,.4); background: rgba(242,168,42,.08); }
.badge-deny { color: var(--wg-danger); border-color: rgba(240,106,95,.4); background: rgba(240,106,95,.08); }
```

---

## 15. Gemini 实现步骤

请按以下顺序实现。不要跳过 Design System 和 App Shell。

### Step 1：初始化项目

```bash
pnpm create vite waggle-desktop --template react-ts
cd waggle-desktop
pnpm add electron electron-vite electron-builder
pnpm add @waggle-ai/sdk @tanstack/react-query zustand lucide-react clsx tailwind-merge class-variance-authority
pnpm add @radix-ui/react-dialog @radix-ui/react-dropdown-menu @radix-ui/react-tooltip @radix-ui/react-tabs @radix-ui/react-popover
pnpm add -D tailwindcss postcss autoprefixer vitest @testing-library/react @testing-library/jest-dom
```

如果 `@waggle-ai/sdk` 尚未发布，使用 workspace link 或创建 typed shim，文件位置 `src/renderer/sdk/sdk-shim.ts`，并保持接口与本文档一致。

### Step 2：Electron 基础

实现：

```text
src/main/index.ts
src/main/window.ts
src/main/settings-store.ts
src/preload/index.ts
src/preload/types.ts
electron.vite.config.ts
electron-builder.config.ts
```

验收：

```text
pnpm dev 打开桌面窗口；
renderer 无 Node.js integration；
window.waggleDesktop 可读取 / 保存 server config；
openDirectoryPicker 正常返回路径；
```

### Step 3：Design Tokens + App Shell

实现：

```text
styles/tokens.css
styles/globals.css
AppShell
TitleBar
GlobalToolbar
ActivityRail
PrimarySidebar
RightInspector
StatusBar
CommandPalette
```

验收：

```text
截图必须像现代开发者工具；
不是管理后台；
不是普通 SaaS 页面；
支持暗色主题；
focus ring 可见。
```

### Step 4：SDK Client + Fixture Client

实现：

```text
sdk/client.ts
sdk/queries.ts
sdk/run-watch.ts
sdk/fixtures-client.ts
fixtures/*
```

要求：

```text
SDK client 是默认主路径；
fixture mode 仅在 VITE_WAGGLE_FIXTURE_MODE=1 启用；
所有 UI 组件不直接知道 fixture / real，只依赖 hooks。
```

### Step 5：核心页面

按顺序实现：

```text
Welcome
Projects
ProjectDashboard
RunDetail / RunConsole
Confirmations
BoundaryPage
TracePage
Compatibility
Settings
```

### Step 6：核心组件

按顺序实现：

```text
RunConsole
MessageStream
ToolCallCard
ConfirmationCard
BoundaryViewer
TraceTimeline
EvidenceBundlePanel
CompatibilityPanel
JsonInspector
```

### Step 7：真实 API 联调

至少跑通：

```text
connect bootstrap；
project list / upsert；
agent package list；
run create；
watch run events；
confirmation decide；
fetch boundary；
fetch trace；
fetch evidence；
```

### Step 8：高质量打磨

```text
empty states；
loading skeleton；
error actions；
keyboard shortcuts；
copy id / export JSON；
responsive resize；
long trace performance；
visual QA。
```

---

## 16. 交付验收标准

### 16.1 功能验收

```text
用户可以打开 Desktop。
用户可以连接 Control Plane。
用户可以创建 / 选择 Project。
用户可以选择 AgentPackage。
用户可以启动 Run。
用户可以看到 Run stream 或 polling event 更新。
用户可以看到 tool call card。
用户可以处理 pending confirmation。
用户可以查看 RunPermissionBoundary。
用户可以查看 Trace Timeline。
用户可以查看 Compatibility / Doctor。
用户可以导出 redacted evidence。
```

### 16.2 安全验收

```text
Renderer 没有 Node.js integration。
Renderer 不直接调用 fs/shell。
Desktop 不直接执行 tool。
所有业务操作通过 @waggle-ai/sdk → Control Plane。
不保存 provider secret。
不打印 token。
Evidence 默认 redacted。
openExternal 有 allowlist / confirmation。
```

### 16.3 视觉验收

```text
第一眼是现代专业桌面工具，而不是管理后台。
整体是 warm dark / ink surface / honey accent / cyan trace light。
信息密度中高，但不压迫。
状态色清楚，长时间观看不疲劳。
Waggle icon 使用克制但有识别度。
没有赛博霓虹 / 蓝紫渐变 / 游戏 3D / 卡通蜜蜂。
```

### 16.4 性能验收

```text
1000 条 trace events 可滚动。
展开 JSON 不冻结 UI。
Event stream 不导致重复渲染风暴。
路由切换流畅。
窗口 resize 不明显卡顿。
```

### 16.5 不接受项

```text
只做静态页面；
只做 mock fixture；
不能连接真实 server；
不能处理 confirmation；
不能查看 boundary；
不能查看 trace；
ToolCall 只显示字符串日志；
UI 自己执行工具；
Renderer 直接用 Node fs/shell；
```

---

## 17. 推荐首屏与视觉文案

### 17.1 Welcome 文案

```text
Waggle Desktop
Governed Agent Runs, visible from start to finish.

Run AgentPackages inside trusted boundaries.
Inspect every tool call, permission decision, confirmation and trace.
```

中文备用：

```text
Waggle Desktop
让每次 AgentRun 都有边界、有证据、可确认、可回放。
```

### 17.2 Empty Project 文案

```text
No Project selected
A Project is the work unit where Waggle runs AgentPackages.
Open a local folder or connect an external project to begin.
```

### 17.3 Boundary Viewer 文案

```text
RunPermissionBoundary
The least-permission boundary compiled for this AgentRun.
It explains what this agent can do, what it must ask for, and what is denied.
```

### 17.4 Confirmation 文案

```text
Approval required
This action is not executed yet. Waggle is waiting for your decision.
Your decision applies to this run only unless explicitly stated otherwise.
```

---

## 18. 最终交付清单

Gemini 实现完成后，请提供：

```text
1. 完整源代码。
2. README.md，包含安装、开发、连接 Control Plane、fixture mode、打包说明。
3. 截图：Welcome、Project、Run Console、Boundary、Trace、Confirmation、Compatibility。
4. 说明哪些 API 已真实接入，哪些仍为 fixture fallback。
5. 说明如何切换 VITE_WAGGLE_FIXTURE_MODE。
6. 说明安全边界：Renderer 不直接执行工具。
7. 说明下一步 P1：sidecar、file/diff stronger preview、desktop auto update、terminal preview。
```

---

## 19. 附：给 Gemini 的一段式实现指令

请在 `waggle-desktop` 独立仓库中实现一个基于 Electron + Vite + React + TypeScript 的 Waggle Desktop P0。它是 Waggle 的 Reference Client、Dev Console 和 Run Inspector。视觉采用 warm dark IDE 风格，继承 CrewBee 的 ink / honey / fine border / low-noise engineering aesthetic，同时根据 Waggle icon 加入 honey + cyan trace light、dark surface、soft depth 和 hex/trace/boundary 隐喻。应用结构采用现代 IDE workbench：TitleBar、ActivityRail、Sidebar、Main Run Console、Right Inspector、StatusBar。功能实现 Welcome/Connect、Projects、Project Dashboard、Run Console、ToolCallCard、ConfirmationCard、RunPermissionBoundary Viewer、TraceTimeline、EvidencePanel、Compatibility、Settings。所有业务通信必须通过 `@waggle-ai/sdk` 访问 Waggle Control Plane HTTP/SSE API，支持 SSE-first 和 polling fallback。Renderer 不得直接调用 Node fs/shell/runtime/database。可以提供 fixture mode 做 UI 开发，但默认主路径必须是真实 SDK client。请实现 design tokens、组件化结构、loading/empty/error 状态、keyboard shortcuts、redacted JSON inspector 和 evidence export。不要做完整 IDE、完整 terminal、完整 marketplace、权限策略编辑器或复杂 workflow builder。最终交付能 `pnpm dev` 打开桌面应用，并能在真实 Control Plane 可用时跑通 Project → AgentPackage → AgentRun → ToolCall → Confirmation → Boundary → Trace 的完整 UI 流程。
