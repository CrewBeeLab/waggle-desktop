import type { ComposerModelSelection } from '@/features/models/model-provider-catalog';

export type ReasoningEffort = 'auto' | 'low' | 'medium' | 'high';

export interface ComposerAgentSelection {
  agentId?: string;
  agentPackageId?: string;
  teamId?: string;
}

export interface ComposerPreference {
  selectedAgent: ComposerAgentSelection;
  selectedModel: ComposerModelSelection;
  reasoningEffort: ReasoningEffort;
}

export interface ComposerPreferenceScope {
  authority: string;
  projectId: string;
  sessionId: string;
}

export interface StoredComposerPreferences {
  version: 1;
  defaults: ComposerPreference;
  sessions: Array<{ key: string; preference: ComposerPreference }>;
}

export const maxStoredSessionComposerPreferences = 100;

const validReasoningEfforts = new Set<ReasoningEffort>(['auto', 'low', 'medium', 'high']);
const validModelSources = new Set<ComposerModelSelection['source']>(['session', 'project', 'global']);
const nonEmptyString = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined;

export const defaultComposerPreference = (selectedModel: ComposerModelSelection = {
  providerId: 'control-plane-default',
  modelId: 'server-default',
  source: 'global',
}, reasoningEffort: ReasoningEffort = 'auto'): ComposerPreference => ({
  selectedAgent: {},
  selectedModel,
  reasoningEffort,
});

const normalizeAgent = (value: unknown): ComposerAgentSelection => {
  if (!value || typeof value !== 'object') return {};
  const record = value as Record<string, unknown>;
  return {
    ...(nonEmptyString(record.agentId) ? { agentId: nonEmptyString(record.agentId) } : {}),
    ...(nonEmptyString(record.agentPackageId) ? { agentPackageId: nonEmptyString(record.agentPackageId) } : {}),
    ...(nonEmptyString(record.teamId) ? { teamId: nonEmptyString(record.teamId) } : {}),
  };
};

const normalizeModel = (value: unknown, fallback: ComposerModelSelection): ComposerModelSelection => {
  if (!value || typeof value !== 'object') return fallback;
  const record = value as Record<string, unknown>;
  const providerId = nonEmptyString(record.providerId);
  const modelId = nonEmptyString(record.modelId);
  const source = validModelSources.has(record.source as ComposerModelSelection['source'])
    ? record.source as ComposerModelSelection['source']
    : fallback.source;
  return providerId && modelId ? { providerId, modelId, source } : fallback;
};

const normalizePreference = (value: unknown, fallback: ComposerPreference): ComposerPreference => {
  if (!value || typeof value !== 'object') return fallback;
  const record = value as Record<string, unknown>;
  return {
    selectedAgent: normalizeAgent(record.selectedAgent),
    selectedModel: normalizeModel(record.selectedModel, fallback.selectedModel),
    reasoningEffort: validReasoningEfforts.has(record.reasoningEffort as ReasoningEffort)
      ? record.reasoningEffort as ReasoningEffort
      : fallback.reasoningEffort,
  };
};

export const parseStoredComposerPreferences = (
  value: unknown,
  fallback: ComposerPreference,
): StoredComposerPreferences => {
  if (!value || typeof value !== 'object') return { version: 1, defaults: fallback, sessions: [] };
  const record = value as Record<string, unknown>;
  const defaults = normalizePreference(record.defaults, fallback);
  const seen = new Set<string>();
  const sessions = Array.isArray(record.sessions) ? record.sessions.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const entry = item as Record<string, unknown>;
    const key = nonEmptyString(entry.key);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ key, preference: normalizePreference(entry.preference, defaults) }];
  }).slice(0, maxStoredSessionComposerPreferences) : [];
  return { version: 1, defaults, sessions };
};

export const composerPreferenceScopeKey = (scope: ComposerPreferenceScope) => JSON.stringify([
  scope.authority.trim().replace(/\/$/, ''),
  scope.projectId,
  scope.sessionId,
]);

export const activateComposerPreference = (
  stored: StoredComposerPreferences,
  scope?: ComposerPreferenceScope,
): { stored: StoredComposerPreferences; preference: ComposerPreference } => {
  if (!scope) return { stored, preference: stored.defaults };
  const key = composerPreferenceScopeKey(scope);
  const existing = stored.sessions.find((entry) => entry.key === key);
  const preference = existing?.preference ?? stored.defaults;
  const sessions = [{ key, preference }, ...stored.sessions.filter((entry) => entry.key !== key)]
    .slice(0, maxStoredSessionComposerPreferences);
  return { stored: { ...stored, sessions }, preference };
};

export const updateComposerPreference = (
  stored: StoredComposerPreferences,
  scope: ComposerPreferenceScope | undefined,
  patch: Partial<ComposerPreference>,
): StoredComposerPreferences => {
  const active = activateComposerPreference(stored, scope);
  const preference = { ...active.preference, ...patch };
  if (!scope) return { ...active.stored, defaults: preference };
  const key = composerPreferenceScopeKey(scope);
  return {
    ...active.stored,
    sessions: [{ key, preference }, ...active.stored.sessions.filter((entry) => entry.key !== key)]
      .slice(0, maxStoredSessionComposerPreferences),
  };
};
