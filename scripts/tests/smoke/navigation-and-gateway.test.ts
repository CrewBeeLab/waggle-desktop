import assert from 'node:assert/strict';
import { readProjectFile } from '../helpers/project.ts';
import { findExistingLocalProject, normalizeLocalWorkspacePath } from '../../../src/shared/waggle/project-location.ts';

export const verifyNavigationAndGatewaySmoke = async () => {
  assert.equal(normalizeLocalWorkspacePath('E:\\CrewBee\\Waggle\\'), 'e:/crewbee/waggle');
  assert.equal(normalizeLocalWorkspacePath('e:/crewbee/waggle'), 'e:/crewbee/waggle');
  assert.equal(normalizeLocalWorkspacePath('/Users/Waggle/'), '/Users/Waggle');
  const reusable = findExistingLocalProject([
    { id: 'older', updatedAt: '2026-01-01T00:00:00Z', location: { kind: 'local_folder' as const, identityPath: 'E:\\CrewBee\\Waggle' } },
    { id: 'newer', updatedAt: '2026-02-01T00:00:00Z', location: { kind: 'local_folder' as const, identityPath: 'e:/crewbee/waggle/' } },
  ], 'E:/CREWBEE/WAGGLE');
  assert.equal(reusable?.id, 'newer');
  const appRoutes = await readProjectFile('src/app/App.tsx');
  const rendererChunks = await readProjectFile('build/renderer-manual-chunks.ts');
  const electronViteConfig = await readProjectFile('electron.vite.config.ts');
  const webViteConfig = await readProjectFile('vite.config.ts');
  assert.match(appRoutes, /HashRouter/);
  assert.match(appRoutes, /EmptyWorkbenchPage/);
  assert.match(appRoutes, /readLastWorkbenchSelection/);
  assert.match(appRoutes, /projects\.getSession/);
  assert.match(appRoutes, /path="session\/:sessionId"/);
  assert.match(appRoutes, /CompatibilityPage/);
  assert.match(appRoutes, /ProjectSettingsPage/);
  assert.match(appRoutes, /path="compatibility"/);
  assert.match(appRoutes, /const CompatibilityPage = lazy/);
  assert.match(appRoutes, /const RunConsolePage = lazy/);
  assert.match(appRoutes, /const SettingsPage = lazy/);
  assert.match(appRoutes, /const ProjectSettingsPage = lazy/);
  assert.match(appRoutes, /path="settings" element=\{<DeferredRoute><ProjectSettingsPage \/><\/DeferredRoute>\}/);
  assert.match(appRoutes, /role="status"/);
  assert.match(appRoutes, /Loading view/);
  assert.match(appRoutes, /Loading conversation/);
  assert.doesNotMatch(appRoutes, /runs\.get/);
  assert.doesNotMatch(appRoutes, /BrowserRouter/);
  assert.doesNotMatch(appRoutes, /ProjectDashboardPage/);
  assert.match(rendererChunks, /waggle-sdk/);
  assert.match(rendererChunks, /react-runtime/);
  assert.match(rendererChunks, /navigation-state/);
  assert.match(rendererChunks, /icons/);
  assert.doesNotMatch(rendererChunks, /react-markdown|remark-gfm/);
  assert.match(electronViteConfig, /manualChunks: rendererManualChunks/);
  assert.match(webViteConfig, /manualChunks: rendererManualChunks/);

  const gateway = await readProjectFile('src/features/projects/pages/GatewayPage.tsx');
  assert.match(gateway, />Projects</);
  assert.match(gateway, /Resume work or open a folder on this computer/);
  assert.match(gateway, /Connecting…/);
  assert.match(gateway, /Connected\. Your Control Plane URL is saved/);
  assert.match(gateway, /Not connected/);
  assert.match(gateway, /Connect before opening or creating projects/);
  assert.match(gateway, /liveProjects/);
  assert.match(gateway, /Open Local Folder/);
  assert.match(gateway, /New Workspace/);
  assert.match(gateway, /Search projects/);
  assert.match(gateway, /useDeferredValue/);
  assert.match(gateway, /const RECENT_PROJECT_LIMIT = 10/);
  assert.match(gateway, /filteredProjects\.slice\(0, RECENT_PROJECT_LIMIT\)/);
  assert.match(gateway, /Show \$\{hiddenProjectCount\} more projects/);
  assert.match(gateway, /aria-controls="recent-project-list"/);
  assert.match(gateway, /projectLocationLabel/);
  assert.match(gateway, /Date\.parse\(right\.updatedAt/);
  assert.match(gateway, /Added \$\{new Date\(project\.createdAt\)\.toLocaleString\(\)\}/);
  assert.match(gateway, /ProjectArchiveDialog/);
  assert.match(gateway, /aria-label={`Archive project \$\{project\.name\}`}/);
  assert.match(gateway, /data-testid="gateway-scroll-container"/);
  assert.match(gateway, /h-full min-h-0 overflow-y-auto/);
  assert.doesNotMatch(gateway, /Default Agent/);
  assert.doesNotMatch(gateway, /role="button"/);
  assert.doesNotMatch(gateway, /h-full items-center justify-center/);
  assert.doesNotMatch(gateway, /session\/sess_2\/run\/run_8A9B1/);
  assert.doesNotMatch(gateway, /Fixture Project/);
  assert.doesNotMatch(gateway, /createWorkbenchRun/);
  const electronMain = await readProjectFile('src/electron/main/index.ts');
  assert.match(electronMain, /title: 'Open folder as Waggle Project'/);
  assert.match(electronMain, /buttonLabel: 'Open Project'/);

  const app = await readProjectFile('src/app/App.tsx');
  assert.match(app, /lastSelection\.projectId[\s\S]*setTargetPath\('\/start'\)/);
  assert.doesNotMatch(app, /runExists[\s\S]*session\/\$\{lastSelection\.sessionId\}\/run\/\$\{lastSelection\.runId\}/);
  assert.doesNotMatch(app, /sess_2\/run\/run_8A9B1/);

  const projectFilesPane = await readProjectFile('src/features/workbench/components/ProjectFilesPane.tsx');
  assert.match(projectFilesPane, /Project settings/);
  assert.match(projectFilesPane, /\/workbench\/\$\{projectId\}\/settings/);

  const settingsPage = await readProjectFile('src/features/settings/pages/SettingsPage.tsx');
  assert.match(settingsPage, /Open diagnostics/);
  assert.match(settingsPage, /to="\/compatibility"/);
  assert.match(settingsPage, /developerMode &&/);
  assert.match(settingsPage, /Selected local folders must be visible to the Control Plane process/);
  assert.match(settingsPage, /role="switch"[\s\S]*aria-label="Developer Mode"/);
  assert.match(settingsPage, /requestedSection !== 'models'/);
  assert.match(settingsPage, /settings-models-title/);
  assert.match(settingsPage, /focus\(\{ preventScroll: true \}\)/);
  assert.match(settingsPage, /data-settings-return-to-task/);

  const projectSettings = await readProjectFile('src/features/workbench/pages/ProjectSettingsPage.tsx');
  assert.match(projectSettings, /Project settings/);
  assert.match(projectSettings, /Workspace access/);
  assert.match(projectSettings, /developerMode &&/);
  assert.match(projectSettings, /Advanced project details/);
  assert.match(projectSettings, /ProjectArchiveDialog/);
  assert.match(projectSettings, /projectLocationLabel/);
  assert.match(projectSettings, />Location</);
  assert.doesNotMatch(projectSettings, /Typeless Project/);
  assert.doesNotMatch(projectSettings, /RunProviderSurface/);

  const runtimeStore = await readProjectFile('src/shared/waggle/runtime-store.ts');
  assert.doesNotMatch(runtimeStore, /client\.sdk\.projects\.filesystem\(projectId\)/);
  assert.doesNotMatch(runtimeStore, /resolveProjectLocations/);
  assert.match(runtimeStore, /findExistingLocalProject\(currentProjects, normalizedRootPath\)/);
};
