# Waggle Desktop 产品定位与迭代方向

> 状态：产品与工程方向基线，不等同于已实现功能或版本承诺。
>
> 更新日期：2026-07-22。
>
> 输入：用户提供的 OpenCode 2.0 访谈整理、面向 Waggle 常驻可恢复 Agent 控制面的演化综合，以及 Waggle Desktop 当前代码、MVP 文档和测试矩阵。材料中的规模、成本和模型能力数据在本文中只作为来源观点，不作为 Waggle 已独立验证的事实。

## 1. 结论先行

Waggle Desktop 下一阶段不应被定义为“更完整的 AI 聊天窗口”或“OpenCode 的治理版复刻”，而应被定义为：

> **Waggle Desktop 是 Waggle 的有治理、Session-first 智能体工作台：连接本地或远程的常驻 Control Plane，以 Session 承载长期任务，以显式编排并行推进多个 Run，并让每次行动的边界、确认、证据和产物可理解、可恢复、可审计。**

OpenCode 2.0 最值得吸收的不是某个框架、布局或“彻底重写”的姿态，而是四个产品转变：

1. 从一次性命令行进程转向可长期存在、可从多个客户端恢复的服务。
2. 从等待单个任务完成转向多个独立 Session 并行推进。
3. 从自然生长的接口转向围绕稳定原语设计的 API、事件和扩展协议。
4. 从替用户隐藏复杂度的模型路由转向由高能力协调者显式委派、可观察的多智能体编排。

对 Waggle 而言，还必须增加第五个转变：

5. 从“Agent 能执行”转向“Agent 在明确的 Project、设备、权限和业务确认边界内执行”。

因此，Waggle Desktop 的核心资产不是聊天消息本身，而是以下长期、可组合的对象：

```text
Project
  → Session（长期任务上下文）
    → Run（一次可恢复执行）
      → Delegation / Child Run（显式编排）
      → Permission / Confirmation（行动边界）
      → Event / Trace / Evidence（过程与证明）
      → Artifact（可消费结果）
```

## 2. 对 OpenCode 2.0 理念的提炼

### 2.1 本质：从“工具”变成“持续存在的任务系统”

访谈中的 API 重构、默认服务常驻、跨设备连接、桌面端迁移、移动端计划，本质上指向同一个变化：客户端不再拥有任务生命期，服务才是状态和执行的权威来源。桌面端、Web、脚本或移动端只是进入同一任务空间的不同控制面。

应用到 Waggle：

- Control Plane 必须继续拥有 Project、Session、Run、事件游标、确认和证据的权威状态。
- Desktop 可以关闭、重启或切换设备，但任务不能因此丢失、重复执行或失去上下文。
- 本地 sidecar 是部署与可用性能力，不应成为另一套业务语义；远程 Control Plane 与本地 Control Plane 必须遵守同一 SDK/API 合同。
- Renderer 仍是低权限客户端，不能因为追求“常驻”而把 runtime、数据库、工具执行器搬进 Renderer。

### 2.2 方法：在领域被理解后，重新设计原语和边界

“0 是原型、1 是验证、2 是理解领域后的重构”不是鼓励周期性推倒重来，而是强调：先用真实使用发现领域对象，再主动收敛偶然形成的接口。真正的投入点是 API、事件、扩展机制、跨平台基础组件和性能边界，而不只是表层功能。

应用到 Waggle：

- 以当前已经验证的 Project / Session / Run / Boundary / Confirmation / Evidence 为领域词汇表。
- 在公开 API 中提供稳定、版本化、最小且面向客户端的 projection；不让 Desktop 从内部记录猜测状态。
- 命令必须幂等，事件必须有稳定身份、单调语义和可续接游标，列表必须提供权威摘要并避免 N+1 fanout。
- 新能力先设计 capability negotiation、失败语义、兼容窗口和迁移路径，再设计 UI。
- 只有当现有边界无法安全演进且迁移收益可度量时才进行重构；默认采用按合同、按垂直切片替换，而不是 big-bang rewrite。
- 维护 architecture pressure log，记录被阻塞的客户端或场景、出现频率、兼容层、安全影响及最小修复与合同重构成本；未来 API 2.0 必须由重复证据触发。

### 2.3 方向：并行 Session，而不是让用户排队等待

多标签只是表现形式，真正的产品原语是：多个 Session 可以独立运行、独立选择模型、独立恢复，前台焦点不决定后台任务是否继续。用户需要的是注意力管理，而不是更多同时滚动的聊天窗口。

应用到 Waggle：

- 同一 Project 和不同 Project 中都可存在多个 active Run。
- 默认以 Session 作为写入隔离单元：一个 Session 同时只有一个主动写入 Run；后续输入排队或显式打断。真正并行优先发生在不同 Session/RunWorkspaceView，不能让共享 Workspace 无序竞争。
- 每个 Session 独立保存模型、AgentPackage、推理设置、草稿、事件游标和恢复状态。
- 全局提供“需要我处理”的注意力队列：待确认、失败、已完成、连接中断，而不是要求用户逐个查看 Session。
- 后台任务完成、失败或请求确认时，提供克制且可配置的桌面通知。
- 并排比较是后续视图能力；首先确保并发状态、事件订阅、取消和恢复不会串线。

### 2.4 方向：显式编排，而不是不透明模型路由

文章对模型路由的质疑很有价值：会话中途无提示切换模型可能破坏缓存、成本预期、行为一致性和可解释性。更有价值的模式是让高能力模型负责计划与委派，让成本更低或更专业的子 Agent 执行边界清楚的任务。

应用到 Waggle：

- 用户直接选择模型、连接或由 AgentPackage 声明策略；系统不得静默切换后伪装成同一执行者。
- Orchestrator、Delegation、Child Run、Join 和 Wake-up 应成为公开、可观察的运行原语。
- 每次委派显示父子关系、目标、执行 Agent、模型、预算、状态、产物和失败原因。
- 子 Run 的权限只能继承后收窄或重新请求，不能因为“由主 Agent 派发”而扩大权限。
- 成本优化发生在可审计的编排计划中，而不是发生在不可见的中间层猜测中。

### 2.5 方向：扩展热更新和高价值底层原语

OpenCode 对 Skill 热重载和 OpenTUI 等基础原语的投入说明，Agent 产品的速度上限取决于扩展协议和基础组件，而不只取决于模型生成代码的速度。

应用到 Waggle：

- AgentPackage、Skill、Tool Provider 和 UI capability 都应有稳定 ID、版本、来源和兼容状态。
- Control Plane 负责发现与重载，Desktop 通过事件或 capability revision 刷新，不扫描或执行插件目录。
- 活跃 Run 必须绑定其启动时的解析版本；热重载只影响后续 Run，除非协议显式支持安全迁移。
- 需要优先建设可复用的 Timeline、Diff、Artifact、Approval、Boundary、Trace 和大列表/流式渲染原语。

### 2.6 方向：结果不止是文本，输入不止是键盘

文章中的 Artifact、HTML/SVG 展示、动态 UI 和语音输入反映了两个趋势：Agent 的结果越来越像可直接使用的工作产品；自然语言输入越来越长、越来越口语化。

应用到 Waggle：

- Artifact 应是一等对象，而不是聊天流中的路径提示；需要类型、预览、版本、来源 Run、证据关系和导出能力。
- 富预览默认只展示安全的、经过投影的内容。HTML/SVG 或动态 UI 必须沙箱化，禁止继承 Desktop 权限或读取凭证。
- 语音输入应被视为 Composer 的输入适配器，而不是独立会话类型；转写文本必须可编辑后再发送。
- 本地语音处理的价值主要是隐私、延迟和离线能力，不应未经测量就宣称成本更低。

### 2.7 方法：用真实信任和复用衡量产品，而不是迷信基准

Token 使用增长可以是“用户愿意把更多工作交给产品”的信号，但不能单独作为成功指标，否则会奖励浪费。Waggle 更适合衡量被治理地完成了多少真实任务，以及用户是否能放心离开再回来。

建议北极星指标：

> **每周完成且无需上下文重建的 governed Sessions 数。**

配套指标：

| 维度 | 建议指标 |
| --- | --- |
| 任务价值 | Session 完成率、Artifact 被打开/导出/继续使用率、重复使用率 |
| 持续性 | Desktop 重启或换客户端后的恢复成功率、重复执行率、事件缺口率 |
| 并行效率 | 同时活跃 Session 分布、等待时间下降、注意力队列处理时间 |
| 编排质量 | 委派成功率、子 Run 重试率、Join 后返工率、人工介入率 |
| 治理信任 | 确认响应时间、拒绝后越权尝试数、证据完整率、权限升级率 |
| 成本与性能 | 每个成功任务的 token/费用、峰值内存、空闲内存、启动与恢复时间 |
| 主观质量 | Dogfood 周记、挫败点、用户是否愿意把更长任务交给系统 |

所有遥测默认只记录安全的聚合值和稳定枚举；不得采集 prompt、模型密钥、工具参数、原始证据或文件内容。

## 3. Waggle Desktop 的差异化定位

### 3.1 与 OpenCode 的关系

```text
OpenCode：coding-first，重点是让 Agent 高效操作开发环境。
Waggle：governance-first，重点是让 Agent 在可解释边界内跨任务、工具和环境行动。
```

Waggle 可以吸收 OpenCode 的服务化、多 Session、扩展协议和桌面交互基线，但不能弱化自身最重要的区别：Project 不只等于代码目录，动作不只等于文件修改，权限不只等于一次工具弹窗，结果不只等于代码 diff。

### 3.2 产品承诺

Waggle Desktop 应让用户始终能回答六个问题：

1. 哪些任务正在运行，哪些需要我处理？
2. 这个任务属于哪个 Project 和 Session，关闭客户端后能否继续？
3. 谁把工作委派给了谁，各自使用什么模型、预算和能力？
4. Agent 为什么能执行这个动作，权限来自哪里，是否需要确认？
5. 动作发生在哪个环境或设备，实际产生了什么效果？
6. 最终产物、过程证据和失败原因在哪里，能否恢复、复查和导出？

### 3.3 明确不做

- 不把 Desktop 发展成拥有独立运行语义的第二个 Control Plane。
- 不把 Renderer 发展成 shell、filesystem、数据库或工具执行器。
- 不以“智能”为名静默切换模型、扩大权限或改变执行设备。
- 不因为 OpenCode 重写而启动缺少迁移收益证明的全面重写。
- 不把多标签、移动端、语音或插件市场当成脱离核心合同的增长功能。
- 不以 token 消耗、并发数或功能数量单独代表产品价值。
- 不把完整 IDE、完整终端或通用 workflow builder 重新纳入近期核心范围。

## 4. 当前基础与关键缺口

| 已有基础 | 对后续方向的价值 | 当前缺口 |
| --- | --- | --- |
| Electron + React 统一桌面渲染 | 跨平台一致性已经成立；生产门禁已覆盖冷启动、Session 恢复、进程树内存、renderer heap、第二个 active Run 的 watcher 边际成本，以及含一次 Control Plane 故障的 8 Run/10 分钟生产 Renderer soak | 尚缺多小时、反复/长时间故障和更高部署基数的长时运行预算 |
| Renderer → SDK HTTP/SSE 边界 | 已具备瘦客户端和远程 Control Plane 基础 | 需要更完整的 capability/version 合同 |
| Session-first 路由和持久消息 | 已有长期任务的正确主对象；同一 Project 内多个 active Run 已按 `runId` 独立观察并投影 Session 摘要；待审批和未读终态已在 Session 列表注意力优先呈现 | Timeline 与确认详情仍主要围绕当前 Session；多小时运行、反复/长时间故障和跨设备已读一致性仍需长期证明 |
| SSE + 有序 polling fallback | 已有断线恢复基础 | 需要跨客户端 lease、通知和 resume 语义的产品化证明 |
| 显式模型/Connection 选择 | 已避免 Catalog 等于可执行能力 | 尚无可观察的编排与父子 Run 模型策略 |
| Boundary / Approval / Evidence | Waggle 的治理差异化已经存在；普通 Inspector 可按需读取 product-only RunEvent 里程碑，并通过 SDK 0.8.22 的 Governed Run Evidence 展示脱敏 outcome/validation/decision/resource 投影 | 编排、跨设备和扩展重载还未继承同等级治理语义 |
| Artifact / Files / Changes 投影 | SDK 0.8.19 已提供分页 Artifact Center、权威元数据/来源、惰性安全文本预览、仅下载主动内容、原生流式保存，以及重新鉴权的来源任务与 Diff/Changes 导航；SDK 0.8.22 Evidence 可按资源类别回到现有受治理面板 | 仍缺版本分组、富类型查看器、导出与大产物长时门禁 |
| Sidecar 占位与本地目录错误说明 | 已诚实暴露当前部署边界 | 尚无 Desktop-managed sidecar 生命周期 |

## 5. 迭代主线

### 主线 A：Persistent Task Plane

目标：Desktop 是可替换的控制面，Control Plane 是长期任务权威。

- 自动恢复上次可用的 server profile、Project、Session 和事件游标。
- 明确区分 connected、reconnecting、offline、stale、degraded 和 incompatible。
- 为本地优先体验增加由 Electron Main 监管的 sidecar：安装、启动、健康检查、升级、日志定位和安全退出。
- sidecar 与远程服务使用同一 SDK 和 capability contract；不得出现 Desktop 私有业务捷径。
- 关闭窗口不默认取消服务端 Run；退出时清楚告知后台任务和通知行为。

### 主线 B：Parallel Sessions and Attention Queue

目标：消除“等这个任务完成才能做下一个”的排队心智。

- Runtime state 以 `runId/sessionId` 为键管理多个 watcher、游标、传输状态和 optimistic state。
- Session 列表实时显示 running、waiting for approval、failed、completed 和 unread outcome。
- 统一 Attention Queue 的 Phase 0 已聚合确认与本 Desktop 观察到的失败/完成结果，并保留有界未读/已读去重；要覆盖 Desktop 关闭期间和跨设备结果，仍必须由 Control Plane 提供可续传的任务级 attention feed。
- 每个 Session 独立选择模型、AgentPackage 和 reasoning effort；切换前台焦点不改变后台执行。
- 并排视图和模型比较只能消费同一并发原语，不能建立第二套运行状态。

### 主线 C：Governed Orchestration

目标：让多 Agent 带来效率，同时保留 Waggle 的权限、成本和证据优势。

- 定义 `DelegationView`、`RunLineageView`、`JoinView` 和相应事件。
- 在 Timeline/Inspector 中呈现协调者、子 Agent、模型、目标、预算、状态和产物。
- 子 Run 默认继承并收窄父 RunPermissionBoundary；任何扩大都走显式确认。
- 失败、取消、超时和部分成功必须能沿父子关系传播，但不得被折叠为模糊的“Agent 出错”。
- 提供编排总成本和关键路径，不用炫目的节点动画替代可操作信息。

### 主线 D：Hot-reloadable Capabilities

目标：让 AgentPackage、Skill 和 Tool 能快速演进且不会让活跃任务失去可复现性。

- Control Plane 返回 capability revision、扩展版本和 compatibility 状态。
- Desktop 收到变更事件后刷新可选能力，并解释新增、更新、失效或需重启。
- 活跃 Run 固定解析快照，Evidence 记录所用版本。
- 不兼容扩展必须 fail closed，并提供修复入口；不得静默使用旧缓存。

### 主线 E：Artifacts and Natural Input

目标：让 Agent 的工作以可消费产物结束，并降低表达复杂任务的摩擦。

- 已建立 Artifact Center 的最小可投产合同：分页清单、权威来源、安全文本预览、主动内容仅下载、严格内容校验和流式原生保存。
- 已串联来源 Run、普通 Governed Evidence 与 Diff/Changes：每次跳转重读 Project、Run、Session 并校验引用归属；后续增加版本与导出，并按能力逐类增加文档、表格、图片和代码/patch 查看器。
- HTML/SVG 等主动内容在隔离合同完成前保持 `download_only`，不因 MIME 类型在 Renderer 内直接执行。
- 对可交互内容使用隔离 origin、严格 CSP、无 Node 权限和显式外链规则。
- 在核心持续任务体验稳定后增加 push-to-talk；转写可审阅、可取消、可重录。

### 主线 F：Governed Device and Runtime Network

目标：同一任务可在本地、远程或专用设备上执行，但位置和权力始终显式。

- 定义设备身份、能力、在线状态、信任状态和最近证明，不把 SSH 可达等同于授权。
- Placement 是 Run/Tool 的公开字段；跨设备调用记录来源、目标、授权和结果。
- 首先打通 Desktop ↔ local/remote Control Plane 的恢复，再扩展到多设备执行和移动控制面。
- 移动端以查看状态、处理确认和提交后续指令为优先，不复制完整桌面工作台。

### 主线 G：Performance and Product Finish

目标：长期运行和并发不会把 Electron 的一致性优势换成资源负担。

- 为冷启动、恢复、空闲内存、每个 active Run 的增量内存、长时间流式会话和大 Artifact 设预算。
- Timeline、列表、Raw/Evidence 使用窗口化、惰性加载和有界 projection。
- 性能回归与真实交互截图进入发布门禁；DOM 通过不代表视觉或响应性完成。
- “决定在乎”落实为可重复的设计评审、可访问性、错误恢复、键盘与焦点细节，而不是口号。

## 6. 分阶段路线与进入条件

路线按依赖关系而不是发布日期排序。每一阶段都必须通过产品结果、合同和验证门，才进入下一阶段。

### Phase 0：收敛合同与基线

- 固化公开 Session/Run summary、事件身份、游标、错误、capability 和版本语义。
- 建立多 Run state/watcher 设计，消除全局单 active Run 假设。
- 记录冷启动、恢复、空闲/峰值内存和长时运行基线。
- 为北极星及配套指标定义隐私安全的聚合事件。
- 为 sidecar、orchestration、artifact 分别产出 ADR/API proposal，不先做 UI 假实现。

退出条件：当前单 Session 路径无回归；同一进程可在测试中独立维护至少两个 Run 的有序事件和取消状态；诊断可解释服务与客户端版本兼容性。

当前证据（2026-07-22）：`BackgroundRunWatchRegistry` 已消除 transport 的全局 last-writer-wins 状态；行为测试同时维护两个 Run 的独立 cursor/terminal/cancel 状态，生产 Electron Harness 证明后台 Session 通过自己的公开事件流收敛到 Done 且不抢前台路由或焦点。新增 FE-SES-17 把已访问 active Session 的最小摘要保留在有界进程内 registry：用户从 Project B 切回 Project A 后，Run B 从前台事件流转交到独立后台流，完成时不发送 cancel、不抢路由，并通过 Task activity 与权威 Project 再校验精确打开；它不保存消息历史，也不扫描所有 Project。Task activity 已聚合本机观察到的审批/终态，并通过可配置、默认泛化内容和仅失焦提醒的系统通知发现后台结果；Main 的通知点击只恢复/聚焦窗口并转发有界 ID，Renderer 与抽屉共用同一 Project 权威校验，校验 active 后才精确路由 Run，归档、撤权、离线和已淘汰定位信息都有可见的 fail-closed 结果。已知 active task 存在时，Main 会拦截窗口关闭并明确说明服务端继续执行、关闭不等于取消及通知暂停，默认保留桌面且不产生 Run cancel。WCP-FE-016 的 Waggle `3944a82` / SDK `0.8.16` Attention Feed 已接入：首次建立高水位，后续分页恢复 Desktop 关闭期间和跨 Project 的公开提醒，重复读取由稳定 Run/kind ID 与本机已读墓碑去重，`410` 会从保留页显式重建基线；本地只存服务 URL 和 opaque cursor。确定性生产 Electron门禁已用同一隔离 Profile 完成两次启动；新增部署态门禁进一步在真实 Control Plane 上创建空的临时 Project，确认首启分页追平高水位后关闭 Desktop，在无客户端期间创建并执行持久 Session/Run，重开后仅恢复该终态、精确路由且无 ID 泄露。Attention 的 Project ID 仅作定位：每次 `Open task` 都重新读取公开 Project，已归档或撤权会清除旧卡片并阻止路由；部署态门禁已先证明 active Project 可打开，再归档并重放本机缓存，确认旧缓存 fail closed，所有临时 Project 在报告前归档。门禁现已拆分通用恢复与严格成功两种判定；WCP-MODEL-LIVE-005 移除误导性的占位凭据并注入有效 Coding Plan key 后，严格命令已真实得到 `succeeded`，同时满足 `recoveryGatePassed=true` 与 `modelCompletionRequirementMet=true`，补齐默认 GLM-5.2 关闭期间成功完成和重开恢复证据。WCP-FE-017 的 Waggle `88278ac` / SDK `0.8.17` Active Task Snapshot 也已接入：冷启动按 capability 读取一次稳定分页序列，完整枚举当前 caller 可见 active Run，再将最新 24 条泛化摘要交给独立 watcher 从服务端 `eventSequence` 后续传；不按 Project 扫描 Session、不读取标题/消息、不执行或取消 Run，超限和读取失败均有可见反馈。Snapshot 恢复项继续使用 5 秒有序 polling；其余后台 Run 按审批、已访问和普通任务排序，最多两个占用 SSE，超出预算者同样进入有序 polling，前台 Run 保留独立 reader。游标在首事件、每 32 事件、终态和停止时写入，未变化的 Session activity 最多每 15 秒进入 React，审批/状态/终态仍立即投影。FE-PERF-08 已在生产 Electron Renderer 中以 8 个独立 Session/Run、250/500/1000/2000/4000 ms 混合公开事件速率持续 10 分钟，全部精确收敛终态且前台路由与 Composer 可用；峰值 working set 518.2 MB、p95 516.1 MB、private 233.6 MB、renderer heap 8.5 MB、CDP p95 1.6 ms，2 SSE + 6 polling，未触碰模型凭据或付费执行。真实部署恢复/严格模型门禁均已复验通过。生产 Electron Harness 已证明两条跨 Project Run 在完整 Renderer 重启后恢复、原生退出保护识别数量且普通模式无 ID；真实部署 `limit=1` 得到 11 页/11 条唯一 queued Run。FE-SES-19 进一步把 AgentPackage、Connection/model 与 reasoning effort 从全局单例改为按 Control Plane authority、Project、Session 隔离的有界非敏感偏好；两个 Session 的不同选择可反复切换并跨 Renderer 重载恢复，新 Session 默认与既有 Session 设置明确分离，首次 live 启动仍保持 Control Plane Default。诊断导出包含按 Run 分组的 transport 状态；冷启动/恢复/总内存、第二个 active Run 的 15 秒边际预算和 8 Run/10 分钟混合速率门禁均已建立。Phase 0 仍缺真实 retention expiry 门禁、多小时运行与重连风暴、隐私聚合事件以及 sidecar/orchestration/artifact ADR。

重连风暴补充证据（2026-07-22）：所有 ordered replay 现在共享每 Control Plane client 两个 permit，前台恢复优先；SSE/replay 响应头各有 5 秒可取消 deadline，初次 replay 失败不会立刻再抢 SSE，后台 SSE fallback 仍保持 5 秒 polling。FE-PERF-08 在生产 Electron Renderer 中以 8 个独立 Session/Run、250/500/1000/2000/4000 ms 混合公开事件速率持续 10 分钟，并注入一次 8 秒 Control Plane 故障：31 次 replay 得到真实 503、2 条 SSE 断开、8/8 从已有 sequence 恢复、最大并发 replay=2，全部精确收敛终态且前台路由与 Composer 可用。峰值 working set 562.5 MB、p95 560.9 MB、private 230.6 MB、renderer heap 8.5 MB、CDP p95 1.6 ms；峰值 WS 相对充分加载基线 +14.7 MB，终态 -11.3 MB。该证据取代上段不含故障注入的旧 FE-PERF-08 数值；Phase 0 的剩余项相应收敛为真实 retention expiry、多小时运行与反复/长时间故障、隐私聚合事件以及 sidecar/orchestration/artifact ADR。本轮未触碰模型凭据或付费执行。

重复长故障补充证据（2026-07-22）：FE-PERF-08 进一步扩展到 16 个独立 Session/Run、12 分钟和三个 30/45/60 秒故障窗口。333 次 replay 得到真实 503，首轮两条 SSE 断开；每个窗口均 16/16 从已有 sequence 恢复，19,604/19,604 条确定性 progress 与 16 个唯一 terminal 全部收敛，最大并发 replay=2，execute/cancel 均为 0，前台 route/Composer 全程可用。生产 Electron working set max 571.9 MB/p95 568.3 MB、private 236.8 MB、renderer heap 8.9 MB、CDP p95 1.9 ms，终态 WS 相对充分加载基线 -10 MB。测试过程中先暴露并修复了非终态 AsyncIterable 意外退出后 watcher 被静默删除的问题：registry 现在保存期望 target 并从已发布 cursor 有界自愈，终态、显式停止和 target 移除不会重启；重复 503 的技术日志也被限制为首次与达到最大退避两个节点，普通 transport 状态仍逐次如实更新。Phase 0 的故障缺口现收敛为已配置但尚未执行的两小时 release soak、真实 Control Plane 的反复长故障、retention expiry、隐私聚合事件以及 sidecar/orchestration/artifact ADR。

Retention、职责边界与指标补充（2026-07-22）：FE-ATTN-02 的两次生产 Electron 启动门禁现会让已持久 opaque cursor 收到真实 HTTP `410 attention_cursor_expired`，随后从保留分页重建有界 Task activity、只投影泛化内容、推进新 cursor、精确路由并保持 execute/cancel 为 0；大历史重建最多投影 50 条，并优先保留仍待用户动作的 approval，再用最新终态填充。历史重建不会为每条 retained item 发送原生系统通知，普通增量仍遵守用户通知设置，避免长 retention window 造成 UI/通知风暴。安全报告升级到 schema 2。一次零 mutation 的部署态只读探测也确认当前服务会返回 410、稳定错误 code 与 earliest replacement cursor，但该探测依赖服务端私有 cursor 编码，因此没有被固化成 Desktop release gate；客户端继续把 cursor 当 opaque，耐久 fixture 应由 Control Plane acceptance runner 产生。新增 [`architecture-decisions.md`](./architecture-decisions.md) 固化 Control Plane 的 durable task/orchestration authority、Desktop sidecar 仅管理部署生命周期、Artifact/Evidence 作为受治理 Run 输出的边界；[`privacy-safe-product-metrics.md`](./privacy-safe-product-metrics.md) 定义不可关联的日级聚合 schema、禁止字段、同意/保留前置条件，并明确当前 Desktop 不传输产品遥测。确定性 retention transport、ADR 和指标定义已闭环；服务端拥有的部署态 retention fixture、真实 Control Plane 反复长故障、两小时 release soak 结果以及未来遥测 transport/consent 合同仍待收口。

模型设置减法补充（2026-07-22）：真实 UI case 的截图审查发现 Settings 默认平铺整个 discovery Catalog，会让大量不可执行 Provider 与重复 Connect 挤占主要配置面。现在主列表只保留 Control Plane Default、已配置 server Connections 和 device Providers；完整 Catalog 默认折叠在带数量的 `Browse model catalog` 中，用户打开后先搜索 Provider/Model，再为需要的条目建立 Connection。Composer selector 仍能搜索 Catalog 且保持 discovery model disabled。该减法保留模型能力与治理边界，同时让常用设置密度对齐 Codex/OpenCode。

服务端韧性协作补充（2026-07-22）：Waggle `a53de62` 已提供服务端自有 `resilience:acceptance` runner，以隔离 PostgreSQL development deployment 和主机反向代理对 Events/Attention/Active Task 三类 GET 注入故障；没有生产 chaos API、客户端私有入口或模型 key。1/2/3/5 秒快速矩阵已真实通过多类 503 恢复、Attention 410/retained baseline、accepted authority、唯一 terminal、完整持久 sequence、零重复副作用和固定清理；首轮错误地把 product visibility 跳号当数据丢失的失败报告也被保留。正式 1/2/3/5 分钟计划入口已就绪但尚未执行，将在 Desktop 2 小时 soak 后串行运行，避免并发容器资源污染 Electron 内存证据。

FE-SES-20 已补齐每 Session 未发送草稿：Desktop Main 使用 OS `safeStorage` 加密正文，以 Control Plane authority / Project / Session 的 SHA-256 哈希作为作用域键并限制为最近 100 条；Renderer storage 与磁盘均不出现明文。两个 Session 的不同草稿已经过往返切换和完整 Renderer 重载恢复，安全存储不可用时 Composer 会明确告知。SDK 同步升级到 0.8.18，Bootstrap 的 Attention/Active Task capability 直接使用正式类型，不再依赖本地 map 窄化。

最新默认模型 dogfood（2026-07-22）再次证明真实门禁必须高于静态配置成功：Desktop 能用语义 Project 入口创建新 Session、立即显示受治理启动反馈并进入持久 Run，但当前部署的默认 Coding Plan `zai/glm-5.2` 在 `run.started` 后以公开 `model_adapter_failed` 终止且没有增量输出。Desktop 保留真实失败与 Diagnostics，不把 Catalog active 或历史成功证据当作当前可用；WCP-MODEL-LIVE-006 已要求服务端复验适配器、Connection 权益和创建应答延迟。只有“增量 UI、成功持久消息、UI 归档”完整重跑通过后，才恢复默认模型可投产结论。

Waggle `d8451b1` 部署后，WCP-MODEL-LIVE-006 的基础闭环已恢复：Desktop 在不提交 model/provider override、显式 Low reasoning 的新 Session 中得到 26 条 delta，精确持久化 `GLM52_WCP006_OK`，约 157 秒到达终态并通过 UI 归档。live adapter 的持久消息门限由固定 180 秒改为默认 10 分钟、可在 1–15 分钟间配置；失败时报告公共状态和事件进度，并只取消/归档本次新建的精确测试 Run/Session。该成功不能掩盖另一轮四个简短要点任务连续推进到 220 条 delta、超过 8 分钟仍无持久消息或终态的体验问题：它不触发 120 秒“无事件”watchdog，却仍不满足普通桌面任务的有界收敛和指令遵循。当前结论因此是默认模型短响应可用，常规任务成熟度仍需以受限输出、收敛时延和稳定终态继续联合验收。

该 dogfood 同时暴露并修复了“连接表面健康但终态丢失”的客户端假活跃：前台 SSE 五秒无数据会让位给有序 replay；当前 active Run 另以五秒低频精确读取公共 Run 权威终态，发现 terminal 后更新 Session、加载持久消息并停止 reader。真实失败复验已从长期 `Working / Preparing context` 收敛为侧栏/头部 `Failed`、持久失败消息和 backup-updates 提示；整个对账不发送 execute、cancel、ack 或自动重试。

Polling-only 的后续真实网络验收纠正了一个测试误判而没有制造产品噪声：设置切换确实重建 runtime client，精确新 Run 产生 ordered replay 且 SSE 请求为 0；普通模式继续显示泛化 `Live updates ready`，只有技术/Developer Mode 才需要 `Polling live`。同一验收的默认 GLM 从前三次 `model_adapter_failed` 变化为发出 24 条 delta 后长期停滞且未终态，测试已取消并归档自己的 Session；这证明 WCP-MODEL-LIVE-006 是间歇性 adapter/stream 生命周期问题，而非单一静态凭据错误。

FE-SES-21 已让 Session 列表直接消费现有有界 Attention/审批状态：待处理 Session 从时间历史提升到 `Needs attention`，用 Review/New result 区分原因，顶栏 Session switcher 使用同一投影排序。打开 Session 时同步落已读墓碑，路由 effect 仅作为通知激活等入口的兜底；生产 Electron 门禁证明后台完成实时迁组、精准路由、单项已读、Renderer 重载不复活及普通模式无内部 ID。该能力不新增服务端状态，也不冒充跨设备 read acknowledgement；跨设备一致性仍需独立 Control Plane 合同。

FE-SES-22 把 Active Task Snapshot 从“重启后后台继续观察、退出时只显示数量”提升为普通用户可管理的全局控制入口：Status Bar 在只有 running task、没有新结果时也可打开 Task activity；抽屉对前台/后台 Run 去重，将 `In progress` 与 `Updates & review` 分组，并补回 snapshot 恢复的 `waiting_confirmation` 任务。打开 active task 前仍重读 Project 权威状态，自动恢复阶段零 Project Session fanout、零 execute/cancel，只有用户显式打开后才加载一次目标 Sessions。生产 Electron Harness 在完整 Renderer reload 后验证两个跨 Project Run、网络因果、普通模式无 ID、32px 操作目标和无横向溢出；视觉证据为 `.local/desktop-harness-artifacts/fe-ses-22-active-task-control-center.png`。这复用现有服务端原语，不新建第二套队列或运行状态。

FE-SES-23 继续补齐长任务的可理解性：Task activity 对 running 与 waiting-confirmation 卡片显示由 Active Task Snapshot 或后续公开 Event timestamp 驱动的中性 `Last activity`，抽屉打开期间每 15 秒只刷新相对时间文案。公开 transport 进入 reconnecting 时显示 `Restoring updates`，健康 polling 不误报；Desktop 绝不把本地经过时间推断为 stalled/timed out，也不展示 transport detail、last error 或内部 ID。生产 Electron Harness 以完整 Renderer reload 恢复 1/2 分钟前活动的两个跨 Project Run，验证时间真相、健康 transport、隐私和布局；视觉证据为 `.local/desktop-harness-artifacts/fe-ses-23-active-task-freshness.png`。真正的停滞/过期仍只接受 Control Plane 的 Event/terminal 合同。

FE-SES-24 把 Task activity 从“只能跳转到任务”推进为安全的全局控制入口：running 卡片可先确认再 Stop，Escape 只撤销确认并恢复到重建后的触发按钮。确认动作不信任 snapshot/local registry，而是重读精确 Project、Run、Session，核对三者归属并只接受已知可取消状态；未知状态、terminal race、撤权或引用漂移全部 fail closed。每次显式尝试用同步门禁去重后发送一次 `cancelledBy=desktop:user`，503 保留原位 Retry；成功不导航、不乐观改状态，仍由 `run.cancelled` Event 收敛。生产 Electron Harness 在三个 Project 恢复两个 running 与一个 waiting-confirmation 任务，分别验证打开 A、停止 C、Esc 零网络、503、双击去重、一次一 cancel、跨 Session 不串线和普通模式无 ID；视觉证据为 `.local/desktop-harness-artifacts/fe-ses-24-global-task-stop-confirmation.png`。这继续复用 Control Plane 公共 cancel/Events，不新建客户端终态。

FE-RUN-15 接收 SDK 0.8.20 的 `model_output_limit_reached/output_limit` 合同，把模型因输出预算停止从泛化失败提升为可恢复的产品语义：普通用户会明确知道部分响应未被 Waggle 当作完成结果，并被引导缩短或拆分任务；服务端判定 `retryable=false` 时不显示盲目 Retry。`Revise task` 只在 Composer 为空时恢复原任务，已有 Session 草稿保持不变，并在同一帧快速输入/点击下读取受控输入的当前值。生产 Electron Harness 证明两条路径均恢复焦点且不产生 Run create/execute/cancel；视觉证据为 `.local/desktop-harness-artifacts/fe-run-15-output-limit-recovery.png`。这直接闭合模型预算合同，不在客户端伪造更高预算或自动重跑。

FE-RUN-16 把模型选择从“提交前静态配置”推进为可恢复的运行时控制面：当 Control Plane 以结构化 `409 run_model_policy_denied` 表明连接已删除、禁用、越权或不再提供该模型时，新任务与会话 follow-up 都保留草稿，并各刷新一次 Catalog/Connections。界面不会静默切换默认模型，也不会展示服务端 message、连接 ID 或私有 details；它阻断再次发送、把焦点交给 `Choose model`，并只在用户明确选中可用连接后解除恢复状态。SDK 的幂等传输重试仍被视为一个逻辑请求，选模型动作不创建额外 Run。这与 OpenCode 风格的显式状态和可恢复控制面一致，同时保留 Waggle 的服务端治理权威。

FE-CAP-01 已把 Workbench 刷新从局部文件重读提升为明确的 Project 数据与当前运行能力刷新：Session、Files/Changes、AgentPackages、Model Catalog/Connections 使用一个合并的 busy/error/recovery 流程，重复点击只产生一次逻辑操作。暂时性 Session 或 AgentPackage 错误保留最后可用状态，真实 `503` 与 Diagnostics 可见；服务端未携带 `latestRunSummary` 时不会把更新的事件流审批/终态降级成 `Ready`。Outputs 的首次加载与紧邻刷新共享同一个在途请求，避免将 SDK 有界重试放大。该交付只提供安全的手动刷新，不把当前合同描述成 OpenCode 式 Skill/Tool/AgentPackage 版本化热重载；后者仍属于 Phase 4 的服务端 capability revision/event 工作。

FE-ART-02 已验收 WCP-ART-019 / SDK 0.8.19：Desktop 按精确 capability 读取稳定不透明分页，使用权威元数据与来源摘要；安全文本以 Base64 解码后仅在惰性 `<pre>` 中分页展示，HTML 等主动内容保持仅下载且不会发起预览请求。内容读取对 Project、Artifact、revision、hash、range、用途与 security disposition 全部 fail closed；原生下载由 Main 进程顺序写入分块，取消、切换、Renderer 故障和退出都会清理未完成文件。生产 Electron Harness 覆盖分页、重复项、三次 `503` 后恢复、键盘焦点、路由/草稿保持与无主动内容节点；纯测试覆盖内容反例和精确流式字节，部署态 Control Plane 只读核验确认 capability、权威元数据和安全预览。`artifactRichPreview` 与 `artifactExport` 当前为 false，因此版本分组、导出和沙箱富预览仍是明确后续，而不是隐含承诺；普通用户的受控 Run Evidence 已由 FE-EVID-02 独立闭环。

FE-ART-03 将 Artifact provenance 从静态说明变为可操作闭环：普通用户可回到来源任务，存在 `diffRef` 时可直接打开精确 governed Changes；两个动作都先重读 active Project、Run 与所属 Session，并校验 `runRef/evidenceRef/diffRef` 一致性。陈旧、撤权、跨 Project 或引用漂移只会在原位显示可恢复错误，不会把缓存引用当作授权，也不会产生 execute/cancel。生产 Electron Harness 已注入 Project `403` 并证明请求在 Session 导航前停止，恢复后精确打开权威 Session/Run；关联变更跳转与完整 Diff/审批回归同时通过。Artifact 后续缺口收敛为版本分组、导出和富类型沙箱；普通用户 Run Evidence 已由 FE-EVID-02 接入，不再笼统声称来源 Run/Diff 或 Evidence 未串联。

FE-CHAT-17 接收 SDK 0.8.21 的 `run.progress` 与结构化 `ToolFailure`，把复杂任务的“仍在运行”提升为服务端权威的 preparing/model/tool/approval/finalizing 阶段，同时保持终态、审批和事件 sequence 的唯一权威。阶段只复用现有 Run 标题，不增加进度面板；旧服务继续走保守事件投影。Tool failure 只在原有紧凑工具行展开区和唯一 Inspector 中显示脱敏 reason 与可操作 recovery action，不解析 message、raw output 或 trace，也不把 input fingerprint 暴露给普通用户。这是 Waggle 相对通用聊天壳的差异化：长链执行的治理状态和恢复选择可见，但界面仍遵守极简与最小必要原则。

FE-EVID-01 修正了 Inspector 文档与产品实现的漂移：普通标签此前声称包含 Activity，实际只有 Developer Activity Log。现在用户可按需打开 product-only Task history；客户端再次检查 `visibility=product`，把 delta、未知事件、payload、raw type 和所有标识丢弃后，只保留创建、准备、工具、审批、产物与终态等可理解里程碑。生产 Harness 故意返回开发事件和消息正文，并连续注入三次 `503`，证明界面 fail closed、一次 Retry 原位恢复、请求次数有界且没有横向标签溢出；视觉证据为 `.local/desktop-harness-artifacts/fe-evid-01-product-task-history.png`。

FE-EVID-02 接收 Waggle `7324c07` 与 SDK 0.8.22：只有选中 Run 且 bootstrap 广告 `governedRunEvidence.v1` 时，右侧 Inspector 的现有 Activity 内才出现默认折叠的普通 Evidence disclosure，不增加第五个 Inspector tab 或全局入口。用户打开后只请求 20 条 typed/redacted 详情；outcome、validation、approval/policy 聚合与 Artifact/Changes 数量来自 Control Plane，不从 Task history、legacy evidence、trace、ToolCall 或本机文件推断。Artifact/Changes 动作只进入现有受治理面板并重新鉴权；分页 cursor 保持 opaque，403/404/410 清空详情并显示真实错误。该设计借鉴 Codex/OpenCode 的按需右侧上下文，但把可恢复、可审计、服务端权威的 Evidence 保留为 Waggle 的产品优势，而不新增第二条技术时间线。

### Phase 1：多任务工作台

- 多 active Session、后台恢复、状态徽标、未读结果和 Attention Queue。
- 每 Session 的模型/AgentPackage 设置与通知。
- 并发、断线、取消、确认幂等和跨 Session 隔离测试。

退出条件：两个以上 Run 可并行执行且无消息、模型、确认或取消串线；关闭并重开 Desktop 后可恢复；用户无需逐个打开 Session 即可发现待处理事项。

### Phase 2：常驻本地/远程体验

- Electron Main sidecar supervisor 和统一 server profile 体验。
- 后台 Run 生命周期、系统通知、升级与兼容性诊断。
- 本地与远程 Control Plane 的一致恢复和安全边界测试。

退出条件：本地安装后可可靠连接/恢复；sidecar 崩溃、端口冲突、版本不兼容和升级失败都可诊断且不丢任务；Renderer 权限边界保持不变。

### Phase 3：显式多 Agent 编排

- 父子 Run、Delegation、Join、预算和权限继承 projection。
- 编排 Timeline/Inspector、关键路径、失败恢复和成本汇总。
- 明确模型策略；不透明中途路由保持禁止。

退出条件：每个子 Run 的来源、模型、权限、状态、费用和产物可追溯；部分失败与取消不被伪装成整体成功；权限扩大必须有独立确认记录。

### Phase 4：热扩展、富产物与跨设备

- AgentPackage/Skill/Tool capability revision 和安全热重载。
- Artifact Center 后续的版本联动、导出、沙箱富预览，以及语音输入；普通 Governed Evidence 已由 FE-EVID-02 接入。
- 设备注册、placement、跨设备确认与移动端控制面。

退出条件：热重载不改变活跃 Run 的可复现性；富内容无法越过沙箱；跨设备动作有明确身份、授权、placement 和 evidence。

## 7. 工程方法与决策规则

后续方向决策同时参考私有演进文档 `E:\0-Notes\my-notes-private\4-项目与事业档案\03-Waggle\Waggle从受控运行骨架到常驻可恢复Agent控制面的演化方向.md`。采用的是“Control Plane 是唯一运行真相、Client 可丢弃重连、Session 是持久工作单元、恢复必须有资格与证据、真实 dogfood 触发重构”的判断框架，而不是逐项复刻 OpenCode 2.0；该文档是决策输入，不替代公开 SDK 合同、需求文档和可重复门禁。

### 7.1 “奢侈地设计”要变成可审查过程

对 API、状态模型、权限、扩展和跨设备等高杠杆决策，至少比较三个候选方案，并记录：

- 用户任务与失败场景；
- 领域对象和不变量；
- 安全、隐私、性能和兼容性代价；
- 对 SDK、Desktop、Web/移动端和第三方集成的影响；
- 迁移、回滚与可观测性方案；
- 为什么此时值得做，什么证据会推翻选择。

普通样式或局部组件调整不需要同等级仪式。设计投入应与不可逆性和影响面成正比。

### 7.2 优先建设 Agent 不能替代的原语

优先级高：

- 稳定 API/SDK、事件恢复、幂等命令；
- 权限编译、确认、Evidence 和 redaction；
- 并发状态隔离与跨客户端一致性；
- Diff/Artifact/Timeline 等可复用高性能组件；
- 版本、能力和扩展兼容协议。

优先级低：

- 只增加视觉热闹度的 Agent 动画；
- 缺少权威后端语义的前端模拟功能；
- 为单一模型或提供商制造的隐式捷径；
- 无真实任务证据支撑的全量重写。

### 7.3 Dogfood 和验证闭环

每个方向性功能都要经过：

```text
真实团队任务
  → 记录等待、介入、失败、恢复和资源数据
  → 提炼重复摩擦
  → 调整原语/API
  → 自动化关键不变量
  → 生产构建交互与截图验收
```

功能被频繁使用只是线索；完成质量、可恢复性、治理正确性和单位任务成本共同决定是否成熟。

## 8. 对后续 PRD 和开发任务的要求

涉及以上方向的 PRD、issue 或实现计划必须：

1. 标明属于哪条主线和哪个 Phase。
2. 区分当前事实、目标状态和未验证假设。
3. 先定义 Control Plane/SDK 公共合同，再定义 Desktop projection 和交互。
4. 写出并发、断线、重放、幂等、权限、redaction、版本不兼容和资源预算验收。
5. 说明是否影响 Renderer 安全边界、活跃 Run 可复现性或跨客户端一致性。
6. 使用 [`frontend-feature-test-matrix.md`](./frontend-feature-test-matrix.md) 建立功能与自动化/人工验收的追踪关系。

这份方向文档应随着领域理解和真实使用证据迭代，但产品定位、透明权限和服务端权威这三项变化必须通过明确决策记录，而不能在单个功能开发中被悄然改写。

## 9. 2026-07-22 工程 RC 交付边界

本轮近 24 小时连续开发以“工程 Release Candidate”收口，而不把签名后的公开发行包冒充为已经交付。稍宽松的终止条件是：最终源码通过完整 CI、production Electron Harness 与关键截图人工复核；复杂真实模型任务和多 Session 恢复已有可重复证据；当前长测至少跨过 60 秒和 120 秒真实 503 窗口且进程、Renderer 与资源保持健康；最终提交已推送并可启动。以上条件满足后停止继续增加产品功能。

当前证据已经超过该边界：Coding Plan GLM-5.2 的复杂任务成功执行 55 个唯一 ToolCall、5 次确认和 13,940 个无重复事件；16 Session、12 分钟 resilience 完成 19,604/19,604 条进度并跨过 30/45/60 秒故障；服务端隔离快速矩阵完成 1/2/3/5 秒真实 503、唯一终态、零 sequence gap 和零重复副作用；本次独立 release-soak 基线又跨过 60 秒与 120 秒窗口，窗口前后 Renderer 响应且内存无异常增长，随后按终止条件主动停止。因此未跑满的 Desktop 2 小时计划与服务端 1/2/3/5 分钟正式矩阵是后续发布置信度工作，不再阻塞本次工程 RC，也不会被表述成已经完成。

公开生产发布仍有一个明确的外部操作前提：在原生 CI runner 配置真实 Windows/macOS 签名与 notarization 凭据，并让现有 fail-closed 校验得到真实签名产物。本机没有可用代码签名证书，所以本轮结论是“功能与工程状态接近可生产发布、已形成 RC”，不是“可立即公开分发的已签名正式版”。
