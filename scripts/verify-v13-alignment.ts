import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { demoProviderAvailability, demoRunModelSurface, demoRunProviderSurface } from '../src/shared/fixtures/demo-workspace.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readProjectFile = (path: string) => readFile(join(root, path), 'utf8');

const packageJson = JSON.parse(await readProjectFile('package.json')) as {
  dependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};

assert.equal(packageJson.dependencies?.['@crewbeelab/waggle-sdk'], '^0.8.3');
assert.equal(packageJson.scripts?.test, 'tsx scripts/verify-v13-alignment.ts');
assert.equal(packageJson.scripts?.ci, 'npm run typecheck && npm test && npm run build && npm run build:web');
assert.equal(packageJson.scripts?.clean, 'node scripts/clean.mjs');
assert.equal(packageJson.scripts?.typecheck, 'tsc --noEmit');
assert.equal(packageJson.scripts?.['package:development'], 'npm run build && electron-builder --dir --publish=never');
assert.equal(packageJson.scripts?.['package:release'], 'npm run build && electron-builder --publish=never');
assert.ok(packageJson.scripts?.['package:release:win']?.includes('--win nsis'));
assert.ok(packageJson.scripts?.['package:release:mac']?.includes('--mac dmg zip'));
assert.ok(packageJson.scripts?.['package:release:linux']?.includes('--linux AppImage deb'));
assert.equal(packageJson.scripts?.['desktop:build'], 'npm run desktop:build:development');
assert.equal(packageJson.scripts?.['desktop:install'], 'npm run desktop:install:development');
assert.equal(packageJson.scripts?.['desktop:build-install'], 'npm run desktop:build-install:development');
assert.match(packageJson.scripts?.['desktop:build:development'] ?? '', /scripts\/desktop-build\.ps1 -Channel development -Platform win/);
assert.match(packageJson.scripts?.['desktop:install:development'] ?? '', /scripts\/desktop-install\.ps1 -Channel development$/);
assert.match(packageJson.scripts?.['desktop:build-install:development'] ?? '', /scripts\/desktop-build-install\.ps1 -Channel development -Platform win -NoLaunchCheck/);
assert.match(packageJson.scripts?.['desktop:build:release'] ?? '', /scripts\/desktop-build\.ps1 -Channel release -Platform win/);
assert.match(packageJson.scripts?.['desktop:install:release'] ?? '', /scripts\/desktop-install\.ps1 -Channel release -LaunchCheck/);
assert.match(packageJson.scripts?.['desktop:build-install:release'] ?? '', /scripts\/desktop-build-install\.ps1 -Channel release -Platform win/);
assert.equal(packageJson.scripts?.['desktop:agent:build'], undefined);
assert.equal(packageJson.scripts?.['desktop:agent:install'], undefined);
assert.equal(packageJson.scripts?.['desktop:agent:quick'], undefined);
assert.equal(packageJson.scripts?.['desktop:verify:development'], undefined);
assert.equal(packageJson.scripts?.['desktop:verify:release'], undefined);

const desktopBuildScript = await readProjectFile('scripts/desktop-build.ps1');
const desktopInstallScript = await readProjectFile('scripts/desktop-install.ps1');
const desktopBuildInstallScript = await readProjectFile('scripts/desktop-build-install.ps1');

assert.match(desktopBuildScript, /release\/local\/\$Channel/);
assert.match(desktopBuildScript, /ai\.waggle\.desktop\.development/);
assert.match(desktopBuildScript, /Waggle Desktop Development/);
assert.match(desktopBuildScript, /npm run ci/);
assert.match(desktopBuildScript, /electron-builder --win nsis/);
assert.match(desktopInstallScript, /release\/local\/\$Channel/);
assert.match(desktopInstallScript, /Waggle Desktop Development/);
assert.match(desktopInstallScript, /Waggle Desktop/);
assert.match(desktopInstallScript, /\$ExecutableName = "\$ProductName\.exe"/);
assert.match(desktopInstallScript, /Test-InstalledExecutableLaunch/);
assert.match(desktopInstallScript, /LaunchCheck/);
assert.match(desktopInstallScript, /NoUnpackedFallback/);
assert.match(desktopInstallScript, /win-unpacked/);
assert.match(desktopBuildInstallScript, /desktop-build\.ps1/);
assert.match(desktopBuildInstallScript, /desktop-install\.ps1/);
assert.match(desktopBuildInstallScript, /waggle-desktop-development/);
assert.match(desktopBuildInstallScript, /\$Channel -ne 'development'/);

assert.equal(demoProviderAvailability[0]?.scope.type, 'project');
assert.ok(demoProviderAvailability[0]?.allowedCapabilities?.includes('workspace.patch'));

assert.equal(demoRunProviderSurface.runId, 'run_8A9B1');
assert.equal(demoRunProviderSurface.tools.find((tool) => tool.toolName === 'workspace.patch')?.defaultDecision, 'ask');
assert.equal(demoRunProviderSurface.tools.find((tool) => tool.toolName === 'workspace.patch')?.confirmationOwner, 'waggle');
assert.ok(demoRunProviderSurface.explain.some((item) => item.code === 'provider_availability_is_candidate_only'));
assert.equal(demoRunModelSurface.runId, 'run_8A9B1');
assert.equal(demoRunModelSurface.credentialSource, 'none');
assert.ok(demoRunModelSurface.explain.some((item) => item.message.includes('no raw model credential')));

const runtimeStore = await readProjectFile('src/shared/waggle/runtime-store.ts');
const runtimeConnection = await readProjectFile('src/shared/waggle/runtime-connection.ts');
const runtimeFixtures = await readProjectFile('src/shared/waggle/runtime-fixtures.ts');
const runtimeModels = await readProjectFile('src/shared/waggle/runtime-models.ts');
const runtimeProjections = await readProjectFile('src/shared/waggle/runtime-projections.ts');
const runtimeArchitectureSource = [runtimeStore, runtimeConnection, runtimeFixtures, runtimeModels, runtimeProjections].join('\n');
const demoWorkspace = await readProjectFile('src/shared/fixtures/demo-workspace.ts');
assert.match(runtimeArchitectureSource, /templateId:\s*'desktop-default'/);
assert.match(runtimeArchitectureSource, /filesystem:\s*normalizedRootPath/);
assert.match(runtimeArchitectureSource, /policy:\s*{/);
assert.match(runtimeArchitectureSource, /providerRequest:\s*{/);
assert.match(runtimeArchitectureSource, /refreshProjectSessions/);
assert.match(runtimeArchitectureSource, /createProjectSession/);
assert.match(runtimeArchitectureSource, /updateProjectSessionTitle/);
assert.match(runtimeArchitectureSource, /sessions\.update/);
assert.match(runtimeArchitectureSource, /projects\.getSession\(projectId, sessionId\)/);
assert.match(runtimeArchitectureSource, /existingMetadata/);
assert.doesNotMatch(runtimeArchitectureSource, /projects\.getSession\(projectId, sessionId\)\.catch/);
assert.match(runtimeArchitectureSource, /createForSession/);
assert.match(runtimeArchitectureSource, /refreshProjectFiles/);
assert.match(runtimeArchitectureSource, /refreshProjectChanges/);
assert.match(runtimeArchitectureSource, /decidePendingAction/);
assert.match(runtimeArchitectureSource, /modelRequest/);
assert.match(runtimeArchitectureSource, /RunModelRequest/);
assert.match(runtimeArchitectureSource, /credential:\s*\{\s*type:\s*'env_ref'/);
assert.match(runtimeArchitectureSource, /toRunModelReasoningEffort/);
assert.match(runtimeArchitectureSource, /controlPlaneUrlStorageKey/);
assert.match(runtimeArchitectureSource, /defaultApiBaseUrl/);
assert.match(runtimeArchitectureSource, /env\.VITE_WAGGLE_CONTROL_PLANE_URL \|\| demoServer\.url/);
assert.match(runtimeArchitectureSource, /Waggle Control Plane default port is 8787/);
assert.doesNotMatch(runtimeArchitectureSource, /8080/);
assert.match(demoWorkspace, /http:\/\/127\.0\.0\.1:8787/);
assert.doesNotMatch(demoWorkspace, /8080/);
assert.match(runtimeArchitectureSource, /persistControlPlaneConnection/);
assert.match(runtimeArchitectureSource, /throw new Error\(nextServer\.lastError/);
assert.match(runtimeArchitectureSource, /skipDesktopConnectionReadOnce/);
assert.match(runtimeArchitectureSource, /persistControlPlaneConnection\(normalizedUrl, options\?\.authToken, activeDesktopProfileId\)/);
assert.match(runtimeArchitectureSource, /activeAuthToken = previousAuthToken/);
assert.match(runtimeArchitectureSource, /projects:\s*\[\]/);
assert.match(runtimeArchitectureSource, /Sending requires a live Waggle Control Plane connection/);
assert.doesNotMatch(runtimeArchitectureSource, /return \{ runId: 'run_8A9B1', sessionId: 'sess_2' \}/);
assert.match(runtimeArchitectureSource, /Waggle Desktop Direct Mode model selection/);
assert.match(runtimeArchitectureSource, /Control Plane resolves default AgentPackage\/agent when omitted/);
assert.match(runtimeArchitectureSource, /agent:control-plane-default/);
assert.match(runtimeArchitectureSource, /reasoningEffort/);
assert.match(runtimeArchitectureSource, /projects\.listSessions/);
assert.match(runtimeArchitectureSource, /projects\.artifacts/);
assert.match(runtimeArchitectureSource, /decideConfirmation/);
assert.doesNotMatch(runtimeArchitectureSource, /extractFirstPackageId/);
assert.doesNotMatch(runtimeArchitectureSource, /defaultAgentPackageId/);
assert.doesNotMatch(runtimeArchitectureSource, /policyOverrides/);
assert.doesNotMatch(runtimeArchitectureSource, /kind:\s*['"](?:coding_project|managed_project)/);
assert.doesNotMatch(runtimeArchitectureSource, /source:\s*{\s*type:/);

const projectFilesPane = await readProjectFile('src/features/workbench/components/ProjectFilesPane.tsx');
const sessionViewModel = await readProjectFile('src/features/workbench/session-view-model.ts');
assert.match(projectFilesPane, /refreshProjectFiles/);
assert.match(projectFilesPane, /refreshProjectChanges/);
assert.match(projectFilesPane, /sidebarTabs/);
assert.match(projectFilesPane, /Sessions/);
assert.match(projectFilesPane, /Files/);
assert.match(projectFilesPane, /Changes/);
assert.match(projectFilesPane, /New Session/);
assert.match(projectFilesPane, /createProjectSession/);
assert.match(projectFilesPane, /updateProjectSessionTitle/);
assert.match(projectFilesPane, /closeProjectSession/);
assert.match(projectFilesPane, /Search files/);
assert.match(projectFilesPane, /setActiveInspectorTab\(hasChange \? 'diff' : 'file'\)/);
assert.match(projectFilesPane, /sessionStatusLabel/);
assert.match(projectFilesPane, /sessionStatusDotClass/);
assert.doesNotMatch(projectFilesPane, /Teams \/ Agents/);
assert.doesNotMatch(projectFilesPane, /Explorer/);
assert.doesNotMatch(projectFilesPane, /demoSessions|demoFiles/);
assert.match(sessionViewModel, /action required/);
assert.match(sessionViewModel, /sessionStatusDotClass/);
assert.doesNotMatch(projectFilesPane, /const sessionStatusLabel/);

const uiStore = await readProjectFile('src/app/state/ui-store.ts');
assert.match(uiStore, /waggle\.desktop\.lastWorkbenchSelection/);
assert.match(uiStore, /readLastWorkbenchSelection/);
assert.match(uiStore, /setSessionId/);
assert.match(uiStore, /setConnectControlPlaneOpen/);
assert.match(uiStore, /InspectorTab = 'file' \| 'diff' \| 'approval' \| 'activity' \| 'scope' \| 'trace' \| 'evidence' \| 'raw' \| 'provider'/);
assert.match(uiStore, /SidebarTab = 'sessions' \| 'files' \| 'changes'/);
assert.match(uiStore, /activeSidebarTab: 'sessions'/);
assert.doesNotMatch(uiStore, /ActivityId/);

const appShell = await readProjectFile('src/app/layout/AppShell.tsx');
assert.doesNotMatch(appShell, /ActivityRail/);

const workbenchPage = await readProjectFile('src/features/workbench/pages/WorkbenchPage.tsx');
assert.match(workbenchPage, /Navigate to="\/start" replace/);
assert.match(workbenchPage, /server\.mode !== 'live'/);
assert.match(workbenchPage, /project\.origin !== 'sdk'/);

const topCommandBar = await readProjectFile('src/app/layout/TopCommandBar.tsx');
assert.match(topCommandBar, /sessions\.find/);
assert.match(topCommandBar, /sessionStatusLabel/);
assert.match(topCommandBar, /New Session/);
assert.match(topCommandBar, /createProjectSession/);
assert.match(topCommandBar, /updateProjectSessionTitle/);
assert.match(topCommandBar, /Rename/);
assert.match(topCommandBar, /setConnectControlPlaneOpen/);
assert.match(topCommandBar, /Disconnected/);
assert.match(topCommandBar, /Command palette is coming soon/);
assert.doesNotMatch(topCommandBar, /Code2/);
assert.doesNotMatch(topCommandBar, /ModelSelectorPopover/);
assert.match(topCommandBar, />\s*DEV\s*</);
assert.doesNotMatch(topCommandBar, /Attention/);
assert.doesNotMatch(topCommandBar, /pending/);
assert.doesNotMatch(topCommandBar, /session\.status\} ·/);
assert.doesNotMatch(topCommandBar, /demoSessions|demoFiles/);

const runConsole = await readProjectFile('src/features/runs/pages/RunConsolePage.tsx');
const runViewModel = await readProjectFile('src/features/runs/run-view-model.ts');
const composerRunRequest = await readProjectFile('src/features/runs/composer-run-request.ts');
assert.match(runConsole, /pendingConfirmations/);
assert.match(runConsole, /decidePendingAction/);
assert.match(runConsole, /deriveRunLoopSummary/);
assert.match(runViewModel, /deriveRunLoopSummary/);
assert.match(runViewModel, /Waiting for your approval/);
assert.match(runViewModel, /confirmationToolName/);
assert.match(runConsole, /Connect Control Plane/);
assert.match(runConsole, /ComposerSelectors/);
assert.match(runConsole, /handleComposerAction/);
assert.match(runConsole, /runIsActive/);
assert.match(runConsole, /setActiveInspectorTab\('diff'\)/);
assert.match(runConsole, /setActiveInspectorTab\('activity'\)/);
assert.doesNotMatch(runConsole, /setActiveSidebarTab/);
assert.match(runConsole, /Choose or connect a model/);
assert.match(runConsole, /createComposerRunOptions/);
assert.match(runConsole, /resolveComposerModel/);
assert.match(composerRunRequest, /resolveComposerModel/);
assert.match(composerRunRequest, /createComposerRunOptions/);
assert.match(composerRunRequest, /credentialEnvKey/);
assert.doesNotMatch(runConsole, /Connect to a live Waggle Control Plane before sending/);
assert.match(runConsole, /sendFollowUpOnEnter/);
assert.match(runConsole, /disabled=\{creatingRun\}/);
assert.match(runConsole, /disabled=\{!runIsActive && !canSubmitFollowUp\}/);
assert.match(runConsole, /Stop current response/);
assert.doesNotMatch(runConsole, /<StopCircle size=\{14\} \/>\s*Stop/);
assert.doesNotMatch(runConsole, /disabled=\{server\.mode === 'fixture' \|\| creatingRun/);
assert.doesNotMatch(runConsole, /disabled=\{server\.mode === 'fixture'[\s\S]*modelNeedsConnection\}/);
assert.doesNotMatch(runConsole, /Scope prepared/);
assert.doesNotMatch(runConsole, /Worker started/);
assert.doesNotMatch(runConsole, /const deriveRunLoopSummary/);
assert.doesNotMatch(runConsole, /const extractRunEventText/);
assert.doesNotMatch(runConsole, /currentProvider\?\.models\.find/);
assert.doesNotMatch(runConsole, /const reviewDiff = \(\) =>/);
assert.doesNotMatch(runConsole, /Provider surface resolved/);
assert.match(runConsole, /Waiting for live run events from the Control Plane/);
assert.doesNotMatch(runConsole, /<span className="font-medium text-wg-text-primary">Refactor task<\/span>/);

const inspector = await readProjectFile('src/app/layout/ContextualInspector.tsx');
const inspectorViewModel = await readProjectFile('src/app/layout/inspector-view-model.ts');
assert.match(inspector, /File/);
assert.match(inspector, /Diff/);
assert.match(inspector, /Approval/);
assert.match(inspector, /Activity/);
assert.match(inspector, /Scope/);
assert.match(inspector, /Trace/);
assert.match(inspector, /Evidence/);
assert.match(inspector, /Raw/);
assert.match(inspector, /Provider/);
assert.match(inspector, /Developer audit/);
assert.match(inspector, /runModelSurface/);
assert.match(inspector, /runPermissionBoundary/);
assert.match(inspector, /providerSurfaceExplain/);
assert.match(inspector, /runModelSurfaceExplain/);
assert.match(inspector, /waggle\.desktop\.auditBundle\.v1/);
assert.match(inspector, /dialog\.saveFile/);
assert.doesNotMatch(inspector, /Details/);
assert.doesNotMatch(inspector, /id: 'dev'/);
assert.match(inspector, /No RunPermissionBoundary public view is loaded/);
assert.doesNotMatch(inspector, /id: 'model'/);
assert.doesNotMatch(inspector, /label: 'Model'/);
assert.doesNotMatch(inspector, /activeTab === 'model'/);
assert.doesNotMatch(inspector, /Task Inspector/);
assert.doesNotMatch(inspector, /Workspace/);
assert.doesNotMatch(inspector, /id: 'changes'/);
assert.doesNotMatch(inspector, /Read files in this Project/);
assert.doesNotMatch(inspector, /<div className="text-sm font-medium text-wg-honey">Waiting for approval<\/div>/);
assert.match(inspectorViewModel, /countEvidenceItems/);
assert.match(inspectorViewModel, /settledValue/);
assert.match(inspectorViewModel, /summarizeRunEvent/);
assert.doesNotMatch(inspector, /const countEvidenceItems/);
assert.doesNotMatch(inspector, /const settledValue/);

const utilityDrawers = await readProjectFile('src/app/layout/UtilityDrawers.tsx');
const controlPlaneConnectionDialog = await readProjectFile('src/features/projects/components/ControlPlaneConnectionDialog.tsx');
assert.match(utilityDrawers, /ControlPlaneConnectionDialog/);
assert.match(utilityDrawers, /ActionsRequiredDrawer/);
assert.doesNotMatch(utilityDrawers, /function PendingActionsDrawer/);
assert.match(controlPlaneConnectionDialog, /Connect to Waggle Control Plane/);
assert.match(controlPlaneConnectionDialog, /http:\/\/127\.0\.0\.1:8787/);
assert.match(utilityDrawers, /Actions Required/);
assert.doesNotMatch(utilityDrawers, /Pending Actions/);
assert.doesNotMatch(utilityDrawers, /Fixture fallback/);

const statusBar = await readProjectFile('src/app/layout/StatusBar.tsx');
assert.match(statusBar, /action\$\{pendingActions\.length === 1 \? '' : 's'\} required/);
assert.match(statusBar, /Developer Mode/);
assert.doesNotMatch(statusBar, /SDK Renderer/);

const toolCallCard = await readProjectFile('src/features/runs/components/ToolCallCard.tsx');
assert.match(toolCallCard, /Action required/);
assert.doesNotMatch(toolCallCard, /Needs approval/);

const modelProviderControls = await readProjectFile('src/features/models/components/ModelProviderControls.tsx');
assert.match(modelProviderControls, /ConnectModelProviderDialog/);
assert.match(modelProviderControls, /ModelSettingsPopover/);
assert.match(modelProviderControls, /Search models/);
assert.match(modelProviderControls, /API keys stay out of ordinary logs/);
assert.match(modelProviderControls, /Credential environment variable/);
assert.match(modelProviderControls, /OPENAI_API_KEY/);

const modelProviderCatalog = await readProjectFile('src/features/models/model-provider-catalog.ts');
assert.match(modelProviderCatalog, /defaultModelProviders/);
assert.match(modelProviderCatalog, /formatSelectedModelLabel/);
assert.match(modelProviderCatalog, /credentialEnvKey/);

const composerSelectors = await readProjectFile('src/features/runs/components/ComposerSelectors.tsx');
assert.match(composerSelectors, /Default built-in agent/);
assert.match(composerSelectors, /serverDefaultAgentValue/);
assert.match(composerSelectors, /Project AgentPackages/);
assert.match(composerSelectors, /agentPackageId:/);
assert.match(composerSelectors, /ReasoningEffort/);
assert.match(composerSelectors, /ModelSelectorPopover/);
assert.doesNotMatch(composerSelectors, /Codebase Explorer/);

const appRoutes = await readProjectFile('src/app/App.tsx');
assert.match(appRoutes, /HashRouter/);
assert.match(appRoutes, /EmptyWorkbenchPage/);
assert.match(appRoutes, /readLastWorkbenchSelection/);
assert.match(appRoutes, /projects\.getSession/);
assert.match(appRoutes, /runs\.get/);
assert.match(appRoutes, /path="session\/:sessionId"/);
assert.doesNotMatch(appRoutes, /BrowserRouter/);
assert.doesNotMatch(appRoutes, /ProjectDashboardPage/);
assert.doesNotMatch(appRoutes, /ProjectSettingsPage/);

const emptyWorkbench = await readProjectFile('src/features/workbench/pages/EmptyWorkbenchPage.tsx');
assert.match(emptyWorkbench, /What can I help you build/);
assert.match(emptyWorkbench, /ComposerSelectors/);
assert.match(emptyWorkbench, /createComposerRunOptions/);
assert.match(emptyWorkbench, /resolveComposerModel/);
assert.match(emptyWorkbench, /routeSessionId/);
assert.match(emptyWorkbench, /type: 'session'/);
assert.match(emptyWorkbench, /Connect Control Plane/);
assert.match(emptyWorkbench, /Draft a task\. Connect to send it/);
assert.doesNotMatch(emptyWorkbench, /Connect to a live Waggle Control Plane before sending/);
assert.match(emptyWorkbench, /sendOnEnter/);
assert.match(emptyWorkbench, /disabled=\{creatingRun\}/);
assert.match(emptyWorkbench, /disabled=\{!canSubmit\}/);
assert.doesNotMatch(emptyWorkbench, /disabled=\{server\.mode === 'fixture' \|\| creatingRun/);
assert.doesNotMatch(emptyWorkbench, /disabled=\{server\.mode === 'fixture'[\s\S]*modelNeedsConnection\}/);

const gateway = await readProjectFile('src/features/projects/pages/GatewayPage.tsx');
assert.match(gateway, /Waggle Desktop/);
assert.match(gateway, /Connecting…/);
assert.match(gateway, /Connected\. Your Control Plane URL is saved/);
assert.match(gateway, /Not connected/);
assert.match(gateway, /Connect first to open or create real Projects/);
assert.match(gateway, /liveProjects/);
assert.match(gateway, /Default Agent/);
assert.match(gateway, /Desktop MVP omits agentPackageId and agentId/);
assert.doesNotMatch(gateway, /session\/sess_2\/run\/run_8A9B1/);
assert.doesNotMatch(gateway, /Fixture Project/);
assert.doesNotMatch(gateway, /createWorkbenchRun/);

const app = await readProjectFile('src/app/App.tsx');
assert.match(app, /lastSelection\.projectId[\s\S]*setTargetPath\('\/start'\)/);
assert.match(app, /!lastSelection\.runId[\s\S]*session\/\$\{lastSelection\.sessionId\}/);
assert.match(app, /runExists[\s\S]*session\/\$\{lastSelection\.sessionId\}\/run\/\$\{lastSelection\.runId\}/);
assert.doesNotMatch(app, /sess_2\/run\/run_8A9B1/);

const ciWorkflow = await readProjectFile('.github/workflows/ci.yml');
const developmentWorkflow = await readProjectFile('.github/workflows/package-development.yml');
const releaseWorkflow = await readProjectFile('.github/workflows/release.yml');
const cicdDocs = await readProjectFile('docs/cicd.md');
const buildInstallDocs = await readProjectFile('docs/build-install-implementation.md');
assert.match(ciWorkflow, /npm run ci/);
assert.match(developmentWorkflow, /npm run package:development/);
assert.match(developmentWorkflow, /upload-artifact@v4/);
assert.match(releaseWorkflow, /npm run package:release/);
assert.match(releaseWorkflow, /softprops\/action-gh-release@v2/);
assert.match(cicdDocs, /Development package artifacts/);
assert.match(cicdDocs, /Release package artifacts/);
assert.match(cicdDocs, /Local desktop build and install scripts/);
assert.match(cicdDocs, /desktop:build:development/);
assert.match(cicdDocs, /desktop:install:release/);
assert.match(cicdDocs, /desktop:build-install/);
assert.match(cicdDocs, /Smart App Control/);
assert.match(cicdDocs, /without auto-launching/);
assert.match(cicdDocs, /build-install-implementation\.md/);
assert.match(buildInstallDocs, /Waggle Desktop 构建与安装实现方案/);
assert.match(buildInstallDocs, /Development/);
assert.match(buildInstallDocs, /Release/);
assert.match(buildInstallDocs, /scripts\/desktop-build\.ps1/);
assert.match(buildInstallDocs, /scripts\/desktop-install\.ps1/);
assert.match(buildInstallDocs, /scripts\/desktop-build-install\.ps1/);
assert.match(buildInstallDocs, /desktop:build-install/);
assert.match(buildInstallDocs, /Smart App Control/);
assert.match(buildInstallDocs, /development build-install 默认也不启动未签名 EXE/);
assert.match(buildInstallDocs, /release\/local\/development\/win-unpacked/);
assert.match(buildInstallDocs, /安装包.*是真正的 Windows 安装边界/);
assert.match(buildInstallDocs, /验收标准/);

const rendererFiles = [
  'src/app/layout/ContextualInspector.tsx',
  'src/app/layout/inspector-view-model.ts',
  'src/features/runs/pages/RunConsolePage.tsx',
  'src/features/runs/composer-run-request.ts',
  'src/features/runs/run-view-model.ts',
  'src/features/workbench/components/ProjectFilesPane.tsx',
  'src/features/workbench/session-view-model.ts',
  'src/app/layout/TopCommandBar.tsx',
  'src/features/models/components/ModelProviderControls.tsx',
  'src/features/runs/components/ComposerSelectors.tsx',
  'src/features/workbench/pages/EmptyWorkbenchPage.tsx',
  'src/features/settings/pages/SettingsPage.tsx',
  'src/features/projects/pages/GatewayPage.tsx',
  'src/features/projects/components/ControlPlaneConnectionDialog.tsx',
  'src/shared/waggle/runtime-connection.ts',
  'src/shared/waggle/runtime-fixtures.ts',
  'src/shared/waggle/runtime-models.ts',
  'src/shared/waggle/runtime-projections.ts',
  'src/shared/waggle/runtime-store.ts',
];

for (const file of rendererFiles) {
  const source = await readProjectFile(file);
  assert.doesNotMatch(source, /ControlPlane\.app\.fetch/);
  assert.doesNotMatch(source, /@crewbeelab\/waggle-(?:core|runtime)/);
  assert.doesNotMatch(source, /from ['"](?:node:fs|fs)['"]/);
  assert.doesNotMatch(source, /localStorage\.setItem\([^\n)]*token/i);
  assert.doesNotMatch(source, /apiKey\s*:/);
}

console.log('v1.3 desktop alignment smoke test passed');
