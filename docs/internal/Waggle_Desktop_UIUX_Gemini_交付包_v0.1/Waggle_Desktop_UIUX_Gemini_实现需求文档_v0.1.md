# Waggle Desktop UI/UX 实现需求文档 v0.1（Gemini 交付版）

> 文档类型：Frontend Product Requirements / UI UX Design Spec / Electron Implementation Handoff  
> 目标仓库：`waggle-desktop`  
> 目标读者：Gemini / 前端工程师 / UI 工程师 / 产品设计协作者  
> 目标版本：Waggle Desktop P0  
> 设计口径：Project-first、Workspace-internal、RunPermissionBoundary-centered、HTTP-first、SDK-first、Electron thin shell  
> 技术栈：Electron + Vite / electron-vite + React + TypeScript + Tailwind CSS + Radix UI + TanStack Query + `@waggle-ai/sdk`  
> 文档目标：把本文件提交给 Gemini 后，可以直接开始实现 Waggle Desktop 的前端界面、交互、设计系统和基础集成骨架。

---

## 0. 给 Gemini 的执行说明

你将实现一个独立仓库 **`waggle-desktop`** 的前端与桌面壳。它不是 Waggle Control Plane，不是 runtime，不是 Tool Proxy，不是 Agent 后端。它是 Waggle 的 **Desktop Reference Client / Governance Console / Run Inspector**。

实现时必须遵守以下原则：

```text
1. 所有真实数据访问通过 @waggle-ai/sdk。
2. Renderer 不直接调用 Waggle core、runtime、database、Tool Proxy、Product Tool Provider。
3. Renderer 不直接访问 Node.js fs / shell / process。
4. Electron Main 只负责窗口、配置、目录选择、通知、外部链接、可选 sidecar 管理。
5. P0 可以连接已有 Control Plane；P1 再做 Desktop-managed local sidecar。
6. P0 可以有 dev fixture adapter，但 UI 主路径必须围绕真实 SDK / API 设计。
7. 不要把 Waggle Desktop 做成完整 IDE clone；先做高质量、极简、可运行的治理观察台。
8. 所有复杂能力渐进显露。普通用户先看到 Project、Run、Message、Tool、Permission、Confirmation、Trace 摘要；调试者再展开 Boundary / Audit / Raw JSON。
```

最终 P0 验收必须满足：

```text
用户打开 Waggle Desktop
  -> 连接 Waggle Control Plane
  -> 打开 / 创建 Project
  -> 选择 AgentPackage
  -> 创建 Session / Run
  -> 看到流式或近实时 Run 输出
  -> 看到 Tool Call / Permission / Confirmation
  -> 能 approve / deny confirmation
  -> 能查看 RunPermissionBoundary / Trace Timeline / Compatibility
  -> 不绕过 Control Plane
```

---

## 1. 产品定位

### 1.1 一句话定位

**Waggle Desktop 是 Waggle 的 Project-first 真实运行与治理观察界面，用于创建 AgentRun、处理确认、查看权限边界、回放工具调用与 Trace / Audit，并验证 Waggle 的受控 RunLoop 能在真实 runtime 上闭环运行。**

英文定位：

```text
Waggle Desktop is a Project-first reference client and governance console for running AgentPackages, handling confirmations, inspecting RunPermissionBoundaries, and replaying tool calls, trace, and audit evidence.
```

### 1.2 Waggle Desktop 是什么

Waggle Desktop 是：

```text
Reference Client
Dev Console Lite
Run Inspector
Permission / Confirmation Workbench
Trace / Audit Viewer
AgentPackage Run Console
Project-first Desktop Shell
Waggle UI baseline for Honeydo / CrewBeeStudio / third-party product chat windows
```

它承担四类职责：

| 职责 | 说明 |
|---|---|
| 运行入口 | 创建 / 打开 Project，选择 AgentPackage，创建 Session / Run，观察输出。 |
| 交互入口 | 处理 permission ask、tool approval、business confirmation、run cancel、retry。 |
| 解释入口 | 查看 RunPermissionBoundary、permission decision、tool call、trace、audit、model / worker compatibility。 |
| 范例入口 | 给 Honeydo、CrewBeeStudio、第三方产品接入聊天窗口提供 UI / UX 基线。 |

### 1.3 Waggle Desktop 不是什么

Waggle Desktop 不是：

```text
不是完整 IDE；
不是 OpenCode Desktop clone；
不是 coding-first agent desktop；
不是产品业务后台；
不是 Product Backend；
不是绕过 Tool Proxy 的本地执行器；
不是直接调用 PI / OpenCode runtime 的调试器；
不是权限策略编辑器；
不是 AgentPackage marketplace；
不是企业审计报表系统；
不是 workflow builder；
不是复杂多窗口工作台。
```

### 1.4 核心差异化

OpenCode Desktop 的核心体验是：

```text
让用户看见 Agent 如何读写代码。
```

Waggle Desktop 的核心体验是：

```text
让用户看见 Agent 为什么能行动。
```

因此 Waggle Desktop 的核心 UI 不是代码编辑器，而是：

```text
Run Card
Tool Call Card
Permission Decision Card
Confirmation Card
RunPermissionBoundary Viewer
Boundary Explain Card
Trace Timeline
Audit Evidence Panel
Worker / Runtime / Model Compatibility Card
```

---

## 2. OpenCode Desktop 对齐与 Waggle 取舍

### 2.1 需要吸收的 OpenCode 基线

Waggle Desktop 需要吸收 OpenCode Desktop / Web / TUI 已证明有效的客户端基线：

```text
1. 多端共用同一套 server / SDK / API。
2. Desktop 是 Electron shell，不重复实现业务逻辑。
3. Renderer 作为 client，通过 HTTP / SSE 连接 server。
4. Main process 负责本地窗口、配置、目录选择、通知、sidecar lifecycle。
5. UI 应有 session list、run view、tool detail、file / diff view、permission ask / confirmation。
6. 支持本地 Control Plane 和远程 Control Plane。
7. 支持 project init / open project / recent projects。
8. 支持 trace / debug / diagnostics。
```

### 2.2 不照搬 OpenCode 的地方

```text
1. OpenCode 是 coding-first；Waggle 是 governed Agent RunLoop。
2. OpenCode 的 Project 通常就是 cwd；Waggle 的 Project 可以是 coding project、Honeydo 用户项目、document case、artifact project 或 logical project。
3. OpenCode 默认工具体验偏 coding；Waggle 默认必须更保守，所有工具调用经过 Tool Proxy 和 RunPermissionBoundary。
4. OpenCode Desktop 可以是主产品体验；Waggle Desktop P0 是 reference client + governance console。
5. Waggle 不把 terminal / editor 作为 P0 核心；P0 核心是 Run / Permission / Confirmation / Trace / Boundary。
```

### 2.3 对齐后的产品原则

```text
OpenCode-compatible usability,
Waggle-native governance.
```

中文：

```text
对齐 OpenCode 的可用性，不复制 OpenCode 的产品重心。
```

---

## 3. 系列产品美术风格与 Waggle Desktop 视觉定位

### 3.1 视觉总方向

Waggle 属于 CrewBeeLab 产品体系，但它不是 CrewBeeStudio 的 Team workbench，也不是官网式 marketing visual。Waggle Desktop 应从 CrewBee 的品牌母体中抽取 **warm paper / ink / honey / fine border / engineering grid / subtle grain**，再结合 Waggle 自己的 **boundary / trace / permission / runtime governance** 气质。

最终视觉定位：

> **Governed Warm Dark Console**  
> 一个温暖暗色、低噪声、高密度、以 RunPermissionBoundary / Tool / Trace / Confirmation 为中心的现代 Agent Governance Workbench。

中文定义：

> **Waggle Desktop 是一个带有 CrewBee 温暖工程秩序的现代受控 Agent 运行观察台。**

### 3.2 与 CrewBee 品牌母体的关系

CrewBee 品牌母体关键词：

```text
现代科技的结构
东方手绘的温度
工程产品的克制可信
Warm Paper
Ink
Honey
Brush Line
Rice Paper
Subtle Grain
Fine Border
Engineering Grid
File Tree
Code Panel
Review Gate
Completion Checklist
Low-noise Premium
```

Waggle 需要继承：

```text
warm dark / ink / honey；
低噪声；
细边框；
工程结构感；
卡片、面板、timeline、状态点；
轻微蜂巢 / 六边形隐喻；
克制动效；
暗色优先；
长期使用不疲劳。
```

Waggle 需要变化：

```text
比 CrewBeeStudio 更偏治理 / 调试 / evidence；
比 CrewBeeStudio 更少 Team 情绪，更强 Run / Boundary / Trace 结构；
可以加入极少量 cyan / teal，用于 boundary、verification、trace signal；
不做大面积 paper 背景，Desktop 主界面以 warm dark / graphite / ink surface 为主；
不强调可爱蜜蜂，不把 icon 重复用成 agent avatar。
```

### 3.3 Waggle icon 视觉解读

附件 1 的 Waggle icon 视觉特征：

```text
深色圆角方形底；
中央黑色治理核心 / runtime core；
两侧半透明面板，像 context / package / project 面板；
蜂蜜金发光条，代表 action / run / tool execution；
极少量 cyan 线条，代表 boundary / verification / trace；
底部六边形节点和连线，代表 evidence / permission / workflow / audit graph。
```

在 UI 中的转译：

| Icon 元素 | UI 语义 |
|---|---|
| 深色圆角底 | App shell / warm dark workbench。 |
| 中央黑色 core | Control Plane / Run core / current run。 |
| 金色条 | active run、allowed action、primary CTA、progress。 |
| Cyan 线 | boundary、trace、verification、compatibility signal。 |
| 六边形节点 | tool call、permission decision、audit evidence、trace event。 |
| 半透明面板 | inspector、artifact、context、boundary viewer。 |

### 3.4 Waggle Desktop 视觉关键词

```text
Warm Dark Console
Ink Surface
Honey Action
Cyan Boundary
Hex Evidence
Run Timeline
Permission Gate
Trace Graph
Tool Cards
Boundary Viewer
Low-noise Density
Engineering Calm
Governed Motion
Private-first Infrastructure
```

中文关键词：

```text
暖黑控制台
墨色界面
蜂蜜金行动强调
青色边界信号
六边形证据节点
运行时间线
权限闸门
追踪图谱
工具卡片
边界查看器
低噪声高密度
工程冷静感
受控行动感
私有化基础设施感
```

### 3.5 色彩系统

P0 先实现暗色主题。浅色主题可以保留 token，但不作为首发验收重点。

#### 3.5.1 颜色比例

```text
Warm dark / ink base: 70% - 80%
Graphite / surface / border / mist: 15% - 25%
Honey accent: 5% - 8%
Cyan boundary accent: 1% - 4%
Red / danger: only for real blocker / denial / failure
Green: only for small passed indicators, not brand color
```

#### 3.5.2 推荐 CSS tokens

Gemini 实现时请先创建 `src/renderer/styles/tokens.css`：

```css
:root {
  color-scheme: dark;

  --wd-bg: #0d1110;
  --wd-bg-elevated: #111715;
  --wd-bg-soft: #151c19;
  --wd-surface: #18201d;
  --wd-surface-2: #202a26;
  --wd-surface-glass: rgba(32, 42, 38, 0.72);

  --wd-ink-strong: #f2ead8;
  --wd-ink: #d8cfbd;
  --wd-ink-muted: #9c9384;
  --wd-ink-subtle: #716a61;

  --wd-border: rgba(242, 234, 216, 0.10);
  --wd-border-strong: rgba(242, 234, 216, 0.18);
  --wd-border-hairline: rgba(242, 234, 216, 0.07);

  --wd-honey: #f4b642;
  --wd-honey-strong: #ffca5c;
  --wd-honey-soft: rgba(244, 182, 66, 0.16);
  --wd-honey-border: rgba(244, 182, 66, 0.34);

  --wd-cyan: #7ce8e3;
  --wd-cyan-soft: rgba(124, 232, 227, 0.14);
  --wd-cyan-border: rgba(124, 232, 227, 0.34);

  --wd-danger: #ff6b5f;
  --wd-danger-soft: rgba(255, 107, 95, 0.14);
  --wd-warning: #f4b642;
  --wd-success: #7ac98d;

  --wd-shadow-soft: 0 12px 40px rgba(0, 0, 0, 0.32);
  --wd-shadow-panel: 0 8px 28px rgba(0, 0, 0, 0.24);
  --wd-glow-honey: 0 0 24px rgba(244, 182, 66, 0.18);
  --wd-glow-cyan: 0 0 20px rgba(124, 232, 227, 0.14);

  --wd-radius-xs: 6px;
  --wd-radius-sm: 8px;
  --wd-radius-md: 12px;
  --wd-radius-lg: 16px;
  --wd-radius-xl: 22px;

  --wd-font-sans: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --wd-font-mono: "JetBrains Mono", "SFMono-Regular", Consolas, monospace;
}
```

可以微调数值，但必须保持：暖黑、墨色、蜂蜜金、极少量 cyan、低噪声、细边框。

### 3.6 排版

```text
主字体：Inter / system-ui。
代码和 JSON：JetBrains Mono / SF Mono。
标题不宜过大，Desktop 是工具不是官网。
主要字号：12 / 13 / 14px。
面板标题：12px uppercase / letter spacing 0.04em。
Run message 正文：14px / 1.6。
Trace / raw JSON：12px mono。
Status badge：11px / 12px。
```

### 3.7 边框、圆角与材质

```text
panel border: 1px solid var(--wd-border)
panel radius: 12px - 16px
card radius: 12px
button radius: 8px - 10px
hairline separator: 1px rgba border
surface 允许轻微 glass，但不做大面积透明和玻璃拟态
shadow 轻，不做强外发光
honey glow 只用于 active / running / primary action
cyan glow 只用于 boundary / trace / compatibility
```

### 3.8 背景与 grain

可在 Welcome / Empty State / About 使用极轻 grain。不要在高频阅读区使用 grain。

允许：

```text
Welcome background；
empty state illustration；
About dialog；
app icon hero；
very subtle panel background texture。
```

禁止：

```text
Message body；
Run output；
Trace raw JSON；
Diff viewer；
Terminal；
Tool output；
Settings form。
```

### 3.9 Icon 使用规则

Waggle icon 使用位置：

```text
App icon；
Welcome screen；
About dialog；
Empty state 小插图；
Title bar 左上角小标识；
Server disconnected hero；
No project empty state。
```

不使用位置：

```text
每个按钮；
每条消息；
每个 Agent avatar；
每个 tab；
每个 toast；
每个 tool call。
```

### 3.10 动效原则

Waggle Desktop 动效要像“受控系统正在运行”，不是营销页。

适合：

```text
run status pulse；
trace node gentle highlight；
boundary compile subtle cyan line；
confirmation card slide-in；
panel resize smooth；
tool call expand/collapse；
message delta smooth append；
small progress shimmer；
```

不适合：

```text
粒子爆炸；
赛博扫描线；
大面积 gradient animation；
强 3D 翻转；
复杂场景插画；
过多 honey glow；
每个 hover 都动。
```

动效参数：

```text
duration: 120ms - 220ms for UI feedback
page transition: 160ms - 260ms
confirmation slide: 180ms
run pulse: 2.4s slow breathing
reduced-motion: 必须支持
```

---

## 4. 视觉提示词：提交给 Gemini 或图像模型使用

### 4.1 Waggle Desktop UI 正向提示词

```text
Design a modern dark desktop governance console for Waggle, a governed Agent RunLoop / Agent Control Plane. The UI should look like a warm dark IDE-like workbench, with ink-black surfaces, graphite panels, honey-gold action accents, subtle cyan boundary signals, fine borders, hexagonal evidence nodes, run timeline cards, permission gates, confirmation cards, trace/audit inspectors and a polished engineering tool feeling. It should be minimal, low-noise, high-density, readable for long sessions, with soft rounded panels, subtle grain only in empty states, and restrained motion. It should inherit CrewBeeLab visual DNA: warm paper, ink, honey, fine linework, engineering grid, but adapt it to Waggle's runtime governance and boundary inspection product. It should not look like a marketing page, SaaS dashboard, cyberpunk AI app, or full IDE clone.
```

### 4.2 Waggle Desktop UI 负向提示词

```text
No blue-purple cyber neon, no high-saturation AI gradients, no glossy 3D UI, no glassmorphism-heavy panels, no realistic bees, no cartoon mascot, no ancient Chinese decorative symbols, no guochao ornamentation, no large paper texture in editor/trace/message areas, no dashboard clutter, no overdecorated icons, no fake terminal hacker aesthetic, no bright pure black background, no heavy shadows, no excessive glow.
```

### 4.3 UI 截图风格提示词

```text
A high-quality screenshot of an Electron desktop app called Waggle Desktop. Warm dark IDE-like workbench. Left activity rail, project/session sidebar, central run console with message stream and tool call cards, right inspector showing RunPermissionBoundary summary and permission decisions, bottom status bar with Control Plane, runtime, model and streaming status. Honey-gold active run accent, cyan boundary highlights, graphite panels, fine borders, low-noise high-density engineering aesthetic. Minimal and polished, not a full code editor, not a marketing page.
```

---

## 5. 信息架构

### 5.1 P0 页面路由

P0 页面：

```text
/                         Home / Server Connect / Recent Projects
/projects                 Project list
/projects/:projectId      Project dashboard
/projects/:projectId/chat Session / Run Console
/runs/:runId              Run detail
/runs/:runId/trace        Trace timeline
/runs/:runId/permission   RunPermissionBoundary viewer
/confirmations            Confirmation inbox
/compatibility            Server / runtime / worker / model compatibility
/settings                 Server URL / auth / preferences
```

### 5.2 Workbench 主结构

采用现代 IDE-like workbench 骨架，但 P0 保持极简。

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Title Bar / Global Toolbar                                                   │
│ Project · Package · Model · Runtime · Server · Command Palette               │
├──────┬─────────────────────┬──────────────────────────────────┬─────────────┤
│ Rail │ Primary Sidebar      │ Main Work Area                   │ Inspector   │
│      │ Projects / Sessions  │ Run Console / Dashboard / Trace  │ Boundary /  │
│      │ Confirmations        │                                  │ Tool /      │
│      │                       │                                  │ Evidence    │
├──────┴─────────────────────┴──────────────────────────────────┴─────────────┤
│ Bottom / Status Bar: Control Plane · Runtime · Model · Stream · Worker       │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 5.3 Activity Rail

P0 Activity Rail：

```text
Home
Projects
Runs / Sessions
Confirmations
Trace
Permission / Boundary
Compatibility
Settings
```

图标建议：

| 模块 | 图标隐喻 |
|---|---|
| Home | Waggle mark / hex core |
| Projects | folder / box |
| Runs | play circle / loop |
| Confirmations | gate / check square |
| Trace | timeline / nodes |
| Boundary | shield / ring / hex boundary |
| Compatibility | pulse / monitor |
| Settings | gear |

不要过度使用蜜蜂图标。

---

## 6. 核心用户流程

### 6.1 Flow A：首次打开 / 连接 Control Plane

```text
打开 Waggle Desktop
  -> Welcome / Server Connect
  -> 输入 server URL / token，默认 http://127.0.0.1:xxxx
  -> 点击 Connect
  -> 调用 GET /client/bootstrap 或 GET /client/compatibility
  -> 成功：进入 Home / Recent Projects
  -> 失败：显示 Connection Error Card + Diagnostics + Retry
```

UI 要求：

```text
连接失败不能只显示 toast；必须有可操作错误卡。
必须显示当前 server URL。
必须提供 retry、edit server、open settings。
P0 可以不内置 sidecar；P1 再实现 Start Local Control Plane。
```

### 6.2 Flow B：创建或打开 Project

```text
Home / Projects
  -> New Project
  -> 选择 local directory 或输入 externalRef
  -> Project-first 创建 / upsert
  -> Waggle 内部处理 Workspace，UI 不要求用户理解 workspaceId
  -> 进入 Project Dashboard
```

UI 术语：

```text
对用户显示 Project。
workspaceId 只在 Debug / Evidence / Trace 中显示。
```

Project 类型：

```text
coding_project
logical_project
task_project
document_project
generic_project
```

### 6.3 Flow C：选择 AgentPackage 并启动 Run

```text
Project Dashboard
  -> 可用 AgentPackage 列表
  -> 用户选择 package
  -> 输入任务
  -> Create Session / Run
  -> 进入 Run Console
```

Run header 必须显示：

```text
Project name
AgentPackage id + version
Run status
Model / runtime badge
Worker badge
Boundary status
```

### 6.4 Flow D：观察 Run 输出

```text
Run created
  -> permission_boundary_compiled
  -> context_packed
  -> worker_scheduled
  -> running
  -> model message delta
  -> tool call requested
  -> permission decision
  -> tool completed
  -> confirmation required / continue
  -> run succeeded / failed
```

UI 要求：

```text
消息流不能只显示最终文本。
Tool call 必须卡片化。
Permission decision 必须可见。
RunPermissionBoundary summary 在右侧 inspector 可见。
Trace timeline 可一键展开。
```

### 6.5 Flow E：处理 Permission Ask / Business Confirmation

当 run 进入 `waiting_for_permission` 或 `waiting_for_confirmation`：

```text
Run Console 中显示 inline confirmation card
Confirmation Inbox 中出现 pending item
用户可 approve once / deny
用户可查看 evidence / boundary explain
提交 decision 后 run 继续或安全失败
```

重要边界：

```text
Desktop 只发送 decision；
Desktop 不直接执行工具；
Desktop 不直接写业务数据库；
BusinessEffectProposal 的最终业务写入由外部 Product Backend 执行。
```

### 6.6 Flow F：查看 RunPermissionBoundary

```text
Run Console / Permission page
  -> 打开 Boundary Viewer
  -> 查看 allowed / ask / deny tools
  -> 查看 path rules / confirmation rules / sandbox / audit requirements
  -> 点击 Explain tool decision
  -> 跳转相关 trace event / permission decision
```

### 6.7 Flow G：查看 Trace / Audit Evidence

```text
Run detail
  -> Trace Timeline
  -> filter event type / tool / permission / model
  -> expand event
  -> raw JSON
  -> copy event id / export redacted evidence
```

敏感字段必须保持 redacted，不允许 UI 自行还原。

### 6.8 Flow H：Compatibility / Doctor

```text
Compatibility page
  -> Control Plane version
  -> protocol version
  -> SDK compatibility
  -> PI adapter status
  -> model gateway status
  -> worker pool status
  -> storage profile
  -> streaming mode: sse / polling
  -> sandbox status
  -> known warnings
```

必须诚实显示当前实现状态。不要把 skeleton / plan 显示成已完成能力。

---

## 7. 页面与组件需求

### 7.1 AppShell

职责：

```text
提供整个 Desktop 的工作台结构；
管理 Activity Rail、Sidebar、Main、Inspector、Status Bar；
支持 sidebar / inspector 折叠；
支持窗口尺寸变化；
保存 layout preferences。
```

P0 布局：

```text
Activity Rail: 48px
Sidebar: 260px - 320px，可折叠
Main: flex 1，最小 520px
Inspector: 360px - 440px，可折叠
Status Bar: 28px
```

### 7.2 TitleBar / GlobalToolbar

显示：

```text
Waggle icon 小标识；
Project switcher；
AgentPackage selector；
Model / Runtime badge；
Server status；
Command Palette input / button；
Settings / Diagnostics shortcut。
```

状态：

```text
Connected
Disconnected
Degraded
Running
Waiting for confirmation
Error
```

### 7.3 Home / Server Connect

空状态要漂亮、克制、亲和。使用 Waggle icon、短文案、2-3 个 quick actions。

文案建议：

```text
Waggle Desktop
Run agents within boundaries.
Connect to a Waggle Control Plane to inspect runs, permissions, confirmations, and trace evidence.
```

Quick actions：

```text
Connect Server
Open Local Project
View Compatibility
Read Setup Guide
```

### 7.4 Project List / Recent Projects

展示：

```text
Project name；
kind；
externalRef；
last run；
pending confirmations；
compatibility warning；
open button。
```

交互：

```text
Create / Upsert Project；
Open recent；
Filter by kind；
Show disconnected state gracefully。
```

### 7.5 Project Dashboard

展示：

```text
Project overview；
AgentPackage list；
Recent sessions；
Recent runs；
Pending confirmations；
Artifacts summary；
Compatibility warnings；
Run starter card。
```

Run starter card：

```text
AgentPackage selector；
Task input；
Model selector, optional；
Start Run button；
```

### 7.6 Run Console

Run Console 是 P0 核心。

区域：

```text
RunHeader
MessageStream
ToolCallList inline
ConfirmationCard inline
Composer
Right Inspector: BoundarySummary / CurrentTool / Evidence
```

RunHeader 显示：

```text
Run id short；
status；
Project；
AgentPackage；
Model；
Runtime；
Worker；
Boundary compiled status；
streaming mode；
```

MessageStream：

```text
assistant delta；
user message；
tool event placeholder；
error card；
final result；
```

Composer：

```text
textarea；
Enter send；
Shift+Enter newline；
Cmd/Ctrl+Enter send；
/ command placeholder；
@ mention placeholder, P1；
```

### 7.7 ToolCallCard

每个 tool call 显示：

```text
tool name；
decision: allow / ask / deny；
risk level；
input summary；
redacted input；
output summary；
redacted output；
latency；
idempotency key；
trace event refs；
audit record refs；
explain button。
```

视觉：

```text
allow: honey / neutral accent；
ask: honey border + gate icon；
deny: red subtle border；
running: honey pulse；
completed: neutral with small success dot；
```

对于 `workspace.patch` / file changes：

```text
changed files；
diff preview；
open in inspector；
accept / reject / revert 为 P1；
P0 只显示 diff 和 evidence。
```

### 7.8 PermissionDecisionCard

展示：

```text
permission id；
tool；
decision allow / ask / deny；
reason；
source: RunPermissionBoundary / WorkspacePolicy / AgentPackagePolicy / ActorPermission；
related tool call；
explain button。
```

### 7.9 ConfirmationCard

统一展示两类 confirmation：

```text
Permission Ask
  工具调用需要用户批准。

BusinessEffectProposal
  Agent 产生业务效果提案，需要外部产品或用户确认后才能最终写入业务系统。
```

字段：

```text
confirmation id；
type；
risk；
requested action；
preview；
related tool / proposal；
boundary explain；
approve once；
deny；
optional reason；
```

P0 不做：

```text
bulk approve；
remember forever；
policy editing；
auto approve production path。
```

### 7.10 RunPermissionBoundary Viewer

这是 Waggle Desktop 的差异化页面。

必须展示：

```text
boundary id；
run id；
project id；
workspace id, debug only；
agent package id / version；
actor ref；
environment；
TTL；
policy hash；
compiled sources；
tool rules；
path rules；
confirmation rules；
sandbox profile；
audit requirements。
```

操作：

```text
Explain tool decision；
Copy boundary summary；
Export redacted JSON；
Open related trace events；
Open permission decisions。
```

UI 设计：

```text
顶部 summary card；
中部 rules tabs: Tools / Paths / Confirmations / Sandbox / Audit；
右侧或底部 explain panel；
raw JSON 默认折叠；
```

### 7.11 Trace Timeline

Timeline 展示：

```text
run.created；
permission_boundary.compiled；
context.packed；
worker.scheduled；
run.started；
model.message.delta；
tool.call.requested；
permission.decision；
tool.call.completed；
confirmation.required；
run.succeeded / failed。
```

能力：

```text
按 sequence 排序；
按 event type filter；
按 tool call / permission / model filter；
展开 raw JSON；
copy event id；
jump to tool card；
jump to boundary explain。
```

视觉：

```text
hex node；
thin vertical line；
honey current event；
cyan boundary / verification event；
red failed event；
```

### 7.12 Confirmation Inbox

聚合 pending confirmations：

```text
按 project 分组；
按 run 分组；
显示 risk / effect / requested by；
approve once；
deny；
view evidence；
view boundary explain。
```

空状态文案：

```text
No pending confirmations.
Agent actions that require your approval will appear here.
```

### 7.13 Compatibility Page

显示：

```text
Control Plane version；
protocol version；
SDK compatibility；
PI adapter status；
model gateway status；
worker pool status；
storage profile；
streaming mode: sse / polling；
sandbox status；
known warnings。
```

Warning 示例：

```text
Streaming fallback: polling only.
Runner is control-plane local execution, not independent worker process.
Sandbox is profile-only; no per-run sandbox instance.
Model provider is local_faux.
```

### 7.14 Settings

P0 Settings：

```text
Server URL；
Auth token；
Theme: dark only / system placeholder；
Density: comfortable / compact；
Streaming: auto / SSE / polling；
Dev fixture mode: off by default；
Open logs；
Export diagnostics；
About Waggle Desktop。
```

不要在 Settings 中做权限策略编辑。

---

## 8. 交互设计原则

### 8.1 极简主义

默认只露出用户完成任务需要的信息：

```text
Project；
AgentPackage；
Run；
Message；
Tool Call；
Permission；
Confirmation；
Run Status。
```

高级信息按需展开：

```text
RunPermissionBoundary；
Trace raw event；
Audit record；
workspaceId；
policy hash；
compiled source；
raw JSON；
```

### 8.2 渐进显露

普通状态：

```text
Run is running.
Tool workspace.read allowed.
Confirmation required for shell.exec.
```

展开后：

```text
Decision source；
Boundary rule；
Policy hash；
Trace event id；
Audit refs；
Raw redacted input/output。
```

### 8.3 键盘快捷键

P0 快捷键：

```text
Ctrl/Cmd + K      Command Palette
Ctrl/Cmd + B      Toggle Sidebar
Ctrl/Cmd + I      Toggle Inspector
Ctrl/Cmd + J      Toggle Bottom Panel / Status details
Ctrl/Cmd + Enter  Send message
Shift + Enter     New line
Esc               Close dialog / popover / stop focus mode
Ctrl/Cmd + R      Refresh current view
Ctrl/Cmd + ,      Settings
```

### 8.4 Focus Ring

```text
focus ring: 1px solid rgba(244, 182, 66, 0.55)
focus shadow: 0 0 0 3px rgba(244, 182, 66, 0.12)
keyboard focus 必须可见
不要使用浏览器默认蓝色 outline
```

### 8.5 空状态

空状态是品牌温度的重要承载点，但必须克制。

Welcome：

```text
小 Waggle icon；
一句短文案；
2-3 个 quick actions；
极轻 honey / cyan glow；
轻微 grain。
```

No Project：

```text
No project opened yet.
Create a Project to run AgentPackages within a governed boundary.
```

No Run：

```text
No run yet.
Choose an AgentPackage and start a governed AgentRun.
```

No Confirmation：

```text
No pending confirmations.
```

### 8.6 Error / Degraded 状态

错误不能只靠 toast。

必须有：

```text
Error card；
明确原因；
Retry；
Open Compatibility；
Open Settings；
Copy diagnostic summary。
```

---

## 9. 技术栈与工程方案

### 9.1 推荐技术栈

```text
Desktop Shell: Electron
Build: Vite / electron-vite
Packaging: electron-builder
Frontend: React + TypeScript
Styling: Tailwind CSS + CSS Variables
UI primitives: Radix UI
Icons: lucide-react 或自定义极简 SVG
State: Zustand 或 Jotai for local UI state
Async Data: TanStack Query
Waggle Client: @waggle-ai/sdk
Streaming: EventSource SSE + polling fallback via @waggle-ai/sdk/interactive
Virtualization: TanStack Virtual
Code / JSON Viewer: Monaco Editor lazy loaded or lightweight code viewer for P0
Motion: Motion One / Framer Motion minimal use
Testing: Vitest + React Testing Library + Playwright Electron E2E
Logging: electron-log or structured console bridge
Preferences: electron-store
```

P0 不建议引入：

```text
完整 terminal emulator；
node-pty；
SQLite local DB；
复杂 sidecar manager；
权限策略编辑 DSL；
workflow canvas；
heavy graph library；
多主题系统。
```

除非已有成熟模板，否则先保持极简。

### 9.2 包与目录结构

推荐仓库结构：

```text
waggle-desktop/
  package.json
  pnpm-workspace.yaml
  electron.vite.config.ts
  tsconfig.json
  tsconfig.node.json
  index.html

  src/
    main/
      index.ts
      window.ts
      config-store.ts
      ipc.ts
      logs.ts
      sidecar.ts              # P1 placeholder

    preload/
      index.ts
      types.ts

    renderer/
      main.tsx
      App.tsx
      routes.tsx

      styles/
        tokens.css
        globals.css
        tailwind.css

      lib/
        waggle/
          client.ts
          client-port.ts
          fixture-client.ts
          query-keys.ts
          run-view.ts
        electron/
          desktop-api.ts
        utils/
          cn.ts
          format.ts
          time.ts

      store/
        layout-store.ts
        settings-store.ts
        run-console-store.ts

      components/
        app-shell/
          AppShell.tsx
          TitleBar.tsx
          ActivityRail.tsx
          Sidebar.tsx
          Inspector.tsx
          StatusBar.tsx
        common/
          Badge.tsx
          Button.tsx
          Card.tsx
          EmptyState.tsx
          ErrorCard.tsx
          Spinner.tsx
          Tooltip.tsx
          CodeBlock.tsx
        run/
          RunConsole.tsx
          RunHeader.tsx
          MessageStream.tsx
          Composer.tsx
          ToolCallCard.tsx
          PermissionDecisionCard.tsx
          ConfirmationCard.tsx
          BoundarySummaryCard.tsx
        boundary/
          BoundaryViewer.tsx
          BoundaryRuleTable.tsx
          BoundaryExplainPanel.tsx
        trace/
          TraceTimeline.tsx
          TraceEventRow.tsx
          TraceFilterBar.tsx
        compatibility/
          CompatibilityPanel.tsx
          CompatibilityCard.tsx
        project/
          ProjectList.tsx
          ProjectDashboard.tsx
          ProjectCreateDialog.tsx
        settings/
          SettingsPage.tsx
          ServerConnectCard.tsx

      pages/
        HomePage.tsx
        ProjectsPage.tsx
        ProjectPage.tsx
        RunPage.tsx
        TracePage.tsx
        PermissionPage.tsx
        ConfirmationsPage.tsx
        CompatibilityPage.tsx
        SettingsPage.tsx

      fixtures/
        projects.ts
        runs.ts
        events.ts
        boundary.ts
        trace.ts
        compatibility.ts

  tests/
    unit/
    e2e/
```

### 9.3 Electron Main Process 职责

Main process 实现：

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
}
```

P1 placeholder：

```ts
interface SidecarManager {
  startControlPlane(options: SidecarOptions): Promise<SidecarInfo>;
  stopControlPlane(): Promise<void>;
  status(): Promise<SidecarStatus>;
}
```

P0 Main 不直接运行 Agent，不直接调用 Tool Proxy，不直接调用 runtime。

### 9.4 Preload API

只暴露最小白名单：

```ts
export interface WaggleDesktopAPI {
  getServerConfig(): Promise<ServerConfig>;
  setServerConfig(config: ServerConfig): Promise<void>;
  openDirectoryPicker(): Promise<string | undefined>;
  openFilePicker(): Promise<string[] | undefined>;
  showNotification(title: string, body?: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  openPath(path: string): Promise<void>;
  getAppInfo(): Promise<DesktopAppInfo>;
}

declare global {
  interface Window {
    waggleDesktop: WaggleDesktopAPI;
  }
}
```

禁止：

```text
window.require；
raw ipcRenderer exposure；
renderer fs access；
renderer shell access；
renderer process spawn；
renderer direct DB access；
renderer direct runtime access。
```

### 9.5 Renderer 数据访问

创建 `WaggleClientPort`，UI 只依赖这个 port：

```ts
export interface WaggleClientPort {
  getBootstrap(): Promise<ClientBootstrap>;
  getCompatibility(): Promise<CompatibilitySummary>;

  listProjects(): Promise<ProjectSummary[]>;
  upsertProject(input: UpsertProjectInput): Promise<ProjectSummary>;
  getProject(projectId: string): Promise<ProjectDetail>;

  listAgentPackages(projectId?: string): Promise<AgentPackageSummary[]>;

  listSessions(projectId: string): Promise<SessionSummary[]>;
  createSession(input: CreateSessionInput): Promise<SessionSummary>;

  createRun(input: CreateRunInput): Promise<RunSummary>;
  getRun(runId: string): Promise<RunDetail>;
  watchRun(runId: string, options?: WatchRunOptions): AsyncIterable<RunEvent>;

  listConfirmations(input?: ConfirmationQuery): Promise<ConfirmationSummary[]>;
  decideConfirmation(input: ConfirmationDecisionInput): Promise<ConfirmationDecisionResult>;

  getRunPermissionBoundary(runId: string): Promise<RunPermissionBoundaryView>;
  explainPermission(input: ExplainPermissionInput): Promise<PermissionExplainResult>;

  getTrace(runId: string): Promise<TraceEvent[]>;
  getToolCalls(runId: string): Promise<ToolCallView[]>;
}
```

真实实现使用 `@waggle-ai/sdk`：

```ts
import { createWaggleClient } from "@waggle-ai/sdk";
import { watchRun } from "@waggle-ai/sdk/interactive";
import type { RunViewState } from "@waggle-ai/sdk/view";
```

Fixture 实现只用于 dev / visual QA，并且 UI 必须明显标注：

```text
Fixture Mode: Not connected to real Control Plane.
```

---

## 10. 数据与状态模型

### 10.1 RunViewState

UI 建议消费聚合后的 `RunViewState`，不要在组件里直接解析 raw event。

```ts
interface RunViewState {
  runId: string;
  projectId: string;
  sessionId?: string;
  agentPackageId: string;
  status:
    | "created"
    | "permission_boundary_compiled"
    | "running"
    | "waiting_for_permission"
    | "waiting_for_confirmation"
    | "succeeded"
    | "failed"
    | "cancelled";

  messages: RunMessageView[];
  toolCalls: ToolCallView[];
  permissionDecisions: PermissionDecisionView[];
  confirmations: ConfirmationView[];
  boundarySummary?: BoundarySummaryView;
  traceSummary?: TraceSummaryView;
  compatibility?: CompatibilitySummary;
  errors: RunErrorView[];
}
```

### 10.2 ToolCallView

```ts
interface ToolCallView {
  id: string;
  runId: string;
  name: string;
  status: "requested" | "running" | "waiting" | "completed" | "failed" | "denied";
  decision: "allow" | "ask" | "deny";
  risk: "low" | "medium" | "high" | "critical";
  inputSummary: string;
  outputSummary?: string;
  redactedInput?: unknown;
  redactedOutput?: unknown;
  latencyMs?: number;
  idempotencyKey?: string;
  traceEventRefs: string[];
  auditRecordRefs: string[];
  relatedConfirmationId?: string;
}
```

### 10.3 ConfirmationView

```ts
interface ConfirmationView {
  id: string;
  runId: string;
  projectId: string;
  type: "tool_permission" | "business_effect_proposal";
  status: "pending" | "approved" | "denied" | "expired";
  risk: "low" | "medium" | "high" | "critical";
  title: string;
  description?: string;
  preview?: unknown;
  requestedBy?: string;
  relatedToolCallId?: string;
  relatedBoundaryId?: string;
}
```

### 10.4 BoundarySummaryView

```ts
interface BoundarySummaryView {
  boundaryId: string;
  runId: string;
  projectId: string;
  workspaceId?: string; // debug only
  agentPackageId: string;
  agentPackageVersion?: string;
  actorRef?: string;
  ttl?: string;
  policyHash?: string;
  allowedTools: string[];
  askTools: string[];
  deniedTools: string[];
  confirmationRules: Array<{ id: string; summary: string }>;
  sandboxProfile?: string;
  auditRequired: boolean;
}
```

---

## 11. API 依赖与 fallback

### 11.1 P0 需要的 Control Plane API

Renderer / SDK 需要这些能力：

```http
GET  /waggle/v1/client/bootstrap
GET  /waggle/v1/client/compatibility

GET  /waggle/v1/projects
POST /waggle/v1/projects:upsert
GET  /waggle/v1/projects/{projectId}

GET  /waggle/v1/packages
GET  /waggle/v1/projects/{projectId}/packages

GET  /waggle/v1/projects/{projectId}/sessions
POST /waggle/v1/projects/{projectId}/sessions

POST /waggle/v1/projects/{projectId}/runs
GET  /waggle/v1/runs/{runId}
GET  /waggle/v1/runs/{runId}/events
GET  /waggle/v1/runs/{runId}/events/stream

GET  /waggle/v1/runs/{runId}/trace
GET  /waggle/v1/runs/{runId}/tool-calls
GET  /waggle/v1/runs/{runId}/permission-decisions
GET  /waggle/v1/runs/{runId}/run-permission-boundary
POST /waggle/v1/runs/{runId}/permissions/explain

GET  /waggle/v1/confirmations
GET  /waggle/v1/runs/{runId}/confirmations
POST /waggle/v1/confirmations/{confirmationId}/decide
```

如果某些 API 尚未实现：

```text
1. 在 client adapter 内部做 feature detection。
2. UI 显示 compatibility warning。
3. 对 events 使用 polling fallback。
4. 不要把 fallback 伪装成完整能力。
```

### 11.2 Streaming 方案

优先：

```text
EventSource SSE
```

Fallback：

```text
poll GET /runs/{runId}/events?afterSequence=n
```

UI 需要显示 streaming mode：

```text
sse
polling
unavailable
```

### 11.3 Reconnect / Resume

```text
断线后保留 last sequence；
重连后从 last sequence + 1 继续；
如果 server 不支持 sequence，fallback 到 full events reload；
RunViewState reducer 必须 idempotent。
```

---

## 12. 安全要求

### 12.1 Electron 安全

```text
contextIsolation = true；
nodeIntegration = false；
sandbox = true if possible；
Preload exposes whitelist only；
No raw IPC from renderer；
Validate all IPC payloads；
No secrets in renderer logs；
External links open via shell.openExternal with confirmation when needed；
```

### 12.2 Waggle 安全边界

```text
Client 不直接执行工具；
Client 不直接调用 runtime；
Client 不直接调用 Product Tool Provider；
Client 不直接读写数据库；
Client 不直接修改 RunPermissionBoundary；
Client 不自行还原 redacted data；
Client 不保存 service credential；
```

### 12.3 Confirmation 安全

```text
Approve / Deny 必须清楚显示影响范围；
高风险确认必须显示 risk；
默认按钮应偏安全；
不要提供生产环境 auto approve；
`dangerously auto approve` 类能力不得进入 Desktop P0。
```

### 12.4 日志与隐私

```text
日志默认不包含 token；
日志默认不包含 raw tool input/output；
导出 diagnostics 时必须 redaction；
copy raw JSON 也应使用 redacted JSON；
```

---

## 13. 性能要求

### 13.1 性能目标

```text
Cold start to first window: < 3s target；
Connect server to Home ready: < 2s target；
Open project to dashboard usable: < 3s target；
Run event append visible latency: < 120ms after event received；
10k trace events with virtualization: no visible freeze；
Large tool output > 100KB collapsed by default；
Raw JSON / Monaco lazy loaded；
Main thread long task < 50ms target。
```

### 13.2 性能策略

```text
virtualized message list；
virtualized trace list；
stream delta coalescing every 33ms - 100ms；
large output lazy render；
raw JSON collapse by default；
Monaco lazy import；
avoid global Zustand subscriptions；
TanStack Query cache scoped by project/run；
React memo for heavy cards；
no expensive syntax highlight during streaming；
```

---

## 14. 可访问性要求

```text
所有可点击控件支持 keyboard；
focus ring 可见；
Dialog trap focus；
Tooltip 不承载唯一关键信息；
颜色不作为唯一状态表达；
Run status 同时有 text + icon；
Risk 状态同时有 label；
支持 prefers-reduced-motion；
重要 live region：run status、confirmation required；
```

---

## 15. 测试与验收

### 15.1 Unit Tests

```text
Run event reducer；
RunViewState mapping；
ToolCallCard rendering；
Confirmation decision state；
Boundary summary mapping；
Trace filter logic；
Compatibility warning logic；
Settings store；
IPC payload validation。
```

### 15.2 Component / Visual Tests

至少准备以下 fixture states：

```text
Home disconnected；
Home connected；
Project dashboard empty；
Run running；
Run waiting for permission；
Run waiting for business confirmation；
Run succeeded；
Run failed；
Tool call allow / ask / deny；
Boundary viewer with tool rules；
Trace timeline with 50 events；
Compatibility degraded；
```

### 15.3 E2E Tests

```text
Open app；
Connect server；
Create / open project；
Select AgentPackage；
Start run；
Receive events via fixture or fake server；
Show tool call；
Show confirmation；
Approve confirmation；
Open boundary viewer；
Open trace timeline；
Open compatibility；
Change settings；
```

### 15.4 P0 验收标准

不可接受：

```text
只展示静态 fixture；
只调用 contract skeleton；
只 polling run status 而不展示 events；
无法处理 confirmation；
无法查看 permission / boundary；
client 直接绕过 Control Plane；
UI 看起来像普通 admin dashboard；
没有明确 Waggle 差异化。
```

必须满足：

```text
1. Desktop 可启动。
2. 可配置 server URL / token。
3. 可显示 compatibility。
4. 可打开 Project Dashboard。
5. 可启动或展示真实 Run。
6. 可显示 Run event stream 或 polling events。
7. 可显示 ToolCallCard。
8. 可显示 ConfirmationCard 并提交 decision。
9. 可显示 RunPermissionBoundary Viewer。
10. 可显示 Trace Timeline。
11. 所有客户端通信通过 @waggle-ai/sdk。
12. Renderer 无 Node.js raw capability。
13. 视觉符合 Warm Dark / Honey / Cyan Boundary / Low-noise Engineering Console。
```

---

## 16. Gemini 实现步骤建议

请按以下顺序实现，不要跳过设计系统和框架边界。

### Step 1：初始化工程

创建 Electron + Vite + React + TypeScript 项目。配置：

```text
pnpm
Vite
Electron main / preload / renderer
Tailwind CSS
Radix UI
TanStack Query
Zustand or Jotai
@waggle-ai/sdk
```

### Step 2：设计系统基础

实现：

```text
styles/tokens.css
styles/globals.css
Button
Card
Badge
Tooltip
EmptyState
ErrorCard
Spinner
CodeBlock
```

先确保视觉基线正确，再做页面。

### Step 3：AppShell

实现：

```text
AppShell
TitleBar
ActivityRail
Sidebar
Inspector
StatusBar
layout store
```

### Step 4：Waggle Client Adapter

实现：

```text
WaggleClientPort
createSdkWaggleClientPort
createFixtureWaggleClientPort
query keys
settings store
```

UI 只依赖 port。

### Step 5：核心页面

实现顺序：

```text
HomePage / ServerConnect
ProjectsPage
ProjectPage
RunPage
ConfirmationsPage
PermissionPage
TracePage
CompatibilityPage
SettingsPage
```

### Step 6：Run Console 核心组件

实现：

```text
RunConsole
RunHeader
MessageStream
Composer
ToolCallCard
PermissionDecisionCard
ConfirmationCard
BoundarySummaryCard
```

### Step 7：Boundary / Trace / Compatibility

实现：

```text
BoundaryViewer
BoundaryRuleTable
BoundaryExplainPanel
TraceTimeline
TraceFilterBar
CompatibilityPanel
```

### Step 8：Electron Main / Preload

实现：

```text
server config store；
open directory picker；
notifications；
open external；
app info；
secure preload bridge；
```

P0 可以不做 sidecar，只留 placeholder。

### Step 9：测试与视觉 QA

实现 fixtures 和基本测试。确保每个状态都有页面截图。

---

## 17. 推荐首屏 UI 文案

### 17.1 Welcome

```text
Waggle Desktop
Run agents within boundaries.

Connect to a Waggle Control Plane to run AgentPackages, handle confirmations, and inspect permissions, tool calls, trace, and audit evidence.
```

CTA：

```text
Connect Control Plane
Open Local Project
View Compatibility
```

### 17.2 Project Empty

```text
No project yet.
Create a Project to give Waggle a governed working unit for AgentRuns.
```

### 17.3 Run Empty

```text
No run selected.
Choose an AgentPackage and start a governed AgentRun.
```

### 17.4 Confirmation Empty

```text
No pending confirmations.
Actions that require your approval will appear here before they continue.
```

### 17.5 Boundary Empty

```text
No boundary compiled yet.
A RunPermissionBoundary appears after an AgentRun starts.
```

---

## 18. Gemini 可直接使用的最终任务 Prompt

将以下内容作为 Gemini 的开发任务说明：

```text
你需要在独立仓库 waggle-desktop 中实现 Waggle Desktop P0。它是 Waggle 的 Electron Reference Client / Governance Console / Run Inspector。

目标：实现一个现代、极简、高可用、高视觉质量的 Electron 桌面应用，基于 @waggle-ai/sdk 与 Waggle Control Plane 通信。不要实现 Waggle 后端、runtime、Tool Proxy 或数据库。Renderer 不允许直接访问 Node.js fs/shell/process，也不允许直接调用 Waggle core/runtime/database。

技术栈：Electron + Vite/electron-vite + React + TypeScript + Tailwind CSS + CSS Variables + Radix UI + TanStack Query + Zustand/Jotai + @waggle-ai/sdk。Streaming 使用 EventSource SSE，fallback 使用 polling。P0 不做完整 sidecar；只支持手动配置 Control Plane server URL，sidecar 留 P1 placeholder。

产品定位：Waggle Desktop 不是 OpenCode Desktop clone，也不是完整 IDE。它对齐 OpenCode 的 Electron client-server 可用性基线，但核心差异是展示 Agent 为什么可以行动：RunPermissionBoundary、Tool Proxy、Permission Decision、Confirmation、Trace/Audit、Worker/Runtime/Model Compatibility。

视觉方向：Governed Warm Dark Console。使用 warm dark / ink / graphite surface / honey accent / subtle cyan boundary signal / fine borders / hex evidence nodes。继承 CrewBeeLab 的 warm paper、ink、honey、低噪声、工程秩序，但 Waggle 要更偏治理、边界、trace、evidence。不要做赛博霓虹、蓝紫渐变、强 3D、可爱卡通、复杂玻璃拟态或普通后台管理界面。

必须实现页面：
- Home / Server Connect / Recent Projects
- Project List
- Project Dashboard
- Run Console
- Run Detail
- RunPermissionBoundary Viewer
- Trace Timeline
- Confirmation Inbox
- Compatibility
- Settings

必须实现组件：
- AppShell, TitleBar, ActivityRail, Sidebar, Inspector, StatusBar
- RunConsole, RunHeader, MessageStream, Composer
- ToolCallCard, PermissionDecisionCard, ConfirmationCard
- BoundarySummaryCard, BoundaryViewer, BoundaryRuleTable, BoundaryExplainPanel
- TraceTimeline, TraceFilterBar
- CompatibilityPanel
- EmptyState, ErrorCard, Badge, Button, Card, Tooltip, CodeBlock

必须实现数据边界：
- 定义 WaggleClientPort
- createSdkWaggleClientPort 使用 @waggle-ai/sdk
- createFixtureWaggleClientPort 只用于 dev / visual QA，并明确显示 Fixture Mode
- UI 组件只消费 WaggleClientPort 和 ViewModel，不直接解析 raw backend details

验收：
- pnpm dev 能启动 Electron app
- 可配置 server URL / token
- 可连接或显示清楚的 disconnected 状态
- 可展示 Project / Run / Confirmation / Boundary / Trace / Compatibility
- 可通过 SDK adapter 订阅 run events 或 polling fallback
- 可处理 confirmation approve/deny UI
- 可展示 tool call allow/ask/deny 与 evidence
- 视觉符合 warm dark, honey accent, cyan boundary, low-noise engineering console
- Renderer 没有 raw Node.js 权限
```

---

## 19. 最终收束

Waggle Desktop P0 的目标不是做一个功能庞大的桌面 IDE，而是做一个 **漂亮、真实、可运行、可解释的 Waggle Reference Client**。

一句话：

> **OpenCode Desktop 让用户看见 Agent 如何改代码；Waggle Desktop 让用户看见 Agent 为什么能行动。**

P0 成功标准：

```text
Project-first 入口清楚；
Run Console 可用；
Tool / Permission / Confirmation 可见；
RunPermissionBoundary 可解释；
Trace / Audit 可回放；
Compatibility 诚实显示；
UI 克制漂亮；
实现极简可维护；
所有真实交互通过 @waggle-ai/sdk + Control Plane。
```
