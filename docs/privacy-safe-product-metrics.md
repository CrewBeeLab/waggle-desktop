# Privacy-safe Product Metrics Proposal

**Status:** schema proposal; Desktop does not currently transmit product telemetry.

These aggregates measure whether Waggle's governed, resumable Agent experience works. They are not a shadow event log and must never become another source of Run truth. A future transport requires explicit product consent, a documented retention policy, and a Control Plane ingestion contract before implementation.

## Common envelope

Only the following fields are allowed on every event:

| Field | Allowed value |
| --- | --- |
| `schema` | Stable event schema version |
| `event` | One event name from this document |
| `clientVersion` | Desktop semantic version |
| `platform` | `windows`, `macos`, `linux`, `web` |
| `deployment` | `local`, `remote`, `unknown` |
| `occurredDay` | UTC calendar day; no precise timestamp |
| `sampleRate` | Fixed numeric sampling rate for aggregate correction |

No installation, user, Project, Session, Run, provider, model, file, artifact, confirmation, or tool identifier is allowed. Events cannot be joined into a user journey.

## Events

### `desktop.recovery_result.v1`

Measures whether a disposable client converges on server-owned work after interruption.

- `source`: `run_stream`, `active_task`, `attention`
- `outcome`: `recovered`, `expired_cursor_rebuilt`, `not_authorized`, `still_unavailable`, `incompatible`
- `durationBucket`: `lt_1s`, `1_5s`, `5_30s`, `30_120s`, `gte_120s`
- `attemptBucket`: `1`, `2_3`, `4_8`, `gte_9`
- `terminalObserved`: boolean

### `desktop.governed_action_result.v1`

Measures whether a user can complete a safety-relevant action without exposing its subject.

- `action`: `approve`, `deny`, `stop`, `open_task`, `open_artifact`, `open_evidence`
- `outcome`: `completed`, `cancelled_by_user`, `policy_denied`, `not_authorized`, `stale`, `transport_failed`
- `surface`: `conversation`, `task_activity`, `governed_workspace`, `system_notification`
- `durationBucket`: `lt_1s`, `1_5s`, `5_30s`, `30_120s`, `gte_120s`

### `desktop.task_outcome.v1`

Measures reliable completion without recording what the task was or which model/tool ran it.

- `outcome`: `succeeded`, `failed`, `cancelled`, `expired`
- `failureCategory`: stable public category or `none`/`other`; never a message or reason string
- `durationBucket`: `lt_30s`, `30_120s`, `2_5m`, `5_15m`, `gte_15m`
- `toolCallBucket`: `0`, `1_10`, `11_50`, `51_100`, `gte_101`
- `confirmationBucket`: `0`, `1_3`, `4_10`, `gte_11`
- `reconnected`: boolean

### `desktop.attention_action.v1`

Measures whether a generic background notification becomes a useful, authorized action.

- `kind`: `approval`, `completed`, `failed`, `cancelled`, `expired`
- `action`: `opened`, `dismissed`, `expired_cursor_rebuilt`, `target_unavailable`
- `ageBucket`: `lt_1m`, `1_10m`, `10_60m`, `1_24h`, `gte_24h`

## Collection and release gates

- Aggregate locally by UTC day and schema tuple before any transmission; do not persist individual events.
- Apply minimum cohort thresholds server-side before dashboards or exports. Small cells are suppressed, not labeled with a resource or user.
- Cap counters and use coarse buckets so high-frequency tool or reconnect activity cannot fingerprint a task.
- Retention applies to aggregate rows only and must be documented before enabling collection.
- Diagnostics export remains separate and user initiated. It must not include telemetry state or a stable analytics identifier.
- Automated tests must prove forbidden keys and arbitrary strings are rejected before a future transport can ship.

## Explicitly forbidden

Prompt/response text, titles, public or private IDs, URLs, paths, filenames, diffs, artifact/evidence content, model/provider/Connection identity, credentials, tool names/arguments/results, raw failure reasons, event payloads, trace data, precise timestamps, IP-derived location, and stable device or account identifiers.
