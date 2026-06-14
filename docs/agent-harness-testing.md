# Agent Harness Frontend Testing

This project validates Waggle Desktop frontend behavior through three layers.

## 1. Static and invariant checks

Run:

```bash
npm run typecheck
npm test
```

These checks verify TypeScript correctness and the desktop smoke-test invariants.

## 2. Electron Agent Harness smoke test

Run:

```bash
npm run test:desktop:harness
```

The harness starts a local mock Waggle Control Plane, builds the Electron app with that endpoint, opens a real Electron renderer via Chrome DevTools Protocol, and drives the OpenCode-style user flow:

1. connect to Control Plane;
2. open a Project Workbench;
3. verify Sessions / Files / Changes navigation;
4. choose the default AgentPackage and model selection;
5. enter a task in the composer;
6. create a Session and AgentRun;
7. stream run activity;
8. show a tool confirmation request;
9. review the diff/change surface;
10. approve the request;
11. inspect Developer Mode scope data;
12. open Diagnostics and Settings.

This test does not require a live Waggle backend or external model provider. It proves the frontend wiring, routing, state transitions, and Electron shell are usable for the normal Agent Harness path.

## 3. Live Control Plane acceptance

Use this when validating an actual Agent Harness environment:

1. start a real Waggle Control Plane;
2. run `npm run dev` or install the development desktop build;
3. connect the Desktop client to the server URL;
4. open or create a real Project;
5. select the intended AgentPackage and model provider;
6. submit a task that reads files and proposes a minimal patch;
7. verify run events stream in the console;
8. approve or deny the confirmation;
9. verify Changes, Inspector, Evidence, Diagnostics, and follow-up task behavior.

Live acceptance is required for backend/model/provider integration issues. The automated desktop harness is the local regression guard for frontend usability.
