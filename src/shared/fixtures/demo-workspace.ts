import type { ProviderAvailability, RunModelSurface, RunProviderSurface } from '@crewbeelab/waggle-sdk/contracts';

export const demoServer = {
  url: 'http://127.0.0.1:8080',
  status: 'connected',
  version: 'v1.0.0-rc.4',
  protocolVersion: 'v1',
};

export const demoProjects = [
  { id: 'proj_1', name: 'Reference Client Project', status: 'succeeded' },
  { id: 'proj_2', name: 'Onboarding Decision Space', status: 'failed' },
] as const;

export const demoRunContext = {
  projectId: 'proj_1',
  sessionId: 'sess_1',
  runId: 'run_8A9B1',
  packageRef: '@waggle/refactor-agent v1.2',
  boundaryId: 'boundary_8A9B',
};

export const demoSessions = [
  {
    id: 'sess_1',
    title: 'Refactor Authentication',
    status: 'done',
    updatedAt: '2 hrs ago',
    runPath: '/workbench/proj_1/session/sess_1/run/run_7F2C0',
  },
  {
    id: 'sess_2',
    title: 'Migrate to Fetch API',
    status: 'waiting',
    updatedAt: '1 ask',
    runPath: '/workbench/proj_1/session/sess_2/run/run_8A9B1',
  },
] as const;

export const demoFiles = [
  { id: 'src', label: 'src', path: 'src', depth: 0, kind: 'directory', expanded: true },
  { id: 'components', label: 'components', path: 'src/components', depth: 1, kind: 'directory', expanded: false },
  { id: 'middleware', label: 'middleware', path: 'src/middleware', depth: 1, kind: 'directory', expanded: true },
  { id: 'auth', label: 'auth.ts', path: 'src/middleware/auth.ts', depth: 2, kind: 'file', status: 'M' },
  { id: 'lib', label: 'lib', path: 'src/lib', depth: 1, kind: 'directory', expanded: false },
  { id: 'package', label: 'package.json', path: 'package.json', depth: 0, kind: 'file', status: 'G' },
] as const;

export const demoRunHistory = [
  { id: 'run_7F2C0', updatedAt: '2 hrs ago' },
  { id: 'run_6E1B9', updatedAt: '3 hrs ago' },
] as const;

export const demoPendingActions = [
  {
    id: 'ask_124',
    runId: 'run_8A9B1',
    sessionTitle: 'Migrate to Fetch API',
    title: 'workspace.patch requires confirmation',
    description: 'Modify src/middleware/auth.ts to replace node-fetch with the standard fetch API.',
    boundary: 'boundary_8A9B',
    requestedAt: 'now',
  },
] as const;

export const demoCompatibilityCapabilities = [
  {
    title: 'Event Stream (SSE)',
    description: 'Real-time run events delivery',
    status: 'ready',
  },
  {
    title: 'Confirmation Engine',
    description: 'Support for Permission Asks and Proposals',
    status: 'ready',
  },
  {
    title: 'ProjectTemplate Recipes',
    description: 'desktop-default and product-provider-default create typeless Project defaults',
    status: 'ready',
  },
  {
    title: 'Default Filesystem',
    description: 'Every Project resolves waggle.filesystem for scratch, artifact, patch, context, and evidence',
    status: 'ready',
  },
  {
    title: 'CapabilityBinding',
    description: 'Project differences are represented by bound capabilities instead of Project types',
    status: 'ready',
  },
  {
    title: 'ProviderAvailability',
    description: 'Candidate provider scope only; it never becomes a runtime tool allowlist',
    status: 'warning',
  },
  {
    title: 'RunProviderSurface',
    description: 'Run-scoped active provider capability snapshot used by boundary and Tool Proxy',
    status: 'warning',
  },
  {
    title: 'Isolated Sandbox',
    description: 'Run agents in isolated environments',
    status: 'unavailable',
  },
] as const;

export const demoProviderAvailability = [
  {
    id: 'availability_project_demo',
    providerInstallationId: 'install_waggle_builtin_demo',
    scope: { type: 'project', projectId: demoRunContext.projectId },
    allowedCapabilities: [
      'workspace.read',
      'workspace.search',
      'workspace.patch',
      'artifact.created',
      'evidence.ready',
    ],
    status: 'active',
    createdAt: 'fixture',
    updatedAt: 'fixture',
  },
] satisfies readonly ProviderAvailability[];

export const demoRunProviderSurface = {
  id: 'surface_8A9B',
  runId: demoRunContext.runId,
  projectId: demoRunContext.projectId,
  sessionId: demoRunContext.sessionId,
  agentPackageId: 'waggle.default-assistant',
  actorRef: 'desktop:user',
  providerInstallations: [
    {
      installationId: 'install_waggle_builtin_demo',
      providerId: 'waggle.builtin',
      providerVersion: '0.8.3',
      healthAtResolution: 'ok',
    },
  ],
  tools: [
    {
      toolName: 'workspace.read',
      providerId: 'waggle.filesystem',
      providerInstallationId: 'install_waggle_builtin_demo',
      inputSchemaHash: 'sha256:fixture-read-input',
      outputSchemaHash: 'sha256:fixture-read-output',
      effect: 'read',
      riskLevel: 'low',
      defaultDecision: 'allow',
      confirmationOwner: 'none',
      idempotencyRequired: false,
      agentCallable: true,
    },
    {
      toolName: 'workspace.patch',
      providerId: 'waggle.filesystem',
      providerInstallationId: 'install_waggle_builtin_demo',
      inputSchemaHash: 'sha256:fixture-patch-input',
      outputSchemaHash: 'sha256:fixture-patch-output',
      effect: 'write',
      riskLevel: 'medium',
      defaultDecision: 'ask',
      confirmationOwner: 'waggle',
      idempotencyRequired: true,
      agentCallable: true,
    },
  ],
  contexts: [
    {
      contextKey: 'workspace.project_tree',
      providerId: 'waggle.filesystem',
      providerInstallationId: 'install_waggle_builtin_demo',
      type: 'refs',
      outputSchemaHash: 'sha256:fixture-project-tree',
      maxItems: 200,
      freshness: 'run_start',
      redactionPolicyRef: 'waggle.default',
      evidencePolicy: 'store_summary_only',
    },
  ],
  callbacks: [
    {
      eventType: 'evidence.ready',
      providerId: 'waggle.builtin',
      providerInstallationId: 'install_waggle_builtin_demo',
      endpointRef: 'control-plane-outbox',
      delivery: 'outbox_retry',
      schemaHash: 'sha256:fixture-evidence-ready',
      idempotencyRequired: true,
    },
  ],
  confirmations: [],
  policyHash: 'sha256:fixture-policy',
  providerSchemaHash: 'sha256:fixture-provider-schema',
  resolvedAt: 'fixture',
  expiresAt: 'fixture',
  explain: [
    {
      code: 'provider_availability_is_candidate_only',
      level: 'info',
      message: 'ProviderAvailability is shown as a candidate scope; this RunProviderSurface is the active runtime capability snapshot.',
    },
    {
      code: 'direct_mode_waggle_confirmation',
      level: 'info',
      message: 'workspace.patch requires a Waggle Direct Mode ask before Tool Proxy can execute it.',
    },
  ],
} satisfies RunProviderSurface;

export const demoRunModelSurface = {
  id: 'model_surface_8A9B',
  runId: demoRunContext.runId,
  projectId: demoRunContext.projectId,
  sessionId: demoRunContext.sessionId,
  agentPackageId: 'waggle.default-assistant',
  actorRef: 'desktop:user',
  providerId: 'ollama',
  modelId: 'llama3.1',
  smallModelId: 'llama3.1',
  credentialSource: 'none',
  settings: {
    reasoningEffort: 'medium',
  },
  resolvedFrom: ['user_config', 'run_model_request'],
  policyHash: 'sha256:fixture-model-policy',
  modelSchemaHash: 'sha256:fixture-model-schema',
  resolvedAt: 'fixture',
  explain: [
    {
      decision: 'selected',
      source: 'run_model_request',
      message: 'Desktop selected an OpenCode-like provider/model pair; no raw model credential is present in renderer or evidence.',
    },
  ],
} satisfies RunModelSurface;
