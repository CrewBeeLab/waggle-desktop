import assert from 'node:assert/strict';
import { demoProviderAvailability, demoRunModelSurface, demoRunProviderSurface } from '../../../src/shared/fixtures/demo-workspace.ts';
import { extractPackageList, resolveAgentPackageIdForSession } from '../../../src/shared/waggle/runtime-projections.ts';
import { readProjectFile } from '../helpers/project.ts';

export const verifyRuntimeControlPlaneSmoke = async () => {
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
  const desktopApi = await readProjectFile('src/electron/shared/desktop-api.ts');
  const mainProcess = await readProjectFile('src/electron/main/index.ts');
  const preload = await readProjectFile('src/electron/preload/index.ts');
  const waggleModelConfigStore = await readProjectFile('src/electron/main/waggle-model-config-store.ts');
  const runtimeConnection = await readProjectFile('src/shared/waggle/runtime-connection.ts');
  const runtimeFixtures = await readProjectFile('src/shared/waggle/runtime-fixtures.ts');
  const runtimeModels = await readProjectFile('src/shared/waggle/runtime-models.ts');
  const runtimeProjections = await readProjectFile('src/shared/waggle/runtime-projections.ts');
  const runtimeArchitectureSource = [runtimeStore, runtimeConnection, runtimeFixtures, runtimeModels, runtimeProjections].join('\n');
  const demoWorkspace = await readProjectFile('src/shared/fixtures/demo-workspace.ts');

  assert.match(runtimeArchitectureSource, /templateId:\s*'desktop-default'/);
  assert.match(runtimeArchitectureSource, /filesystem:\s*normalizedRootPath/);
  assert.match(runtimeArchitectureSource, /policy:\s*{/);
  assert.doesNotMatch(runtimeStore, /sdk\.runs\.create\(/);
  assert.match(runtimeArchitectureSource, /refreshProjectSessions/);
  assert.match(runtimeArchitectureSource, /createProjectSession/);
  assert.match(runtimeArchitectureSource, /updateProjectSessionTitle/);
  assert.match(runtimeArchitectureSource, /sessions\.update/);
  assert.match(runtimeArchitectureSource, /projects\.getSession\(projectId, sessionId\)/);
  assert.match(runtimeArchitectureSource, /existingMetadata/);
  assert.doesNotMatch(runtimeArchitectureSource, /projects\.getSession\(projectId, sessionId\)\.catch/);
  assert.match(runtimeArchitectureSource, /createForSession/);
  assert.match(runtimeStore, /RuntimeCreateSessionRunRequest/);
  assert.match(runtimeStore, /agentId: options\.agentId/);
  assert.match(runtimeStore, /archiveSession/);
  assert.doesNotMatch(runtimeStore, /closeSession/);
  assert.match(runtimeArchitectureSource, /refreshProjectFiles/);
  assert.match(runtimeArchitectureSource, /refreshProjectChanges/);
  assert.match(runtimeArchitectureSource, /decidePendingAction/);
  assert.match(runtimeArchitectureSource, /modelRequest/);
  assert.match(runtimeArchitectureSource, /canStartRuns/);
  assert.match(runtimeArchitectureSource, /isRunnableAgentPackage/);
  assert.match(runtimeStore, /resolveAgentPackageIdForSession\(get\(\)\.agentPackages, options\?\.agentPackageId\)/);
  assert.match(runtimeArchitectureSource, /RunModelRequest/);
  assert.match(runtimeStore, /type:\s*'env_ref'/);
  assert.match(runtimeStore, /type:\s*'inline_api_key'/);
  assert.match(runtimeStore, /persist:\s*false/);
  assert.match(runtimeStore, /waggle_desktop_config/);
  assert.match(runtimeStore, /waggleConfig\.getAuthKey/);
  assert.match(desktopApi, /waggleConfig/);
  assert.match(preload, /waggleConfig:saveModelProvider/);
  assert.match(mainProcess, /WaggleModelConfigStore/);
  assert.match(waggleModelConfigStore, /\.config'.*'waggle'.*'config\.json'/s);
  assert.match(waggleModelConfigStore, /\.local'.*'share'.*'waggle'.*'auth\.json'/s);
  assert.match(waggleModelConfigStore, /Refusing to write raw API key into Waggle config/);
  assert.match(waggleModelConfigStore, /\{waggle_auth:\$\{providerId\}\}/);
  assert.match(waggleModelConfigStore, /\{env:\$\{request\.credential\.envKey\.trim\(\)\}\}/);
  assert.match(runtimeArchitectureSource, /toRunModelReasoningEffort/);
  assert.match(runtimeArchitectureSource, /controlPlaneUrlStorageKey/);
  assert.match(runtimeArchitectureSource, /defaultApiBaseUrl/);
  assert.match(runtimeArchitectureSource, /hasDesktopRuntime\(\) \? demoServer\.url : env\.VITE_WAGGLE_CONTROL_PLANE_URL \|\| demoServer\.url/);
  assert.match(runtimeArchitectureSource, /if \(hasDesktopRuntime\(\)\) return defaultApiBaseUrl/);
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
  assert.match(runtimeStore, /pendingActions:\s*\[\]/);
  assert.match(runtimeArchitectureSource, /Sending requires a live Waggle Control Plane connection/);
  assert.doesNotMatch(runtimeArchitectureSource, /return \{ runId: 'run_8A9B1', sessionId: 'sess_2' \}/);
  assert.match(runtimeArchitectureSource, /Waggle Desktop Direct Mode model selection/);
  assert.match(runtimeArchitectureSource, /A runnable AgentPackage-backed session is required before sending/);
  assert.match(runtimeArchitectureSource, /This session is archived or unavailable/);
  assert.match(runtimeStore, /projects\.getSession\(projectId, explicitSessionId\)/);
  assert.match(runtimeArchitectureSource, /reasoningEffort/);
  assert.match(runtimeArchitectureSource, /projects\.listSessions/);
  assert.match(runtimeArchitectureSource, /projects\.artifacts/);
  assert.match(runtimeArchitectureSource, /decideConfirmation/);
  assert.doesNotMatch(runtimeArchitectureSource, /extractFirstPackageId/);
  assert.doesNotMatch(runtimeArchitectureSource, /defaultAgentPackageId/);
  assert.doesNotMatch(runtimeArchitectureSource, /policyOverrides/);
  assert.doesNotMatch(runtimeArchitectureSource, /kind:\s*['"](?:coding_project|managed_project)/);
  assert.doesNotMatch(runtimeArchitectureSource, /source:\s*\{\s*type:/);

  const packages = extractPackageList({
    packages: [
      { packageId: 'docs.smoke', displayName: 'Docs Smoke' },
      { packageId: 'sample.assistant', displayName: 'Sample Assistant', defaultAgentId: 'default', agents: [{ agentId: 'default', runnable: { default: true, fromRunRequest: true } }] },
    ],
  });
  assert.equal(packages[0]?.canStartRuns, false);
  assert.equal(packages[1]?.canStartRuns, true);
  assert.equal(resolveAgentPackageIdForSession(packages), 'sample.assistant');
};
