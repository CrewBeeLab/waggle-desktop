import assert from 'node:assert/strict';
import { readProjectFile } from '../helpers/project.ts';

export const verifyInspectorAndModelSurfacesSmoke = async () => {
  const inspector = await readProjectFile('src/app/layout/ContextualInspector.tsx');
  const inspectorViewModel = await readProjectFile('src/app/layout/inspector-view-model.ts');
  assert.match(inspector, /Details/);
  assert.match(inspector, /Approval/);
  assert.match(inspector, /Changes/);
  assert.match(inspector, /Provider Surface/);
  assert.match(inspector, /Permissions & Scope/);
  assert.match(inspector, /Activity Log/);
  assert.match(inspector, /Audit Bundle/);
  assert.match(inspector, /Raw/);
  assert.match(inspector, /Developer audit/);
  assert.match(inspector, /runModelSurface/);
  assert.match(inspector, /runPermissionBoundary/);
  assert.match(inspector, /providerSurfaceExplain/);
  assert.match(inspector, /runModelSurfaceExplain/);
  assert.match(inspector, /waggle\.desktop\.auditBundle\.v1/);
  assert.match(inspector, /dialog\.saveFile/);
  assert.doesNotMatch(inspector, /id: 'dev'/);
  assert.match(inspector, /No RunPermissionBoundary public view is loaded/);
  assert.doesNotMatch(inspector, /id: 'model'/);
  assert.doesNotMatch(inspector, /label: 'Model'/);
  assert.doesNotMatch(inspector, /activeTab === 'model'/);
  assert.doesNotMatch(inspector, /Task Inspector/);
  assert.doesNotMatch(inspector, /Workspace/);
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
  assert.match(modelProviderControls, /OpenCode-like Waggle config/);
  assert.match(modelProviderControls, /run-scoped credentials/);
  assert.match(modelProviderControls, /Credential mode/);
  assert.match(modelProviderControls, /Local API key/);
  assert.match(modelProviderControls, /Env ref/);
  assert.match(modelProviderControls, /ZAI_API_KEY/);

  const modelProviderCatalog = await readProjectFile('src/features/models/model-provider-catalog.ts');
  assert.match(modelProviderCatalog, /defaultModelProviders/);
  assert.match(modelProviderCatalog, /formatSelectedModelLabel/);
  assert.match(modelProviderCatalog, /credentialEnvKey/);
  assert.match(modelProviderCatalog, /credentialSource/);
  assert.match(modelProviderCatalog, /credentialRef/);
  assert.match(modelProviderCatalog, /control-plane-default/);

  const composerSelectors = await readProjectFile('src/features/runs/components/ComposerSelectors.tsx');
  assert.match(composerSelectors, /Default assistant/);
  assert.match(composerSelectors, /serverDefaultAgentValue/);
  assert.match(composerSelectors, /ComposerPicker/);
  assert.match(composerSelectors, /group: agentPackage\.origin === 'sdk' \? 'Project'/);
  assert.match(composerSelectors, /agentPackageId:/);
  assert.match(composerSelectors, /canStartRuns/);
  assert.match(composerSelectors, /Not runnable/);
  assert.match(composerSelectors, /ReasoningEffort/);
  assert.match(composerSelectors, /ModelSelectorPopover/);
  assert.doesNotMatch(composerSelectors, /<select/);
  assert.doesNotMatch(composerSelectors, /Codebase Explorer/);
};
