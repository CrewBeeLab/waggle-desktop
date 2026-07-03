import type {
  ClientBootstrapResponse,
  ClientCompatibilityResponse,
  JsonObject,
  ProjectArtifactView,
  PublicProjectSessionView,
  PublicProjectView,
  RunModelRequest,
} from '@crewbeelab/waggle-sdk/contracts';
import type {
  CreateWorkbenchRunOptions,
  RuntimeAgentPackage,
  RuntimeCapability,
  RuntimeChange,
  RuntimeFileNode,
  RuntimePendingAction,
  RuntimeProject,
  RuntimeSession,
} from '@/shared/waggle/runtime-models';

export const toRunModelReasoningEffort = (effort?: CreateWorkbenchRunOptions['reasoningEffort']): NonNullable<RunModelRequest['settings']>['reasoningEffort'] | undefined => {
  if (!effort || effort === 'auto') return undefined;
  return effort;
};

export const createDesktopSessionId = () => `desktop_session_${Date.now().toString(36)}`;

export const isRunnableAgentPackage = (agentPackage: RuntimeAgentPackage | undefined) => Boolean(agentPackage?.canStartRuns);

export const resolveAgentPackageIdForSession = (agentPackages: RuntimeAgentPackage[], explicitAgentPackageId?: string) => {
  if (explicitAgentPackageId) return explicitAgentPackageId;
  const runnablePackages = agentPackages.filter(isRunnableAgentPackage);
  return runnablePackages.find((agentPackage) => agentPackage.id === 'waggle.default-assistant')?.id
    ?? runnablePackages.find((agentPackage) => agentPackage.id === 'sample.assistant')?.id
    ?? runnablePackages.find((agentPackage) => agentPackage.origin === 'sdk')?.id
    ?? runnablePackages[0]?.id;
};

export const mapProject = (project: PublicProjectView): RuntimeProject => ({
  id: project.projectId,
  name: project.displayName,
  status: project.status,
  origin: 'sdk',
});

export const jsonString = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

const capabilityStatus = (value: unknown, keywords: readonly string[]): 'ready' | 'warning' => {
  const serialized = JSON.stringify(value ?? {}).toLowerCase();
  return keywords.some((keyword) => serialized.includes(keyword.toLowerCase())) ? 'ready' : 'warning';
};

export const basenameFromPath = (value: string) => {
  const normalized = value.trim().replace(/[\\/]+$/, '');
  const parts = normalized.split(/[\\/]/).filter(Boolean);
  return parts.at(-1) || normalized || 'Local Project';
};

export const jsonRecord = (value: unknown): Record<string, unknown> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
};

export const extractPackageList = (value: unknown): RuntimeAgentPackage[] => {
  const record = jsonRecord(value);
  const list = Array.isArray(value)
    ? value
    : Array.isArray(record?.packages)
      ? record.packages
      : Array.isArray(record?.agentPackages)
        ? record.agentPackages
        : [];

  const packages: RuntimeAgentPackage[] = [];

  for (const item of list) {
    const packageRecord = jsonRecord(item);
    const id = jsonString(packageRecord?.packageId, jsonString(packageRecord?.id));
    if (!id) continue;

    const profile = jsonRecord(packageRecord?.profile);
    const agents = Array.isArray(packageRecord?.agents) ? packageRecord.agents : [];
    const defaultAgentId = jsonString(packageRecord?.defaultAgentId) || undefined;
    const runnableAgentIds = agents.flatMap((agent) => {
      const agentRecord = jsonRecord(agent);
      const runnable = jsonRecord(agentRecord?.runnable);
      const agentId = jsonString(agentRecord?.agentId, jsonString(agentRecord?.id));
      return agentId && (runnable?.default === true || runnable?.fromRunRequest === true) ? [agentId] : [];
    });
    packages.push({
      id,
      displayName: jsonString(packageRecord?.displayName, id),
      version: jsonString(packageRecord?.version) || undefined,
      status: jsonString(packageRecord?.status) || undefined,
      mission: jsonString(packageRecord?.mission, jsonString(profile?.mission)) || undefined,
      defaultAgentId,
      runnableAgentIds,
      canStartRuns: Boolean(defaultAgentId || runnableAgentIds.length > 0),
      origin: 'sdk',
    });
  }

  return packages;
};

const normalizeSessionStatus = (status: string): RuntimeSession['status'] => {
  const normalized = status.toLowerCase();
  if (normalized.includes('wait') || normalized.includes('confirm')) return 'waiting_approval';
  if (normalized.includes('run')) return 'running';
  if (normalized.includes('fail')) return 'failed';
  if (normalized.includes('cancel') || normalized.includes('close') || normalized.includes('archive')) return 'cancelled';
  if (normalized.includes('succeed') || normalized.includes('done') || normalized.includes('complete')) return 'done';
  if (normalized === 'active') return 'idle';
  return status || 'idle';
};

export const isOpenProjectSession = (session: { status?: unknown }) => {
  const normalized = String(session.status ?? '').toLowerCase();
  return !normalized.includes('close') && !normalized.includes('archive');
};

const extractList = (value: unknown, keys: readonly string[]): unknown[] => {
  if (Array.isArray(value)) return value;
  const record = jsonRecord(value);
  if (!record) return [];
  for (const key of keys) {
    const child = record[key];
    if (Array.isArray(child)) return child;
  }
  return [];
};

export const extractLatestRunId = (value: unknown): string | undefined => {
  const runs = extractList(value, ['runs', 'items', 'agentRuns']).map(jsonRecord).filter((item): item is Record<string, unknown> => Boolean(item));
  const latest = runs.at(-1);
  return latest ? jsonString(latest.runId, jsonString(latest.id)) || undefined : undefined;
};

const cleanSessionTitle = (title: string | undefined) => {
  const normalized = title?.replace(/\s+/g, ' ').trim();
  if (!normalized || /^[\d\W_]{1,3}$/.test(normalized)) return 'Untitled Session';
  return normalized.length > 80 ? `${normalized.slice(0, 77)}…` : normalized;
};

export const compareSessionsByRecentActivity = (left: Pick<RuntimeSession, 'updatedAt'>, right: Pick<RuntimeSession, 'updatedAt'>) => {
  const leftTime = new Date(left.updatedAt).getTime();
  const rightTime = new Date(right.updatedAt).getTime();
  return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
};

export const latestSessionForProject = (sessions: RuntimeSession[], projectId?: string) => sessions
  .filter((session) => !projectId || session.projectId === projectId)
  .slice()
  .sort(compareSessionsByRecentActivity)[0];

export const titleFromFirstUserMessage = (input: string) => {
  const normalized = input
    .replace(/\s+/g, ' ')
    .replace(/^@\S+\s+/, '')
    .replace(/^(please|pls|can you|could you|请|帮我|麻烦|帮忙)\s*/i, '')
    .trim();
  if (!normalized) return 'Untitled Session';
  if (/(^|\s)(sh|shell|bash)(\s|$)/i.test(normalized) && /(test|测试|verify|验证)/i.test(normalized)) {
    return /[\u4e00-\u9fff]/.test(normalized) ? '测试 sh 命令' : 'Test shell command';
  }
  const firstClause = normalized.split(/[。！？.!?\n]/)[0]?.trim() || normalized;
  const withoutCommandNoise = firstClause
    .replace(/^use the\s+/i, '')
    .replace(/\b(after|then)\b.+$/i, '')
    .replace(/\brun:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const title = withoutCommandNoise || firstClause;
  return title.length > 42 ? `${title.slice(0, 39)}...` : title;
};

export const mapSession = (session: PublicProjectSessionView, runId?: string, fallbackProjectId?: string): RuntimeSession => ({
  id: session.sessionId || session.id,
  projectId: session.projectId ?? fallbackProjectId ?? 'project',
  title: cleanSessionTitle(jsonString(session.metadata?.title) || undefined),
  status: normalizeSessionStatus(session.status),
  agentPackageId: session.packageRef.id,
  pendingActions: 0,
  lastMessagePreview: jsonString(session.metadata?.lastMessagePreview) || undefined,
  updatedAt: session.updatedAt,
  runId,
  origin: 'sdk',
});

export const collectPathCandidates = (value: unknown, results = new Set<string>()): Set<string> => {
  if (!value || results.size > 200) return results;
  if (typeof value === 'string') {
    const normalized = value.replace(/\\/g, '/').trim();
    if (/^[\w@./-]+\.[A-Za-z0-9]{1,12}$/.test(normalized) && !normalized.startsWith('http')) {
      results.add(normalized.replace(/^\.\//, ''));
    }
    return results;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectPathCandidates(item, results);
    return results;
  }
  const record = jsonRecord(value);
  if (!record) return results;
  for (const [key, child] of Object.entries(record)) {
    const normalizedKey = key.toLowerCase();
    if (['path', 'filepath', 'file', 'target', 'targetpath', 'artifactpath', 'diffpath'].includes(normalizedKey)) {
      collectPathCandidates(child, results);
    } else if (typeof child === 'object') {
      collectPathCandidates(child, results);
    }
  }
  return results;
};

export const createFileTree = (paths: readonly { path: string; status?: RuntimeFileNode['status']; source: RuntimeFileNode['source'] }[]): RuntimeFileNode[] => {
  const nodes = new Map<string, RuntimeFileNode>();
  for (const item of paths) {
    const normalized = item.path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
    const parts = normalized.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let current = '';
    parts.forEach((part, index) => {
      current = current ? `${current}/${part}` : part;
      const isFile = index === parts.length - 1;
      const existing = nodes.get(current);
      nodes.set(current, {
        id: current,
        label: part,
        path: current,
        depth: index,
        kind: isFile ? 'file' : 'directory',
        expanded: !isFile,
        status: isFile ? item.status : existing?.status,
        source: isFile ? item.source : existing?.source ?? item.source,
      });
    });
  }
  return Array.from(nodes.values()).sort((a, b) => a.path.localeCompare(b.path));
};

export const artifactToFilePath = (artifact: ProjectArtifactView): { path: string; status: RuntimeFileNode['status']; source: RuntimeFileNode['source'] } => ({
  path: artifact.path,
  status: 'G',
  source: 'artifact',
});

export const mapConfirmationToChange = (confirmation: JsonObject): RuntimeChange => {
  const paths = Array.from(collectPathCandidates(confirmation));
  const path = paths[0] ?? jsonString(confirmation.target, 'pending-change');
  const diff = jsonString(
    confirmation.diff,
    jsonString(confirmation.patch, path !== 'pending-change' ? `Review required for ${path}.` : undefined),
  );
  return {
    id: jsonString(confirmation.id, jsonString(confirmation.confirmationId, path)),
    path,
    status: 'pending',
    runId: jsonString(confirmation.runId) || undefined,
    summary: jsonString(confirmation.summary, jsonString(confirmation.requestedAction, 'A run action requires confirmation before it can continue.')),
    ...(diff ? { diff } : {}),
    source: 'confirmation',
  };
};

export const mapConfirmation = (confirmation: JsonObject): RuntimePendingAction => {
  const runId = jsonString(confirmation.runId, 'run');
  const toolCallId = jsonString(confirmation.toolCallId, jsonString(confirmation.id, 'confirmation'));
  const title = jsonString(confirmation.title, jsonString(confirmation.type, 'confirmation_required'));
  const summary = jsonString(confirmation.summary, jsonString(confirmation.requestedAction, 'A run action requires confirmation before it can continue.'));

  return {
    id: jsonString(confirmation.id, toolCallId),
    runId,
    sessionTitle: jsonString(confirmation.sessionTitle, 'Current Session'),
    title,
    description: summary,
    boundary: jsonString(confirmation.runPermissionBoundaryId, 'RunPermissionBoundary'),
    requestedAt: jsonString(confirmation.createdAt, 'now'),
    origin: 'sdk',
  };
};

export function capabilityFromBootstrap(bootstrap: ClientBootstrapResponse, compatibility?: ClientCompatibilityResponse): RuntimeCapability[] {
  const warnings = compatibility?.warnings ?? [];
  const capabilityRecord = jsonRecord(bootstrap.capabilities) ?? {};
  const compatibilityRecord = jsonRecord(compatibility?.compatibility) ?? {};
  const governanceSignal = { capabilities: capabilityRecord, compatibility: compatibilityRecord, storage: compatibility?.storage, runtime: compatibility?.runtime };

  return [
    {
      title: 'Event Stream (SSE)',
      description: 'Real-time run events delivery through Control Plane.',
      status: bootstrap.capabilities.eventStream === 'sse' ? 'ready' : 'warning',
    },
    {
      title: 'Confirmation Engine',
      description: 'Support for permission asks and product confirmation events.',
      status: bootstrap.capabilities.confirmation ? 'ready' : 'unavailable',
    },
    {
      title: 'RunPermissionBoundary Viewer',
      description: 'Public boundary view and permission explain helpers.',
      status: bootstrap.capabilities.permissionExplain ? 'ready' : 'warning',
    },
    {
      title: 'Runtime Doctor',
      description: warnings.length > 0 ? warnings.join(' · ') : 'Control Plane compatibility checks are available.',
      status: warnings.length > 0 ? 'warning' : 'ready',
    },
    {
      title: 'ProjectTemplate Recipes',
      description: 'desktop-default and product-provider-default create configuration recipes for typeless Projects.',
      status: capabilityStatus(governanceSignal, ['template', 'projecttemplate', 'desktop-default', 'product-provider-default']),
    },
    {
      title: 'Default Filesystem',
      description: 'Project file work is represented by waggle.filesystem bindings, not Project source types.',
      status: capabilityStatus(governanceSignal, ['filesystem', 'fileSystemBinding', 'waggle.filesystem', 'host_local', 'sandbox_virtual', 'process_local', 'managed_workspace', 'desktop_local']),
    },
    {
      title: 'CapabilityBinding',
      description: 'Project differences are resolved through bound capabilities and policies.',
      status: capabilityStatus(governanceSignal, ['capability', 'capabilityBinding', 'capabilities']),
    },
    {
      title: 'ProviderAvailability',
      description: 'Provider installations can be considered by ProviderResolver, but availability is not runtime permission.',
      status: capabilityStatus(governanceSignal, ['provideravailability', 'provider_availability', 'availability', 'provider']),
    },
    {
      title: 'RunProviderSurface',
      description: 'Run-scoped active Provider capability snapshot used by Tool Proxy, Context Packager, Callback Outbox, and ConfirmationBridge.',
      status: capabilityStatus(governanceSignal, ['runprovidersurface', 'provider_surface', 'surface', 'providerresolver']),
    },
    {
      title: 'Business Effect Evidence',
      description: 'BusinessEffectProposal, Product Confirmation, callback, and ProductCommit evidence pipeline.',
      status: capabilityStatus(governanceSignal, ['business', 'proposal', 'commit', 'callback']),
    },
  ];
}
