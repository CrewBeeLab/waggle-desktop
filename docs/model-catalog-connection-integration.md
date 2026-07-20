# Model Catalog 与 Model Connection 前端接入方案

本文是 Waggle Desktop 对接 Model Catalog 与 Model Connection 的实现指南，对应 Waggle 和 `@crewbeelab/waggle-sdk` `0.8.14` 已交付的能力。

后端契约、校验规则、安全边界和完整验收标准由 [Waggle Model Catalog 与 Model Connection 需求](https://github.com/CrewBeeLab/Waggle/blob/main/docs/development/model-catalog-connections-requirements.md) 统一管理。本文将该契约映射到 Desktop 源码归属和前端任务。

## 1. 当前交付基线

| 能力 | 当前状态 |
| --- | --- |
| 加载服务端 Catalog | 已通过 `client.models.catalog()` 实现。 |
| 加载服务端 Connection | 已通过 `client.models.connections()` 实现。 |
| 合并服务端与设备模型 | 已在 `ui-store` 实现。 |
| 展示 Catalog 模型 | 已作为 Disabled Discovery Row 实现。 |
| 选择 Active Server Connection | 已实现。 |
| 创建 Connection-Backed Run | 已通过 `connectionId` 和 `modelId` 实现。 |
| Device Env/Local-Key Provider | 现有实现继续支持。 |
| Server Connection 创建、编辑、启停 UI | 下一轮前端迭代；SDK API 已交付。 |
| 在服务端持久化原始 Key | 不支持，不得增加对应 UI。 |

## 2. 一个 Selector，四类来源

模型选择器合并四类来源：

```text
Control Plane Default
Device Provider
Server Connection
Server Catalog Discovery Row
```

它们具有不同的执行语义：

| 来源 | 稳定 Row ID | 是否可选 | Run 映射 |
| --- | --- | --- | --- |
| Control Plane Default | `control-plane-default` | 是 | 省略 Model Override。 |
| Device Provider | Provider ID | 本机 Credential State 可用时 | 发送 Provider/Adapter/Endpoint 以及 Env Ref 或 Ephemeral Key。 |
| Server Connection | `connection:<connectionId>` | 仅 Active 时 | 发送 `connectionId`、Model ID 和 Settings。 |
| Catalog Provider | `catalog:<providerId>` | 否 | 打开 Connect Flow。 |

不得合并具有相同 Provider 的多个 Server Connection。它们可能属于不同账号、Gateway、Region、Scope 或 Budget。

## 3. 当前源码映射

| 关注点 | Desktop Source |
| --- | --- |
| View Model Type 与 Label | `src/features/models/model-provider-catalog.ts` |
| Device/Server Merge | `src/app/state/ui-store.ts` |
| 初始 SDK Load | `src/shared/waggle/WaggleRuntimeProvider.tsx` |
| Selector 与 Local Provider Dialog | `src/features/models/components/ModelProviderControls.tsx` |
| Composer Selection Resolution | `src/features/runs/composer-run-request.ts` |
| 最终 HTTP Run Mapping 与 Key Retrieval | `src/shared/waggle/runtime-store.ts` |
| Electron Model Config/Auth Ownership | `src/electron/main/waggle-model-config-store.ts` |
| Preload Boundary | `src/electron/shared/desktop-api.ts`、`src/electron/preload/index.ts` |
| 现有 Regression Smoke | `scripts/tests/smoke/run-composer.test.ts` |

## 4. 当前加载路径

`WaggleRuntimeProvider` 当前在初始化时执行一次：

1. 初始化 Runtime Client 和 Control Plane Connection。
2. 加载 Device Waggle Model Configuration。
3. 如果 Server 为 Live 且 Connected，并行请求 Catalog 和 Connections。
4. 将结果合并到 `modelProviders`。
5. 任一模型请求失败时，保留 Default/Device Provider，并写入 Debug Message。

该行为能兼容旧服务端，但尚未暴露 Loading、Stale 或 Retry State，也不会在重连后自动刷新。这些是下一轮前端的首批任务。

## 5. 目标前端状态

Resource State 应与合并后的 Selector Row 分离：

```ts
interface ServerModelState {
  status: 'idle' | 'loading' | 'ready' | 'stale' | 'unsupported' | 'error';
  catalog?: ModelCatalog;
  connections: ModelConnection[];
  error?: { code?: string; message: string };
  loadedFromServerUrl?: string;
}
```

Selector Row 应从 Server Resource State 和 Device Provider State 派生。不得把 Server Catalog 或 Connection Payload 持久化到 Renderer localStorage。Server State 可以重新获取，Device Configuration 继续由 Electron Bridge 管理。

必需状态转换：

```text
connect -> loading -> ready
connect -> loading -> unsupported（Model API 返回 404）
connect -> loading -> error
ready -> stale -> loading（重连或手动刷新）
ready -> loading -> ready（Connection Mutation）
ready -> stale selection（已选 Connection 被停用或删除）
```

## 6. 选择与提交

启用 Send 前必须解析并校验 Selected Row：

- Row 存在；
- Model 存在于 Row；
- Model 未 Disabled；
- Provider Status 不是 Missing/Invalid/Disabled；
- Server Connection 包含 `connectionId`；
- 需要时可以通过 Preload Bridge 解析 Device Key/Ref。

Payload 规则：

```ts
// Control Plane Default
{}

// Server Connection
{
  modelRequest: {
    connectionId: provider.connectionId,
    modelId: model.modelId,
    settings
  }
}

// 使用环境变量引用的 Device Provider
{
  modelRequest: {
    providerId: provider.providerId,
    providerKind: provider.runtimeKind,
    modelId: model.modelId,
    baseUrl: provider.baseURL,
    credential: { type: 'env_ref', envKey: provider.credentialEnvKey },
    settings
  }
}
```

Device Local Key 由 `runtime-store` 在发送前即时获取，并使用 `inline_api_key` 和 `persist:false` 发送。Server Connection Request 不得附加 Provider、Adapter、Endpoint 或 Credential 字段。

Selected Row 失效时，应保留 Task Text、阻止 Send，并打开重新选择或 Connect Model 的恢复路径。不得静默回退到 Server Default。

## 7. Server Connection 管理 UI

下一轮 UI 可以使用：

```ts
client.models.saveConnection(request)
client.models.connection(connectionId)
client.models.setConnectionStatus(connectionId, 'active' | 'disabled')
```

`saveConnection` 是 Upsert。编辑时传入已有 `id`。本轮没有 Delete API。

推荐的 Dialog Mode：

1. `Device only`：保留现有 Local Env/Key 行为。
2. `This Waggle server`：使用 `env_ref`、External `secret_ref` 或支持的 `none` 创建 Server Connection。

不得显示 Server Raw-Key Field。当前服务端 API 会拒绝 Persistent Inline Key。必须先完成 Encrypted-Key Ingestion/Rotation API，再设计该字段。

Catalog Form：

- 从 Catalog 选择 Provider/Model；
- 发送当前 `catalog.version`；
- 允许覆盖为已批准的 Gateway URL；
- 以服务端返回的元数据为准。

Custom Form：

- 收集 Provider ID/Name、Adapter Kind、Endpoint、Model ID/Default、Scope 和 Credential Reference；
- OpenAI-Compatible 与 Ollama 必须提供 Base URL；
- 明文 HTTP 只允许本机 Endpoint；
- 拒绝 URL 或 Query Parameter 中的凭据。

成功后刷新 Connections，并选择返回的 `connection:<id>` Row。Enable/Disable 后同样刷新并重新校验当前选择。

## 8. 错误与兼容行为

| Response | 前端行为 |
| --- | --- |
| 初始发现时 Model Route 返回 `404` | 标记 Server Model API Unsupported，保留 Default/Device Provider。 |
| `400 invalid_model_connection_request` | 保留 Form 值并显示字段校验。 |
| `400 model_catalog_provider_not_found` | 刷新 Catalog 并要求重新选择。 |
| `400 model_connection_requires_models` | 要求一个或多个 Model。 |
| `400 model_connection_default_model_not_found` | 将 Default 重置为已选 Model。 |
| `400 model_connection_requires_base_url` | Focus Endpoint Input。 |
| `400 unsafe_model_base_url` | 说明 HTTPS 或本机 HTTP 要求。 |
| `400 model_connection_requires_credential_ref` | 要求 Env/Secret Ref。 |
| `404 model_connection_not_found` | 刷新并清理 Stale Selection。 |
| `409 run_model_policy_denied` | 根据 `details.reason` 恢复 Scope/Status/Model Selection，不得原样重试。 |
| Network/Unknown `5xx` | 保留 Stale State 并提供 Retry。 |

## 9. 安全边界

- 原始 Provider Key 只能存在于 Electron Main 或 Run-Scoped Request Memory。
- Renderer State、localStorage、Log、Telemetry、URL、Screenshot 和 Diagnostics 不得包含 Key。
- `secretRef` 是不透明 Server Reference，不能作为值展示。
- Diagnostics 必须对包含 `inline_api_key` 的 Request Body 脱敏。
- Backend Scope Enforcement 是权威校验，UI Filter 只负责展示。
- 当前 Server Connection List 不适用于未完成授权隔离的不可信多租户场景。

## 10. 必需测试

按以下顺序补充覆盖：

1. Pure Merge Test：Stable ID、Duplicate Provider Connection、Disabled Catalog Row 和 Selection Invalidation。
2. Request Builder Test：Default、Server Connection、Env Ref、Local Key 和禁止 Mixed Authority。
3. Component Test：Loading、Empty、Unsupported、Stale、Retry、Search 和 Connect Action。
4. Management Test：Create/Update/Enable/Disable 和已知 Error Mapping。
5. Electron Test：证明 Key 不进入 Renderer Persistence 或 Diagnostics。
6. Live Packaged Smoke：对当前源码重建的 Docker Waggle 加载 Catalog、注册 Env Ref Connection、选择后执行 Run 并检查 Evidence。

只有在现有 Control Plane Default 和 Device Provider Flow 与 Server Connection Management 同时通过时，本轮前端迭代才算完成。
