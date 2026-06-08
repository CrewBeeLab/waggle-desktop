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
    title: 'Provider Surface',
    description: 'ToolProvider, ContextProvider, CallbackProvider, and ConfirmationBridge are reported by Control Plane when enabled',
    status: 'warning',
  },
  {
    title: 'Isolated Sandbox',
    description: 'Run agents in isolated environments',
    status: 'unavailable',
  },
] as const;
