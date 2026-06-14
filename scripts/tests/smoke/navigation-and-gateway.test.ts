import assert from 'node:assert/strict';
import { readProjectFile } from '../helpers/project.ts';

export const verifyNavigationAndGatewaySmoke = async () => {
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
};
