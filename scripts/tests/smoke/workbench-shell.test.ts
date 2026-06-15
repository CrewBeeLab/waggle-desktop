import assert from 'node:assert/strict';
import { readProjectFile } from '../helpers/project.ts';

export const verifyWorkbenchShellSmoke = async () => {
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
  assert.match(projectFilesPane, /archiveProjectSession/);
  assert.match(projectFilesPane, /Search files/);
  assert.match(projectFilesPane, /setActiveInspectorTab\(hasChange \? 'diff' : 'file'\)/);
  assert.doesNotMatch(projectFilesPane, /sessionStatusLabel/);
  assert.doesNotMatch(projectFilesPane, /sessionStatusDotClass/);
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
  assert.doesNotMatch(topCommandBar, /sessionStatusLabel/);
  assert.match(topCommandBar, /New Session/);
  assert.match(topCommandBar, /createProjectSession/);
  assert.match(topCommandBar, /updateProjectSessionTitle/);
  assert.match(topCommandBar, /Rename/);
  assert.match(topCommandBar, /Archive/);
  assert.doesNotMatch(topCommandBar, />\s*Close\s*</);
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
};
