import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readPackageJson, readProjectFile } from '../helpers/project.ts';

type AutomationLayer = 'smoke' | 'harness' | 'live' | 'manual' | 'gap';

interface FrontendFeatureTestGroup {
  feature: string;
  caseIds: string[];
  layer: AutomationLayer;
  command: string;
  codeRefs: string[];
  notes: string;
}

const unique = <T>(items: T[]) => Array.from(new Set(items));

export const frontendFeatureTestGroups: FrontendFeatureTestGroup[] = [
  {
    feature: 'Startup, Control Plane connection, and routing',
    caseIds: ['FE-CON-01', 'FE-CON-02', 'FE-CON-03', 'FE-CON-04', 'FE-CON-05'],
    layer: 'smoke',
    command: 'npm test',
    codeRefs: [
      'scripts/tests/smoke/navigation-and-gateway.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers start window, connection state, default URL, last selection restore, and route guards. Harness adds a real Electron happy path.',
  },
  {
    feature: 'Project lifecycle',
    caseIds: ['FE-PRJ-01', 'FE-PRJ-02', 'FE-PRJ-03'],
    layer: 'harness',
    command: 'npm run test:desktop:harness',
    codeRefs: [
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/tests/smoke/navigation-and-gateway.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Checks typeless Project creation contracts and exercises project open/archive surfaces; process_local folder picker remains Electron/manual for arbitrary local folders.',
  },
  {
    feature: 'Session lifecycle',
    caseIds: ['FE-SES-01', 'FE-SES-02', 'FE-SES-03', 'FE-SES-04'],
    layer: 'smoke',
    command: 'npm test',
    codeRefs: [
      'scripts/tests/smoke/workbench-shell.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers Session-first create/open/rename/archive paths and no run-centric URL routing.',
  },
  {
    feature: 'Composer, AgentPackage selection, model selection, and run creation',
    caseIds: ['FE-RUN-01', 'FE-RUN-02', 'FE-RUN-03', 'FE-RUN-04', 'FE-RUN-05', 'FE-RUN-06', 'FE-RUN-07', 'FE-RUN-08', 'FE-RUN-09'],
    layer: 'smoke',
    command: 'npm test',
    codeRefs: [
      'scripts/tests/smoke/run-composer.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/tests/smoke/inspector-and-model-surfaces.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers session-scoped run creation, Enter handling source checks, cancellation surfaces, package/model selectors, and run-scoped model credential safety.',
  },
  {
    feature: 'Streaming chat, low-noise activity, and error transparency',
    caseIds: ['FE-CHAT-01', 'FE-CHAT-02', 'FE-CHAT-03', 'FE-CHAT-04', 'FE-CHAT-05', 'FE-CHAT-06', 'FE-CHAT-07', 'FE-CHAT-08', 'FE-CHAT-09'],
    layer: 'smoke',
    command: 'npm test',
    codeRefs: [
      'scripts/tests/smoke/run-composer.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers message.delta aggregation, visible thinking content, activity grouping, tool failure details, and explicit error notices. Polling fallback remains a live/manual scenario until a mock fallback path exists.',
  },
  {
    feature: 'Approvals, Direct Mode confirmation, and pending actions',
    caseIds: ['FE-APP-01', 'FE-APP-02', 'FE-APP-03', 'FE-APP-04', 'FE-APP-05', 'FE-APP-06', 'FE-APP-07'],
    layer: 'harness',
    command: 'npm run test:desktop:harness',
    codeRefs: [
      'scripts/tests/smoke/run-composer.test.ts',
      'scripts/tests/smoke/inspector-and-model-surfaces.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers inline approval cards, Review diff, approve once, Actions Required drawer surfaces, and fixture guards. Duplicate approval remains a live/manual authority check.',
  },
  {
    feature: 'Project Files, Changes, and Diff review',
    caseIds: ['FE-FILE-01', 'FE-FILE-02', 'FE-FILE-03', 'FE-FILE-04', 'FE-FILE-05', 'FE-CHG-01', 'FE-CHG-02', 'FE-CHG-03', 'FE-CHG-04'],
    layer: 'harness',
    command: 'npm run test:desktop:harness',
    codeRefs: [
      'scripts/tests/smoke/workbench-shell.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/tests/smoke/inspector-and-model-surfaces.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers projected files/changes from artifacts, evidence, confirmations, and clear unavailable placeholders. Real file content/diff requires backend SDK support.',
  },
  {
    feature: 'Inspector, Developer Mode, governance records, and evidence export',
    caseIds: ['FE-DEV-01', 'FE-DEV-02', 'FE-DEV-03', 'FE-DEV-04', 'FE-DEV-05', 'FE-DEV-06', 'FE-DEV-07'],
    layer: 'harness',
    command: 'npm run test:desktop:harness',
    codeRefs: [
      'scripts/tests/smoke/inspector-and-model-surfaces.test.ts',
      'scripts/tests/smoke/workbench-shell.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers base vs Developer tabs, boundary/provider/trace/evidence/raw availability, and audit bundle export seams.',
  },
  {
    feature: 'Diagnostics, settings, model config, and Product Mode reference',
    caseIds: ['FE-SET-01', 'FE-SET-02', 'FE-SET-03', 'FE-SET-04', 'FE-SET-05', 'FE-SET-06', 'FE-SET-07', 'FE-SET-08'],
    layer: 'harness',
    command: 'npm run test:desktop:harness',
    codeRefs: [
      'scripts/tests/smoke/inspector-and-model-surfaces.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers diagnostics drawer, model provider UI, config/auth safety, settings content, sidecar P1 boundary, and product reference guidance.',
  },
  {
    feature: 'Renderer, Electron bridge, and credential security boundaries',
    caseIds: ['FE-SEC-01', 'FE-SEC-02', 'FE-SEC-03', 'FE-SEC-04', 'FE-SEC-05'],
    layer: 'smoke',
    command: 'npm test',
    codeRefs: [
      'scripts/tests/smoke/renderer-boundaries.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers renderer import restrictions, secure token/model credential storage, SDK boundary, and unknown event tolerance by view-model tests.',
  },
  {
    feature: 'Visual noise, accessibility, and performance risk checks',
    caseIds: ['FE-VIS-01', 'FE-VIS-02', 'FE-A11Y-01', 'FE-A11Y-02', 'FE-PERF-01', 'FE-PERF-02', 'FE-PERF-03'],
    layer: 'manual',
    command: 'npm run test:frontend:matrix',
    codeRefs: [
      'scripts/tests/smoke/frontend-feature-matrix.test.ts',
      'docs/frontend-feature-test-matrix.md',
    ],
    notes: 'Documents manual and load-test obligations that are not fully automated yet; matrix test guarantees they remain visible and mapped.',
  },
];

const allCaseIds = () => frontendFeatureTestGroups.flatMap((group) => group.caseIds);

export const verifyFrontendFeatureMatrix = async () => {
  const [matrixDoc, testCasesDoc, packageJson] = await Promise.all([
    readProjectFile('docs/frontend-feature-test-matrix.md'),
    readProjectFile('docs/test-cases.md'),
    readPackageJson(),
  ]);
  const harnessSource = await readProjectFile('scripts/desktop-harness-smoke.mjs');

  const ids = allCaseIds();
  assert.equal(ids.length, unique(ids).length, 'Frontend feature test case IDs must be unique.');
  assert.ok(ids.length >= 70, 'Frontend feature matrix should cover the current frontend feature surface.');

  for (const id of ids) {
    assert.match(matrixDoc, new RegExp(`\\| ${id.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')} \\|`), `docs/frontend-feature-test-matrix.md must document ${id}.`);
  }

  assert.match(testCasesDoc, /frontend-feature-test-matrix\.md/);
  assert.equal(packageJson.scripts?.['test:frontend:matrix'], 'tsx scripts/tests/frontend-feature-matrix.ts');
  assert.equal(packageJson.scripts?.['test:frontend:user-flows'], 'node scripts/desktop-harness-smoke.mjs');
  assert.match(matrixDoc, /test:frontend:user-flows/);
  assert.match(matrixDoc, /AI\/manual user-operation runbook/);
  assert.match(matrixDoc, /Expected user-visible result/);
  assert.match(matrixDoc, /FE-CHAT-09/);
  assert.match(matrixDoc, /FE-PERF-03/);
  assert.match(harnessSource, /runUserFlowStep/);
  assert.match(harnessSource, /\[harness:user-flow\]/);
  assert.match(harnessSource, /clickText/);
  assert.match(harnessSource, /setTextarea/);

  for (const codeRef of unique(frontendFeatureTestGroups.flatMap((group) => group.codeRefs))) {
    const source = await readProjectFile(codeRef);
    assert.ok(source.length > 0, `Referenced frontend test code must exist: ${codeRef}`);
  }
};

const isDirectRun = process.argv[1] ? resolve(process.argv[1]) === fileURLToPath(import.meta.url) : false;

if (isDirectRun) {
  await verifyFrontendFeatureMatrix();
  console.log('frontend feature matrix test passed');
}
