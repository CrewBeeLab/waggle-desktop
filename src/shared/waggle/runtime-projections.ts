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
import { projectLocationFromSummary } from '@/shared/waggle/project-location';

export const toRunModelReasoningEffort = (effort?: CreateWorkbenchRunOptions['reasoningEffort']): NonNullable<RunModelRequest['settings']>['reasoningEffort'] | undefined => {
  if (!effort || effort === 'auto') return undefined;
  return effort;
};

export const createDesktopSessionId = () => `desktop_session_${Date.now().toString(36)}`;

export const isRunnableAgentPackage = (agentPackage: RuntimeAgentPackage | undefined) => Boolean(agentPackage?.canStartRuns);

export const terminalSessionStatusFromRunStatus = (status: unknown): RuntimeSession['status'] | undefined => {
  if (typeof status !== 'string') return undefined;
  const normalized = status.trim().toLowerCase();
  if (normalized === 'succeeded' || normalized === 'completed') return 'done';
  if (normalized === 'failed') return 'failed';
  if (normalized === 'cancelled' || normalized === 'canceled') return 'cancelled';
  if (normalized === 'expired' || normalized === 'timeout' || normalized === 'timed_out') return 'expired';
  return undefined;
};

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
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
  location: projectLocationFromSummary(project.workspaceSummary),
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
  if (normalized.includes('expire') || normalized.includes('timeout') || normalized.includes('timed_out')) return 'expired';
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

const runActivityTime = (run: Record<string, unknown>) => {
  const timestamps = ['updatedAt', 'completedAt', 'finishedAt', 'endedAt', 'startedAt', 'createdAt']
    .map((key) => Date.parse(jsonString(run[key])))
    .filter(Number.isFinite);
  return timestamps.length > 0 ? Math.max(...timestamps) : Number.NEGATIVE_INFINITY;
};

const extractLatestRunRecord = (value: unknown): Record<string, unknown> | undefined => {
  const runs = extractList(value, ['runs', 'items', 'agentRuns']).map(jsonRecord).filter((item): item is Record<string, unknown> => Boolean(item));
  return runs.reduce<Record<string, unknown> | undefined>((latest, run) => (
    !latest || runActivityTime(run) >= runActivityTime(latest) ? run : latest
  ), undefined);
};

export const extractLatestRunId = (value: unknown): string | undefined => {
  const latest = extractLatestRunRecord(value);
  return latest ? jsonString(latest.runId, jsonString(latest.id)) || undefined : undefined;
};

export const extractLatestRunStatus = (value: unknown): RuntimeSession['status'] | undefined => {
  const latest = extractLatestRunRecord(value);
  const status = latest ? jsonString(latest.status) : '';
  return status ? normalizeSessionStatus(status) : undefined;
};

export const extractLatestRunUpdatedAt = (value: unknown): string | undefined => {
  const latest = extractLatestRunRecord(value);
  if (!latest) return undefined;
  return ['updatedAt', 'completedAt', 'finishedAt', 'endedAt', 'startedAt', 'createdAt']
    .map((key) => jsonString(latest[key]))
    .find((timestamp) => Number.isFinite(Date.parse(timestamp)));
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
  const firstClause = normalized.split(/[。！？!?\n]|\.(?=\s|$)/)[0]?.trim() || normalized;
  const withoutCommandNoise = firstClause
    .replace(/^use the\s+/i, '')
    .replace(/\b(after|then)\b.+$/i, '')
    .replace(/\brun:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const title = withoutCommandNoise || firstClause;
  if (title.length <= 42) return title;
  const candidate = title.slice(0, 39).trimEnd();
  const wordBoundary = candidate.lastIndexOf(' ');
  const bounded = wordBoundary >= 24 ? candidate.slice(0, wordBoundary) : candidate;
  return `${bounded}...`;
};

const sessionTitle = (session: PublicProjectSessionView) => {
  const explicitTitle = jsonString(session.metadata?.title);
  if (explicitTitle) return cleanSessionTitle(explicitTitle);
  const messages = Array.isArray(session.metadata?.messages) ? session.metadata.messages : [];
  const firstUserMessage = messages
    .map(jsonRecord)
    .find((message) => message?.role === 'user' && typeof message.content === 'string' && message.content.trim());
  if (firstUserMessage && typeof firstUserMessage.content === 'string') {
    return titleFromFirstUserMessage(firstUserMessage.content);
  }
  return cleanSessionTitle(jsonString(session.metadata?.lastMessagePreview) || undefined);
};

export const mapSession = (
  session: PublicProjectSessionView,
  fallbackProjectId?: string,
  fallbackRunId?: string,
): RuntimeSession => ({
  id: session.sessionId || session.id,
  projectId: session.projectId ?? fallbackProjectId ?? 'project',
  title: sessionTitle(session),
  status: session.latestRunSummary
    ? normalizeSessionStatus(session.latestRunSummary.status)
    : normalizeSessionStatus(session.status),
  agentPackageId: session.packageRef.id,
  actorRef: session.actorUserId,
  pendingActions: session.latestRunSummary?.pendingConfirmationCount ?? 0,
  lastMessagePreview: jsonString(session.metadata?.lastMessagePreview) || undefined,
  updatedAt: session.latestRunSummary?.updatedAt ?? session.updatedAt,
  runId: session.latestRunSummary ? session.latestRunSummary.runId : fallbackRunId,
  origin: 'sdk',
});

export const mergeSessionRunState = (
  session: RuntimeSession,
  update: { runId?: string; status: RuntimeSession['status']; activeTaskStatus?: RuntimeSession['activeTaskStatus']; pendingActions?: number; updatedAt?: string },
): RuntimeSession => {
  const currentTime = Date.parse(session.updatedAt);
  const updateTime = update.updatedAt === undefined ? Number.NaN : Date.parse(update.updatedAt);
  const updateIsNotNewer = Number.isFinite(currentTime) && (!Number.isFinite(updateTime) || updateTime <= currentTime);
  const sameRun = update.runId === undefined || session.runId === undefined || update.runId === session.runId;
  const terminal = ['done', 'failed', 'cancelled', 'expired'].includes(session.status);

  if ((sameRun && terminal && updateIsNotNewer) || (!sameRun && updateIsNotNewer)) return session;
  return {
    ...session,
    ...update,
    pendingActions: update.pendingActions ?? session.pendingActions,
    updatedAt: update.updatedAt ?? session.updatedAt,
  };
};

const commonRootFileExtensions = new Set([
  'bash', 'c', 'cc', 'cjs', 'cpp', 'cs', 'css', 'csv', 'env', 'fish', 'go', 'gql', 'gradle', 'graphql',
  'h', 'hpp', 'htm', 'html', 'ini', 'java', 'js', 'json', 'jsonc', 'jsx', 'kt', 'kts', 'less', 'lock',
  'log', 'md', 'mjs', 'php', 'properties', 'proto', 'ps1', 'py', 'rb', 'rs', 'sass', 'scss', 'sh', 'sql',
  'svelte', 'swift', 'toml', 'ts', 'tsx', 'txt', 'vue', 'xml', 'yaml', 'yml', 'zsh',
]);

const looksLikeFilePath = (normalized: string) => {
  if (normalized.startsWith('http') || !/^[\w@./-]+\.[A-Za-z0-9]{1,12}$/.test(normalized)) return false;
  if (normalized.includes('/')) return true;
  const extension = normalized.slice(normalized.lastIndexOf('.') + 1).toLowerCase();
  return commonRootFileExtensions.has(extension);
};

export const collectPathCandidates = (value: unknown, results = new Set<string>()): Set<string> => {
  if (!value || results.size > 200) return results;
  if (typeof value === 'string') {
    const normalized = value.replace(/\\/g, '/').trim();
    if (looksLikeFilePath(normalized)) {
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

export interface RuntimeDiffReference {
  diffId: string;
  paths: string[];
  summary?: string;
}

export const collectDiffReferences = (value: unknown): RuntimeDiffReference[] => {
  const references = new Map<string, RuntimeDiffReference>();
  let visited = 0;
  const traversalPriority = (key: string) => {
    const normalized = key.toLowerCase();
    if (normalized === 'diffsnapshots') return 0;
    if (normalized === 'diff') return 1;
    if (normalized === 'confirmations') return 2;
    if (normalized === 'workspaceoperations') return 3;
    if (normalized === 'events' || normalized === 'trace') return 4;
    return 5;
  };
  const visit = (candidate: unknown) => {
    if (!candidate || visited >= 2_000) return;
    visited += 1;
    if (Array.isArray(candidate)) {
      for (const item of candidate) visit(item);
      return;
    }
    const record = jsonRecord(candidate);
    if (!record) return;
    const diffRef = jsonRecord(record.diffRef);
    const correlation = jsonRecord(record.correlation);
    const diffId = jsonString(record.diffId, jsonString(diffRef?.diffId, jsonString(correlation?.diffId)));
    if (diffId) {
      const paths = new Set(references.get(diffId)?.paths ?? []);
      const directPath = jsonString(record.path, jsonString(diffRef?.path));
      if (directPath) paths.add(directPath);
      if (Array.isArray(record.changedFiles)) {
        for (const changedFile of record.changedFiles) {
          const changedFileRecord = jsonRecord(changedFile);
          const path = jsonString(changedFileRecord?.path, jsonString(changedFile));
          if (path) paths.add(path);
        }
      }
      const previous = references.get(diffId);
      references.set(diffId, {
        diffId,
        paths: Array.from(paths),
        summary: jsonString(record.diffSummary, jsonString(record.summary, previous?.summary)) || undefined,
      });
    }
    const childEntries = Object.entries(record)
      .filter(([, child]) => typeof child === 'object')
      .sort(([left], [right]) => traversalPriority(left) - traversalPriority(right));
    for (const [, child] of childEntries) {
      visit(child);
    }
  };
  visit(value);
  return Array.from(references.values());
};

const jsonNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const diffTextFromRecord = (record: Record<string, unknown>) => {
  const direct = jsonString(record.patch, jsonString(record.unifiedDiff, jsonString(record.diff, jsonString(record.content))));
  if (direct) return direct;
  const before = jsonString(record.beforeContent, jsonString(record.before));
  const after = jsonString(record.afterContent, jsonString(record.after));
  if (!before && !after) return undefined;
  return [`--- before`, before || '(empty)', `+++ after`, after || '(empty)'].join('\n');
};

export const mapRunDiffFile = (runId: string, diffId: string, value: unknown, fallbackPath: string, summary?: string): RuntimeChange => {
  const root = jsonRecord(value) ?? {};
  const file = jsonRecord(root.file) ?? root;
  const path = jsonString(file.path, fallbackPath);
  const rawStatus = jsonString(file.status, 'modified').toLowerCase();
  const status: RuntimeChange['status'] = ['added', 'deleted', 'renamed', 'modified'].includes(rawStatus)
    ? rawStatus as RuntimeChange['status']
    : 'modified';
  const diff = diffTextFromRecord(file);
  const additions = jsonNumber(file.additions);
  const deletions = jsonNumber(file.deletions);
  return {
    id: `diff:${diffId}:${path}`,
    path,
    status,
    runId,
    summary: summary ?? `${status === 'modified' ? 'Modified' : status} ${path}.`,
    diffId,
    diffStatus: diff ? 'ready' : 'unavailable',
    ...(diff ? { diff } : { diffUnavailableReason: 'The Control Plane returned diff metadata without reviewable patch content for this file.' }),
    ...(additions === undefined ? {} : { additions }),
    ...(deletions === undefined ? {} : { deletions }),
    source: 'diff',
  };
};

export const createFileTree = (paths: readonly { path: string; kind?: 'file' | 'directory' | 'other'; status?: RuntimeFileNode['status']; source: RuntimeFileNode['source']; size?: number; modifiedAt?: string }[]): RuntimeFileNode[] => {
  const nodes = new Map<string, RuntimeFileNode>();
  for (const item of paths) {
    const normalized = item.path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
    const parts = normalized.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let current = '';
    parts.forEach((part, index) => {
      current = current ? `${current}/${part}` : part;
      const isFile = index === parts.length - 1 ? item.kind !== 'directory' : false;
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
        size: isFile ? item.size : existing?.size,
        modifiedAt: isFile ? item.modifiedAt : existing?.modifiedAt,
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
  const diff = jsonString(confirmation.diff, jsonString(confirmation.patch));
  const diffRef = jsonRecord(confirmation.diffRef);
  const diffId = jsonString(confirmation.diffId, jsonString(diffRef?.diffId));
  return {
    id: jsonString(confirmation.id, jsonString(confirmation.confirmationId, path)),
    path,
    status: 'pending',
    runId: jsonString(confirmation.runId) || undefined,
    summary: jsonString(confirmation.summary, jsonString(confirmation.requestedAction, 'A run action requires confirmation before it can continue.')),
    ...(diffId ? { diffId } : {}),
    ...(diff
      ? { diff, diffStatus: 'ready' as const }
      : diffId
        ? { diffStatus: 'idle' as const }
        : { diffStatus: 'unavailable' as const, diffUnavailableReason: 'No reviewable diff is linked to this confirmation yet.' }),
    source: 'confirmation',
  };
};

export const mapConfirmation = (confirmation: JsonObject): RuntimePendingAction => {
  const runId = jsonString(confirmation.runId, 'run');
  const toolCallId = jsonString(confirmation.toolCallId, jsonString(confirmation.id, 'confirmation'));
  const title = jsonString(confirmation.title, jsonString(confirmation.type, 'confirmation_required'));
  const summary = jsonString(confirmation.summary, jsonString(confirmation.requestedAction, 'A run action requires confirmation before it can continue.'));
  const toolName = jsonString(confirmation.toolName) || undefined;
  const target = jsonString(confirmation.path, jsonString(confirmation.filePath, jsonString(confirmation.target))) || undefined;
  const diffRef = jsonRecord(confirmation.diffRef);
  const diffId = jsonString(confirmation.diffId, jsonString(diffRef?.diffId)) || undefined;
  const requestedReview = jsonString(confirmation.requiredReview);
  const requiredReview = requestedReview === 'diff' || requestedReview === 'command' || requestedReview === 'file' || requestedReview === 'none'
    ? requestedReview
    : toolName?.toLowerCase().includes('shell')
      ? 'command'
      : 'diff';

  return {
    id: jsonString(confirmation.id, toolCallId),
    runId,
    sessionTitle: jsonString(confirmation.sessionTitle, 'Current Session'),
    title,
    description: summary,
    ...(toolName ? { toolName } : {}),
    ...(target ? { target } : {}),
    ...(diffId ? { diffId } : {}),
    requiredReview,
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
