import {
  demoCompatibilityCapabilities,
  demoFiles,
  demoPendingActions,
  demoProjects,
  demoRunContext,
  demoSessions,
} from '@/shared/fixtures/demo-workspace';
import type {
  RuntimeAgentPackage,
  RuntimeCapability,
  RuntimeChangesState,
  RuntimePendingAction,
  RuntimeProject,
  RuntimeProjectFilesState,
  RuntimeSession,
} from '@/shared/waggle/runtime-models';

export const fixtureDefaultAgentPackageId = 'waggle.default-assistant';

export const fixtureProjects = (): RuntimeProject[] => demoProjects.map((project) => ({
  id: project.id,
  name: project.name,
  status: project.status,
  origin: 'fixture',
}));

export const fixtureCapabilities = (): RuntimeCapability[] => demoCompatibilityCapabilities.map((capability) => ({ ...capability }));

export const fixturePendingActions = (): RuntimePendingAction[] => demoPendingActions.map((action) => ({ ...action, origin: 'fixture' }));

export const fixtureSessions = (): RuntimeSession[] => demoSessions.map((session) => ({
  id: session.id,
  projectId: demoRunContext.projectId,
  title: session.title,
  status: session.status === 'waiting' ? 'waiting_approval' : session.status,
  agentPackageId: demoRunContext.packageRef,
  actorRef: 'desktop:user',
  pendingActions: session.status === 'waiting' ? 1 : 0,
  lastMessagePreview: session.status === 'waiting' ? 'Review the pending file modification.' : 'Task completed.',
  updatedAt: session.updatedAt,
  runId: session.runPath.split('/run/').at(-1),
  origin: 'fixture',
}));

export const fixtureProjectFiles = (): RuntimeProjectFilesState => ({
  status: 'fixture',
  nodes: demoFiles.map((file) => ({ ...file, source: 'fixture' })),
  message: 'Demo file tree. Connect Control Plane to load SDK-backed project artifacts and evidence paths.',
});

export const fixtureProjectChanges = (): RuntimeChangesState => ({
  status: 'fixture',
  changes: [
    {
      id: 'fixture-change-auth',
      path: 'src/middleware/auth.ts',
      status: 'pending',
      runId: demoRunContext.runId,
      summary: 'Modify auth middleware to use the standard fetch API.',
      diff: `- import fetch from 'node-fetch';\n+ // Uses the runtime standard fetch API.`,
      source: 'fixture',
    },
  ],
  message: 'Demo change list. Live changes are derived from confirmations, tool calls, artifacts, and evidence.',
});

export const fixtureAgentPackages = (): RuntimeAgentPackage[] => [
  {
    id: fixtureDefaultAgentPackageId,
    displayName: 'Waggle Default Assistant',
    version: 'env',
    status: 'available',
    mission: 'Low-risk built-in package resolved by the Control Plane when Desktop uses the server default agent.',
    defaultAgentId: 'default',
    runnableAgentIds: ['default'],
    canStartRuns: true,
    origin: 'env',
  },
];
