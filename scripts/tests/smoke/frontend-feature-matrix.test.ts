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

const parseHexColor = (value: string) => {
  const match = value.trim().match(/^#([0-9a-f]{6})$/i);
  assert.ok(match, `Expected a six-digit hex color, received ${value}.`);
  const hex = match[1];
  return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
};

const relativeLuminance = (color: number[]) => {
  const [red, green, blue] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return (0.2126 * red) + (0.7152 * green) + (0.0722 * blue);
};

const contrastRatio = (foreground: string, background: string) => {
  const foregroundLuminance = relativeLuminance(parseHexColor(foreground));
  const backgroundLuminance = relativeLuminance(parseHexColor(background));
  return (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) / (Math.min(foregroundLuminance, backgroundLuminance) + 0.05);
};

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
    notes: 'Covers the task-oriented Start window, connection state, default URL, last selection restore, and route guards. Harness verifies connected-mode density, Project search, and safe archive focus in real Electron.',
  },
  {
    feature: 'Project lifecycle',
    caseIds: ['FE-PRJ-01', 'FE-PRJ-02', 'FE-PRJ-03', 'FE-PRJ-06'],
    layer: 'harness',
    command: 'npm run test:desktop:harness',
    codeRefs: [
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/tests/smoke/navigation-and-gateway.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Checks typeless Project creation contracts, path normalization/reuse, Project search/open/archive confirmation, structured local-filesystem boundary guidance, and ordinary/developer Project Settings disclosure.',
  },
  {
    feature: 'Project picker workspace-summary projection',
    caseIds: ['FE-PRJ-04', 'FE-PRJ-05'],
    layer: 'live',
    command: 'npm run test:desktop:project-picker',
    codeRefs: [
      'tests/ui/waggle-desktop.cases.json',
      '.codex/skills/frontend-ui-interaction-testing/scripts/run-ui-cases.mjs',
      'src/shared/waggle/project-location.ts',
    ],
    notes: 'Uses CDP Network capture against the production Desktop to prove one Project-list request, zero filesystem-detail fanout, and safe local/managed/Product workspace labels from SDK 0.8.12 workspaceSummary.',
  },
  {
    feature: 'Session lifecycle',
    caseIds: ['FE-SES-01', 'FE-SES-02', 'FE-SES-03', 'FE-SES-04', 'FE-SES-05', 'FE-SES-06', 'FE-SES-07', 'FE-SES-08', 'FE-SES-09', 'FE-SES-10', 'FE-SES-11', 'FE-SES-12', 'FE-SES-13', 'FE-SES-14', 'FE-SES-15'],
    layer: 'smoke',
    command: 'npm test',
    codeRefs: [
      'scripts/tests/smoke/workbench-shell.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers Session-first create/open/rename/archive paths, first-message title fallback, deep-link/reload selection recovery, Project-scoped latest-request-wins Session loading, and independent background Run watchers without run-centric URL routing.',
  },
  {
    feature: 'Composer, AgentPackage selection, model selection, and run creation',
    caseIds: ['FE-RUN-01', 'FE-RUN-02', 'FE-RUN-03', 'FE-RUN-04', 'FE-RUN-05', 'FE-RUN-06', 'FE-RUN-07', 'FE-RUN-08', 'FE-RUN-09', 'FE-RUN-10', 'FE-RUN-11', 'FE-RUN-12', 'FE-RUN-13', 'FE-RUN-14'],
    layer: 'smoke',
    command: 'npm test',
    codeRefs: [
      'scripts/tests/smoke/run-composer.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/tests/smoke/inspector-and-model-surfaces.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Covers session-scoped run creation, Enter handling, keyboard-accessible slash commands and governed file mentions, cancellation surfaces, package/model selectors, run-scoped model credential safety, SDK 0.8.15 category/retryability-driven model failure recovery, and fail-closed AgentPackage-version recovery into a new governed Session.',
  },
  {
    feature: 'Streaming chat, low-noise activity, and error transparency',
    caseIds: ['FE-CHAT-01', 'FE-CHAT-02', 'FE-CHAT-03', 'FE-CHAT-04', 'FE-CHAT-05', 'FE-CHAT-06', 'FE-CHAT-07', 'FE-CHAT-08', 'FE-CHAT-09', 'FE-CHAT-10', 'FE-CHAT-11'],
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
    notes: 'Covers inline approval cards, Review diff, approve once, Actions Required drawer surfaces, sequential confirmation identity/diff refresh, and fixture guards. Duplicate approval remains a live/manual authority check.',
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
    notes: 'Covers governed Project file tree/content APIs, projected changes from artifacts/evidence/confirmations, and clear denied/unavailable states. Real diff content remains backend-dependent.',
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
    feature: 'Plain-language product task history',
    caseIds: ['FE-EVID-01'],
    layer: 'harness',
    command: 'npm run test:desktop:harness',
    codeRefs: [
      'src/app/layout/inspector-view-model.ts',
      'src/app/layout/ContextualInspector.tsx',
      'scripts/tests/smoke/inspector-and-model-surfaces.test.ts',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'Proves an ordinary product-event-only activity timeline with meaningful milestones, bounded rendering, explicit recovery, and no payload, technical event, or identifier disclosure.',
  },
  {
    feature: 'Diagnostics, task-oriented settings, model config, and developer reference',
    caseIds: ['FE-SET-01', 'FE-SET-02', 'FE-SET-03', 'FE-SET-04', 'FE-SET-05', 'FE-SET-06', 'FE-SET-07', 'FE-SET-08', 'FE-SET-09', 'FE-SET-10'],
    layer: 'harness',
    command: 'npm run test:desktop:harness && npm run test:desktop:settings',
    codeRefs: [
      'scripts/tests/smoke/inspector-and-model-surfaces.test.ts',
      'scripts/tests/smoke/runtime-control-plane.test.ts',
      'scripts/desktop-harness-smoke.mjs',
      'tests/ui/waggle-desktop.cases.json',
    ],
    notes: 'Covers diagnostics, model provider UI, multi-model server Connection preservation, field-focused validation recovery, System/Project/User scope safety, config/auth safety, low-noise ordinary Settings, Developer Mode disclosure, unavailable sidecar truthfulness, product-reference boundaries, and bounded scrolling at the minimum viewport.',
  },
  {
    feature: 'Installed release artifact contract',
    caseIds: ['FE-PKG-01'],
    layer: 'live',
    command: 'npm run test:desktop:installed-live-safe',
    codeRefs: [
      'scripts/desktop-installed-live-safe.ps1',
      'scripts/tests/smoke/build-and-packaging.test.ts',
      'tests/ui/waggle-desktop.cases.json',
    ],
    notes: 'Launches the actually installed executable with an isolated profile, proves CDP readiness, then reuses the zero-mutation live-safe interaction suite against the real Control Plane.',
  },
  {
    feature: 'Renderer, Electron bridge, and credential security boundaries',
    caseIds: ['FE-SEC-01', 'FE-SEC-02', 'FE-SEC-03', 'FE-SEC-04', 'FE-SEC-05', 'FE-SEC-06', 'FE-SEC-07', 'FE-SEC-08'],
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
    caseIds: ['FE-VIS-01', 'FE-VIS-02', 'FE-VIS-03', 'FE-VIS-04', 'FE-VIS-05', 'FE-VIS-06', 'FE-VIS-07', 'FE-VIS-08', 'FE-VIS-09', 'FE-VIS-10', 'FE-A11Y-01', 'FE-A11Y-02', 'FE-A11Y-03', 'FE-A11Y-04', 'FE-A11Y-05', 'FE-A11Y-06', 'FE-A11Y-07', 'FE-PERF-01', 'FE-PERF-02', 'FE-PERF-03', 'FE-PERF-04', 'FE-PERF-05', 'FE-PERF-06'],
    layer: 'manual',
    command: 'npm run test:frontend:matrix',
    codeRefs: [
      'scripts/tests/smoke/frontend-feature-matrix.test.ts',
      'docs/frontend-feature-test-matrix.md',
      'scripts/tests/desktop-performance.mjs',
      'scripts/desktop-harness-smoke.mjs',
    ],
    notes: 'FE-PERF-01/02/03/04/05/06 have automated buffer, Electron Harness, build-output, production startup/restore totals, and second-active-Run incremental resource budgets; visual and accessibility judgment retains explicit manual obligations.',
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
  const tokenSource = await readProjectFile('src/styles/tokens.css');

  const ids = allCaseIds();
  assert.equal(ids.length, unique(ids).length, 'Frontend feature test case IDs must be unique.');
  assert.ok(ids.length >= 70, 'Frontend feature matrix should cover the current frontend feature surface.');

  for (const id of ids) {
    assert.match(matrixDoc, new RegExp(`\\| ${id.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')} \\|`), `docs/frontend-feature-test-matrix.md must document ${id}.`);
  }

  assert.match(testCasesDoc, /frontend-feature-test-matrix\.md/);
  assert.equal(packageJson.scripts?.['test:frontend:matrix'], 'tsx scripts/tests/frontend-feature-matrix.ts');
  assert.equal(packageJson.scripts?.['test:frontend:user-flows'], 'node scripts/desktop-harness-smoke.mjs');
  assert.equal(packageJson.scripts?.['test:desktop:performance'], 'node scripts/tests/desktop-performance.mjs');
  assert.match(packageJson.scripts?.['test:desktop:soak:resilience'] ?? '', /--soak-ms=720000 --soak-runs=16 --soak-outages=60000:30000,240000:45000,480000:60000/);
  assert.match(packageJson.scripts?.['test:desktop:soak:release'] ?? '', /--soak-ms=7200000 --soak-runs=16 --soak-outages=300000:60000,1800000:120000,4200000:180000,6000000:300000/);
  assert.match(packageJson.scripts?.['test:desktop:project-picker'] ?? '', /--case FE-PRJ-04,FE-PRJ-05/);
  assert.match(matrixDoc, /test:frontend:user-flows/);
  assert.match(matrixDoc, /AI\/manual user-operation runbook/);
  assert.match(matrixDoc, /Expected user-visible result/);
  assert.match(matrixDoc, /FE-CHAT-09/);
  assert.match(matrixDoc, /FE-PERF-03/);
  assert.match(matrixDoc, /FE-PERF-06/);
  assert.match(matrixDoc, /three 30\/45\/60-second outages/);
  assert.match(harnessSource, /everyOutageRecovered/);
  assert.match(harnessSource, /mutationRequests/);
  assert.match(harnessSource, /runUserFlowStep/);
  assert.match(harnessSource, /\[harness:user-flow\]/);
  assert.match(harnessSource, /clickText/);
  assert.match(harnessSource, /setTextarea/);
  assert.match(harnessSource, /secondWatcherWorkingSetMb: 32/);
  assert.match(harnessSource, /steadyRendererHeapGrowthMb: 4/);
  assert.match(harnessSource, /Run watcher performance report leaked task data/);

  const tokenValues = new Map(Array.from(tokenSource.matchAll(/--color-(wg-[\w-]+):\s*(#[0-9a-f]{6});/gi), (match) => [match[1], match[2]]));
  const brightestSurface = tokenValues.get('wg-bg-elevated');
  assert.ok(brightestSurface, 'The elevated surface token must remain available for contrast checks.');
  for (const token of ['wg-text-primary', 'wg-text-secondary', 'wg-text-muted', 'wg-text-faint', 'wg-honey', 'wg-cyan', 'wg-cyan-soft', 'wg-danger', 'wg-success']) {
    const value = tokenValues.get(token);
    assert.ok(value, `Missing semantic text color token ${token}.`);
    assert.ok(contrastRatio(value, brightestSurface) >= 4.5, `${token} must maintain at least 4.5:1 contrast on the brightest standard surface.`);
  }

  const dangerTextSources = await Promise.all([
    'src/app/layout/ContextualInspector.tsx',
    'src/features/runs/components/ChatStream.tsx',
    'src/features/runs/components/RunErrorNoticePanel.tsx',
    'src/features/runs/pages/RunConsolePage.tsx',
    'src/features/workbench/pages/EmptyWorkbenchPage.tsx',
  ].map(readProjectFile));
  assert.doesNotMatch(dangerTextSources.join('\n'), /text-wg-danger\/(?:[0-8]?\d)/, 'Error text must not lose required contrast through opacity modifiers.');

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
