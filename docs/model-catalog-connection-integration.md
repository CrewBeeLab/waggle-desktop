# Model Catalog and Connection Frontend Integration

This document is the Waggle Desktop implementation handoff for the Model Catalog and Model Connection capability delivered by Waggle and `@crewbeelab/waggle-sdk` `0.8.14`.

The backend contract, validation rules, security boundary, and complete acceptance criteria are owned by [Waggle's Model Catalog and Connection Requirements](https://github.com/CrewBeeLab/Waggle/blob/main/docs/development/model-catalog-connections-requirements.md). This document translates that contract into Desktop source ownership and frontend tasks.

## 1. Delivered baseline

| Capability | Current status |
| --- | --- |
| Load server Catalog | Implemented through `client.models.catalog()`. |
| Load server Connections | Implemented through `client.models.connections()`. |
| Merge server and device models | Implemented in `ui-store`. |
| Display Catalog models | Implemented as disabled discovery rows. |
| Select active server Connection | Implemented. |
| Send Connection-backed Run | Implemented with `connectionId` and `modelId`. |
| Device env/local-key provider | Existing implementation remains supported. |
| Create/edit/enable/disable server Connection UI | Next frontend iteration; SDK APIs are delivered. |
| Persist raw key on server | Not supported. Do not add UI for it. |

## 2. One selector, four sources

The selector combines four source types:

```text
Control Plane default
Device providers
Server Connections
Server Catalog discovery rows
```

They have different execution semantics:

| Source | Stable row ID | Selectable | Run mapping |
| --- | --- | --- | --- |
| Control Plane default | `control-plane-default` | Yes | Omit model override. |
| Device provider | provider ID | When local credential state is usable | Send provider/adapter/endpoint plus env ref or ephemeral key. |
| Server Connection | `connection:<connectionId>` | Only when active | Send `connectionId`, model ID, and settings. |
| Catalog provider | `catalog:<providerId>` | No | Open Connect flow. |

Do not merge two server Connections that share one provider. They may represent different accounts, gateways, regions, scopes, or budgets.

## 3. Current source map

| Concern | Desktop source |
| --- | --- |
| View-model types and labels | `src/features/models/model-provider-catalog.ts` |
| Device/server merge | `src/app/state/ui-store.ts` |
| Initial SDK load | `src/shared/waggle/WaggleRuntimeProvider.tsx` |
| Selector and local provider dialog | `src/features/models/components/ModelProviderControls.tsx` |
| Composer selection resolution | `src/features/runs/composer-run-request.ts` |
| Final HTTP Run mapping and key retrieval | `src/shared/waggle/runtime-store.ts` |
| Electron model config/auth ownership | `src/electron/main/waggle-model-config-store.ts` |
| Preload boundary | `src/electron/shared/desktop-api.ts`, `src/electron/preload/index.ts` |
| Existing regression smoke | `scripts/tests/smoke/run-composer.test.ts` |

## 4. Current load path

`WaggleRuntimeProvider` currently performs this once during initialization:

1. Initialize the runtime client and Control Plane connection.
2. Load device Waggle model configuration.
3. If the server is live and connected, request Catalog and Connections in parallel.
4. Merge the returned data into `modelProviders`.
5. If either model request fails, retain default/device providers and log a debug message.

This preserves compatibility with older servers, but it does not yet expose loading, stale, or retry state and does not reload automatically after reconnect. Those are the first tasks in the next iteration.

## 5. Target frontend state

Keep resource state separate from the merged selector rows:

```ts
interface ServerModelState {
  status: 'idle' | 'loading' | 'ready' | 'stale' | 'unsupported' | 'error';
  catalog?: ModelCatalog;
  connections: ModelConnection[];
  error?: { code?: string; message: string };
  loadedFromServerUrl?: string;
}
```

Derived selector rows should be recomputed from server resource state plus device provider state. Do not persist server Catalog or Connection payloads in renderer localStorage. Server state can be refetched; device configuration remains owned by the Electron bridge.

Required transitions:

```text
connect -> loading -> ready
connect -> loading -> unsupported (404 model routes)
connect -> loading -> error
ready -> stale -> loading (reconnect or explicit refresh)
ready -> loading -> ready (Connection mutation)
ready -> stale selection (selected Connection disabled/removed)
```

## 6. Selection and submission

Resolve the selected row before enabling Send:

- row exists;
- model exists on the row;
- model is not disabled;
- provider status is neither missing/invalid/disabled;
- server Connection has a `connectionId`;
- device key/ref can be resolved through the preload bridge when required.

Payload rules:

```ts
// Control Plane default
{}

// Server Connection
{
  modelRequest: {
    connectionId: provider.connectionId,
    modelId: model.modelId,
    settings
  }
}

// Device provider with environment reference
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

For a device local key, `runtime-store` obtains the key just in time and sends `inline_api_key` with `persist:false`. Never attach provider, adapter, endpoint, or credential fields to a server Connection request.

If the selected row becomes stale, preserve task text, block Send, and open a recovery path to choose or connect a model. Do not silently fall back to the server default.

## 7. Server Connection management UI

The next UI can use:

```ts
client.models.saveConnection(request)
client.models.connection(connectionId)
client.models.setConnectionStatus(connectionId, 'active' | 'disabled')
```

`saveConnection` creates or replaces. To edit, include the existing `id`. There is no delete API.

Recommended dialog modes:

1. `Device only`: retain the existing local env/key behavior.
2. `This Waggle server`: create a server Connection using `env_ref`, external `secret_ref`, or supported `none`.

Do not show a server raw-key field. The delivered server API intentionally rejects persistent inline keys. An encrypted-key ingestion/rotation API must exist before such a field is designed.

Catalog form behavior:

- choose provider/models from Catalog;
- send current `catalog.version`;
- allow an approved gateway URL override;
- treat returned server metadata as canonical.

Custom form behavior:

- collect provider ID/name, adapter kind, endpoint, model IDs/default, scope, and credential reference;
- require base URL for OpenAI-compatible and Ollama;
- permit plain HTTP only for local endpoints;
- reject credentials embedded in URL or query parameters.

On success, refresh Connections and select the returned `connection:<id>` row. On enable/disable, refresh and revalidate the current selection.

## 8. Error and compatibility behavior

| Response | Frontend response |
| --- | --- |
| Model route `404` during initial discovery | Mark server models unsupported; retain default/device providers. |
| `400 invalid_model_connection_request` | Keep form values and show field validation. |
| `400 model_catalog_provider_not_found` | Refresh Catalog and require reselection. |
| `400 model_connection_requires_models` | Require one or more models. |
| `400 model_connection_default_model_not_found` | Reset default to a selected model. |
| `400 model_connection_requires_base_url` | Focus endpoint input. |
| `400 unsafe_model_base_url` | Explain HTTPS or local HTTP requirement. |
| `400 model_connection_requires_credential_ref` | Require env/secret reference. |
| `404 model_connection_not_found` | Refresh and clear stale selection. |
| `409 run_model_policy_denied` | Use `details.reason` to recover scope/status/model selection; do not retry unchanged. |
| Network/unknown `5xx` | Retain state as stale and offer retry. |

## 9. Security boundary

- Raw provider keys remain in Electron main or run-scoped request memory only.
- Renderer state, localStorage, logs, telemetry, URLs, screenshots, and diagnostics must not contain keys.
- Treat `secretRef` as an opaque server reference, not a value to display.
- Redact request bodies containing `inline_api_key` from diagnostics.
- Backend scope enforcement is authoritative; UI filtering is only presentation.
- The current server Connection list is not authorization-filtered for untrusted multi-tenant use.

## 10. Required tests

Add coverage in this order:

1. Pure merge tests for stable IDs, duplicate provider Connections, disabled Catalog rows, and selection invalidation.
2. Request-builder tests for default, server Connection, env ref, local key, and forbidden mixed authority.
3. Component tests for loading, empty, unsupported, stale, retry, search, and Connect actions.
4. Management tests for create/update/enable/disable and known error mapping.
5. Electron tests proving keys do not enter renderer persistence or diagnostics.
6. Live packaged smoke against rebuilt Docker Waggle: load Catalog, register env-ref Connection, select it, run a task, and inspect evidence.

The frontend iteration is complete only when the existing Control Plane default and device-provider flows still pass alongside server Connection management.
