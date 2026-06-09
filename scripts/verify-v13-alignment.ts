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
assert.match(runtimeStore, /projects\.listSessions/);
assert.match(runtimeStore, /projects\.artifacts/);
assert.match(runtimeStore, /decideConfirmation/);
assert.doesNotMatch(runtimeStore, /policyOverrides/);
assert.doesNotMatch(runtimeStore, /kind:\s*['"](?:coding_project|managed_project)/);
assert.doesNotMatch(runtimeStore, /source:\s*{\s*type:/);

const projectSidebar = await readProjectFile('src/features/workbench/components/ProjectSidebar.tsx');
assert.match(projectSidebar, /refreshProjectSessions/);
assert.match(projectSidebar, /refreshProjectFiles/);
assert.match(projectSidebar, /refreshProjectChanges/);
assert.doesNotMatch(projectSidebar, /demoSessions|demoFiles/);

const topBar = await readProjectFile('src/app/layout/TopBar.tsx');
assert.match(topBar, /sessions\.find/);
assert.doesNotMatch(topBar, /demoSessions|demoFiles/);

const runConsole = await readProjectFile('src/features/runs/pages/RunConsolePage.tsx');
assert.match(runConsole, /pendingConfirmations/);
assert.match(runConsole, /decidePendingAction/);
assert.doesNotMatch(runConsole, /const reviewDiff = \(\) =>/);
assert.match(runConsole, /Waiting for live run events from the Control Plane/);
assert.doesNotMatch(runConsole, /<span className="font-medium text-wg-text-primary">Refactor task<\/span>/);

const inspector = await readProjectFile('src/app/layout/ContextualInspector.tsx');
assert.match(inspector, /No RunPermissionBoundary public view is loaded/);
assert.doesNotMatch(inspector, /Read files in this Project/);
assert.doesNotMatch(inspector, /<div className="text-sm font-medium text-wg-honey">Waiting for approval<\/div>/);

const app = await readProjectFile('src/app/App.tsx');
assert.match(app, /firstProject\.origin === 'sdk'[\s\S]*workbench\/\$\{firstProject\.id\}/);

const rendererFiles = [
  'src/app/layout/ContextualInspector.tsx',
  'src/features/runs/pages/RunConsolePage.tsx',
  'src/features/workbench/components/ProjectSidebar.tsx',
  'src/app/layout/TopBar.tsx',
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
