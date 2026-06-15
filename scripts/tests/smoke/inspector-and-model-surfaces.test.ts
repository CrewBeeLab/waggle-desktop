import assert from 'node:assert/strict';
import { readProjectFile } from '../helpers/project.ts';

export const verifyInspectorAndModelSurfacesSmoke = async () => {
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
  assert.match(modelProviderControls, /API keys must be stored by Waggle backend configuration/);
  assert.match(modelProviderControls, /will not save API keys or provider definitions in renderer state/);
  assert.match(modelProviderControls, /Credential environment variable/);
  assert.match(modelProviderControls, /OPENAI_API_KEY/);

  const modelProviderCatalog = await readProjectFile('src/features/models/model-provider-catalog.ts');
  assert.match(modelProviderCatalog, /defaultModelProviders/);
  assert.match(modelProviderCatalog, /formatSelectedModelLabel/);
  assert.match(modelProviderCatalog, /credentialEnvKey/);
  assert.match(modelProviderCatalog, /control-plane-default/);

  const composerSelectors = await readProjectFile('src/features/runs/components/ComposerSelectors.tsx');
  assert.match(composerSelectors, /Default built-in agent/);
  assert.match(composerSelectors, /serverDefaultAgentValue/);
  assert.match(composerSelectors, /Project AgentPackages/);
  assert.match(composerSelectors, /agentPackageId:/);
  assert.match(composerSelectors, /canStartRuns/);
  assert.match(composerSelectors, /not runnable/);
  assert.match(composerSelectors, /ReasoningEffort/);
  assert.match(composerSelectors, /ModelSelectorPopover/);
  assert.doesNotMatch(composerSelectors, /Codebase Explorer/);
};
