import assert from 'node:assert/strict';
import { readProjectFile } from '../helpers/project.ts';

export const verifyNavigationAndGatewaySmoke = async () => {
  const appRoutes = await readProjectFile('src/app/App.tsx');
  assert.match(appRoutes, /HashRouter/);
  assert.match(appRoutes, /EmptyWorkbenchPage/);
  assert.match(appRoutes, /readLastWorkbenchSelection/);
  assert.match(appRoutes, /projects\.getSession/);
  assert.match(appRoutes, /path="session\/:sessionId"/);
  assert.match(appRoutes, /CompatibilityPage/);
  assert.match(appRoutes, /ProjectSettingsPage/);
  assert.match(appRoutes, /path="compatibility"/);
  assert.match(appRoutes, /path="settings" element=\{<ProjectSettingsPage \/>\}/);
  assert.doesNotMatch(appRoutes, /runs\.get/);
  assert.doesNotMatch(appRoutes, /BrowserRouter/);
  assert.doesNotMatch(appRoutes, /ProjectDashboardPage/);

  const gateway = await readProjectFile('src/features/projects/pages/GatewayPage.tsx');
  assert.match(gateway, /Waggle Desktop/);
  assert.match(gateway, /Connecting…/);
  assert.match(gateway, /Connected\. Your Control Plane URL is saved/);
  assert.match(gateway, /Not connected/);
  assert.match(gateway, /Connect first to open or create real Projects/);
  assert.match(gateway, /liveProjects/);
  assert.match(gateway, /Default Agent/);
  assert.match(gateway, /selected package and agent are reused for new Session runs/);
  assert.match(gateway, /selected machine folder as a process_local desktop workspace/);
  assert.match(gateway, /data-testid="gateway-scroll-container"/);
  assert.match(gateway, /h-full min-h-0 overflow-y-auto/);
  assert.match(gateway, /lg:grid-cols-\[360px_minmax\(0,1fr\)\]/);
  assert.match(gateway, /lg:min-h-\[500px\]/);
  assert.match(gateway, /lg:sticky lg:top-6/);
  assert.match(gateway, /Connect to load Projects/);
  assert.doesNotMatch(gateway, /h-full items-center justify-center/);
  assert.doesNotMatch(gateway, /session\/sess_2\/run\/run_8A9B1/);
  assert.doesNotMatch(gateway, /Fixture Project/);
  assert.doesNotMatch(gateway, /createWorkbenchRun/);

  const app = await readProjectFile('src/app/App.tsx');
  assert.match(app, /lastSelection\.projectId[\s\S]*setTargetPath\('\/start'\)/);
  assert.doesNotMatch(app, /runExists[\s\S]*session\/\$\{lastSelection\.sessionId\}\/run\/\$\{lastSelection\.runId\}/);
  assert.doesNotMatch(app, /sess_2\/run\/run_8A9B1/);

  const projectFilesPane = await readProjectFile('src/features/workbench/components/ProjectFilesPane.tsx');
  assert.match(projectFilesPane, /Project settings/);
  assert.match(projectFilesPane, /\/workbench\/\$\{projectId\}\/settings/);

  const settingsPage = await readProjectFile('src/features/settings/pages/SettingsPage.tsx');
  assert.match(settingsPage, /Open Compatibility Page/);
  assert.match(settingsPage, /to="\/compatibility"/);
  assert.match(settingsPage, /process_local means the current Control Plane or Desktop sidecar process/);
};
