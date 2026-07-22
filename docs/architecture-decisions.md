# Waggle Desktop Architecture Decisions

This document fixes the product boundaries that let Waggle adopt familiar Codex/OpenCode interaction patterns without collapsing into a generic chat client. Implementation documents may refine APIs, but must not silently move authority across these boundaries.

## ADR-001: Control Plane owns durable task truth and orchestration

**Status:** Accepted

The Control Plane is authoritative for Projects, Sessions, Runs, approvals, policy, model/tool execution, event ordering, recovery cursors, artifacts, and audit evidence. Desktop projects this state through the public SDK/API and may retain only bounded UI preferences, encrypted drafts, opaque cursors, and non-sensitive recovery hints.

Desktop may schedule readers, prioritize visible work, and aggregate attention locally. It must not create a second scheduler, infer a terminal result, replay a model/tool action, or cancel a Run merely because a window, renderer, stream, or route disappears. Cross-device and post-restart behavior therefore converges on the same server-owned Session rather than a Desktop-owned conversation copy.

This is Waggle's primary differentiation from a conventional IDE chat panel: the UI is disposable, while governed work remains resumable, inspectable, and auditable.

## ADR-002: A Desktop sidecar manages deployment lifecycle, not business semantics

**Status:** Proposed for the local-first deployment phase

Electron Main may install, launch, health-check, version-check, upgrade, stop, and locate diagnostics for a local Control Plane sidecar. Renderer continues to use exactly the same public SDK/API and capability negotiation used with a remote Control Plane.

The sidecar must not expose private renderer IPC shortcuts for Projects, Runs, tools, models, approvals, or artifacts. Port conflicts, incompatible versions, startup failures, crashes, and upgrade failures are explicit connection states with actionable diagnostics. Closing Desktop must not imply cancelling server-owned work; shutdown behavior is determined by an explicit lifecycle policy and whether the sidecar is shared.

Before implementation, the server package must publish a versioned launch/readiness/shutdown contract and a supported ownership model. Until then Desktop truthfully connects to an externally managed Control Plane.

## ADR-003: Artifacts and evidence are governed Run outputs

**Status:** Accepted and integrated through the public Governed Run Evidence contract

An artifact is a server-owned output with stable identity, provenance, Project/Session/Run linkage, media metadata, retention and authorization. Evidence records why an action or result is trustworthy. Neither is reduced to message HTML, a local filesystem guess, or an ungoverned attachment.

Desktop keeps Conversation focused on intent and conclusions. The right-side governed workspace exposes files, changes, artifacts, approvals, and evidence on demand. Every open/download/reveal action revalidates authority through the Control Plane, fails closed after archive or revocation, and presents safe metadata before fetching potentially large content. Raw model payloads, tool arguments, secrets, and file contents do not enter telemetry or ordinary diagnostic exports.

This preserves the familiar editor layout while making Waggle's advantage visible: users can trace an answer to controlled execution and durable evidence without turning the conversation into an event log.

## Consequences for product decisions

- Copy interaction conventions from Codex/OpenCode when they reduce learning cost: conversation-first center, governed project context on the right, progressive disclosure, command palette, keyboard flow, and quiet status surfaces.
- Keep Waggle-specific authority visible only when it changes a decision: approval required, policy denied, connection degraded, recovery in progress, artifact provenance, or evidence available.
- Reject UI-only simulations of orchestration, sidecar readiness, artifact authority, or successful recovery.
- Prefer privacy-safe aggregate quality measures such as recovery success/failure class, reconnect duration bucket, attention-to-action duration bucket, and artifact-open outcome. Never collect prompt text, titles, public IDs, paths, model credentials, tool arguments, evidence bodies, or file contents.
