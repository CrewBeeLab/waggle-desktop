import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { demoProviderAvailability, demoRunProviderSurface } from '../src/shared/fixtures/demo-workspace.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readProjectFile = (path: string) => readFile(join(root, path), 'utf8');

const packageJson = JSON.parse(await readProjectFile('package.json')) as {
  dependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};

assert.equal(packageJson.dependencies?.['@crewbeelab/waggle-sdk'], '^0.8.1');
assert.equal(packageJson.scripts?.test, 'tsx scripts/verify-v13-alignment.ts');
assert.equal(packageJson.scripts?.ci, 'npm run typecheck && npm test && npm run build && npm run build:web');
assert.equal(packageJson.scripts?.clean, 'node scripts/clean.mjs');
assert.equal(packageJson.scripts?.typecheck, 'tsc --noEmit');
assert.equal(packageJson.scripts?.['package:development'], 'npm run build && electron-builder --dir --publish=never');
assert.equal(packageJson.scripts?.['package:release'], 'npm run build && electron-builder --publish=never');
assert.ok(packageJson.scripts?.['package:release:win']?.includes('--win nsis'));
assert.ok(packageJson.scripts?.['package:release:mac']?.includes('--mac dmg zip'));
assert.ok(packageJson.scripts?.['package:release:linux']?.includes('--linux AppImage deb'));

assert.equal(demoProviderAvailability[0]?.scope.type, 'project');
assert.ok(demoProviderAvailability[0]?.allowedCapabilities?.includes('workspace.patch'));

assert.equal(demoRunProviderSurface.runId, 'run_8A9B1');
assert.equal(demoRunProviderSurface.tools.find((tool) => tool.toolName === 'workspace.patch')?.defaultDecision, 'ask');
assert.equal(demoRunProviderSurface.tools.find((tool) => tool.toolName === 'workspace.patch')?.confirmationOwner, 'waggle');
assert.ok(demoRunProviderSurface.explain.some((item) => item.code === 'provider_availability_is_candidate_only'));

const runtimeStore = await readProjectFile('src/shared/waggle/runtime-store.ts');
assert.match(runtimeStore, /templateId:\s*'desktop-default'/);
assert.match(runtimeStore, /filesystem:\s*normalizedRootPath/);
assert.match(runtimeStore, /policy:\s*{/);
assert.match(runtimeStore, /providerRequest:\s*{/);
assert.match(runtimeStore, /refreshProjectSessions/);
assert.match(runtimeStore, /refreshProjectFiles/);
assert.match(runtimeStore, /refreshProjectChanges/);
assert.match(runtimeStore, /decidePendingAction/);
assert.match(runtimeStore, /modelRequest/);
assert.match(runtimeStore, /reasoningEffort/);
assert.match(runtimeStore, /projects\.listSessions/);
assert.match(runtimeStore, /projects\.artifacts/);
assert.match(runtimeStore, /decideConfirmation/);
assert.doesNotMatch(runtimeStore, /policyOverrides/);
assert.doesNotMatch(runtimeStore, /kind:\s*['"](?:coding_project|managed_project)/);
assert.doesNotMatch(runtimeStore, /source:\s*{\s*type:/);

const projectSidebar = await readProjectFile('src/features/workbench/components/ProjectSidebar.tsx');
assert.match(projectSidebar, /refreshProjectFiles/);
assert.match(projectSidebar, /refreshProjectChanges/);
assert.match(projectSidebar, /Project Files/);
assert.match(projectSidebar, /Search files/);
assert.match(projectSidebar, /setActiveInspectorTab\(change \? 'diff' : 'file'\)/);
assert.doesNotMatch(projectSidebar, /Teams \/ Agents/);
assert.doesNotMatch(projectSidebar, /New Session/);
assert.doesNotMatch(projectSidebar, /<GitPullRequest size=\{14\} \/> Changes/);
assert.doesNotMatch(projectSidebar, /demoSessions|demoFiles/);

const appShell = await readProjectFile('src/app/layout/AppShell.tsx');
assert.doesNotMatch(appShell, /ActivityRail/);

const topBar = await readProjectFile('src/app/layout/TopBar.tsx');
assert.match(topBar, /sessions\.find/);
assert.match(topBar, /New Session/);
assert.match(topBar, /createProjectSession/);
assert.match(topBar, /ModelSelectorPopover/);
assert.match(topBar, /Command palette is coming soon/);
assert.doesNotMatch(topBar, /demoSessions|demoFiles/);

const runConsole = await readProjectFile('src/features/runs/pages/RunConsolePage.tsx');
assert.match(runConsole, /pendingConfirmations/);
assert.match(runConsole, /decidePendingAction/);
assert.match(runConsole, /ComposerSelectors/);
assert.match(runConsole, /setActiveInspectorTab\('diff'\)/);
assert.doesNotMatch(runConsole, /setActiveSidebarTab/);
assert.match(runConsole, /Choose or connect a model/);
assert.match(runConsole, /Capability scope prepared/);
assert.doesNotMatch(runConsole, /const reviewDiff = \(\) =>/);
assert.doesNotMatch(runConsole, /Provider surface resolved/);
assert.match(runConsole, /Waiting for live run events from the Control Plane/);
assert.doesNotMatch(runConsole, /<span className="font-medium text-wg-text-primary">Refactor task<\/span>/);

const inspector = await readProjectFile('src/app/layout/ContextualInspector.tsx');
assert.match(inspector, /File/);
assert.match(inspector, /Diff/);
assert.match(inspector, /Evidence/);
assert.match(inspector, /Dev/);
assert.match(inspector, /No RunPermissionBoundary public view is loaded/);
assert.doesNotMatch(inspector, /Task Inspector/);
assert.doesNotMatch(inspector, /Workspace/);
assert.doesNotMatch(inspector, /id: 'changes'/);
assert.doesNotMatch(inspector, /Read files in this Project/);
assert.doesNotMatch(inspector, /<div className="text-sm font-medium text-wg-honey">Waiting for approval<\/div>/);

const modelControls = await readProjectFile('src/app/layout/ModelControls.tsx');
assert.match(modelControls, /ConnectProviderDialog/);
assert.match(modelControls, /ModelSettingsPopover/);
assert.match(modelControls, /Search models/);
assert.match(modelControls, /API keys stay out of ordinary logs/);

const composerSelectors = await readProjectFile('src/features/runs/components/ComposerSelectors.tsx');
assert.match(composerSelectors, /Coding-Leader/);
assert.match(composerSelectors, /Custom AgentPackage/);
assert.match(composerSelectors, /ReasoningEffort/);
assert.match(composerSelectors, /ModelSelectorPopover/);
assert.doesNotMatch(composerSelectors, /Codebase Explorer/);

const appRoutes = await readProjectFile('src/app/App.tsx');
assert.match(appRoutes, /EmptyWorkbenchPage/);
assert.doesNotMatch(appRoutes, /ProjectDashboardPage/);
assert.doesNotMatch(appRoutes, /ProjectSettingsPage/);

const emptyWorkbench = await readProjectFile('src/features/workbench/pages/EmptyWorkbenchPage.tsx');
assert.match(emptyWorkbench, /Project files stay open on the left/);
assert.match(emptyWorkbench, /ComposerSelectors/);

const gateway = await readProjectFile('src/features/projects/pages/GatewayPage.tsx');
assert.match(gateway, /MVP uses the default AgentPackage entry agent/);
assert.doesNotMatch(gateway, /createWorkbenchRun/);

const app = await readProjectFile('src/app/App.tsx');
assert.match(app, /firstProject\.origin === 'sdk'[\s\S]*workbench\/\$\{firstProject\.id\}/);

const ciWorkflow = await readProjectFile('.github/workflows/ci.yml');
const developmentWorkflow = await readProjectFile('.github/workflows/package-development.yml');
const releaseWorkflow = await readProjectFile('.github/workflows/release.yml');
const cicdDocs = await readProjectFile('docs/cicd.md');
assert.match(ciWorkflow, /npm run ci/);
assert.match(developmentWorkflow, /npm run package:development/);
assert.match(developmentWorkflow, /upload-artifact@v4/);
assert.match(releaseWorkflow, /npm run package:release/);
assert.match(releaseWorkflow, /softprops\/action-gh-release@v2/);
assert.match(cicdDocs, /Development package artifacts/);
assert.match(cicdDocs, /Release package artifacts/);

const rendererFiles = [
  'src/app/layout/ContextualInspector.tsx',
  'src/features/runs/pages/RunConsolePage.tsx',
  'src/features/workbench/components/ProjectSidebar.tsx',
  'src/app/layout/TopBar.tsx',
  'src/app/layout/ModelControls.tsx',
  'src/features/runs/components/ComposerSelectors.tsx',
  'src/features/workbench/pages/EmptyWorkbenchPage.tsx',
  'src/features/settings/pages/SettingsPage.tsx',
  'src/features/projects/pages/GatewayPage.tsx',
  'src/shared/waggle/runtime-store.ts',
];

for (const file of rendererFiles) {
  const source = await readProjectFile(file);
  assert.doesNotMatch(source, /ControlPlane\.app\.fetch/);
  assert.doesNotMatch(source, /@crewbeelab\/waggle-(?:core|runtime)/);
  assert.doesNotMatch(source, /from ['"](?:node:fs|fs)['"]/);
  assert.doesNotMatch(source, /localStorage\.setItem\([^\n)]*token/i);
}

console.log('v1.3 desktop alignment smoke test passed');
