import { create } from 'zustand';
import type { ModelCatalog, ModelConnection, ModelConnectionsResponse, ProjectArtifactView, ToolFailure } from '@crewbeelab/waggle-sdk/contracts';
import {
  defaultModelProviders,
  mergeModelProviderSources,
  runtimeKindFromDeviceKind,
  type ComposerModelSelection,
  type ModelDiscoveryStatus,
  type ModelProviderViewModel,
} from '@/features/models/model-provider-catalog';
import {
  activateComposerPreference,
  defaultComposerPreference,
  parseStoredComposerPreferences,
  updateComposerPreference,
  type ComposerAgentSelection,
  type ComposerPreferenceScope,
  type ReasoningEffort,
  type StoredComposerPreferences,
} from '@/app/state/composer-preferences';

export type { ComposerAgentSelection, ReasoningEffort } from '@/app/state/composer-preferences';

export type InspectorTab =
  | 'details'
  | 'activity'
  | 'approval'
  | 'changes'
  | 'developer.providerSurface'
  | 'developer.boundary'
  | 'developer.activityLog'
  | 'developer.auditBundle'
  | 'developer.raw';
export type SidebarTab = 'sessions' | 'files' | 'changes' | 'artifacts' | 'doctor' | 'developer';
export interface SessionActionRequest {
  kind: 'rename' | 'archive';
  projectId: string;
  sessionId: string;
  title: string;
}

export interface ToolInspectorPreview {
  label?: string;
  content?: string;
  path?: string;
  lineCount?: number;
}

export interface ToolInspectorSnapshot {
  toolCallId: string;
  toolName: string;
  title: string;
  summary: string;
  target?: string;
  status: string;
  durationMs?: number;
  inputPreview?: ToolInspectorPreview;
  outputPreview?: ToolInspectorPreview;
  failure?: ToolFailure;
}

export interface LastWorkbenchSelection {
  projectId?: string;
  sessionId?: string;
  runId?: string;
}

export type TaskAttentionKind = 'approval' | 'completed' | 'failed' | 'stopped' | 'timed_out';
export const hasReadTerminalTaskAttention = (readIds: string[], runId?: string) => Boolean(
  runId && readIds.some((id) => id.startsWith(`${runId}:`) && !id.endsWith(':approval'))
);
export interface TaskAttentionItem {
  id: string;
  projectId: string;
  sessionId: string;
  runId: string;
  sessionTitle: string;
  kind: TaskAttentionKind;
  updatedAt: string;
}

export interface ModelDiscoveryClient {
  catalog: () => Promise<ModelCatalog>;
  connections: () => Promise<ModelConnectionsResponse>;
}

export type ServerModelConnectionDialogTarget =
  | { mode: 'create'; providerId?: string }
  | { mode: 'edit'; connection: ModelConnection };

export type DeviceModelProviderDialogTarget =
  | { mode: 'create' }
  | { mode: 'edit'; providerId: string };

export type SelectedObject =
  | { type: 'none' }
  | { type: 'project'; projectId: string }
  | { type: 'session'; projectId: string; sessionId: string }
  | { type: 'run'; projectId: string; sessionId: string; runId: string }
  | { type: 'toolCall'; projectId: string; sessionId: string; runId: string; toolCallId: string }
  | { type: 'confirmation'; projectId: string; sessionId: string; runId: string; confirmationId: string }
  | { type: 'boundary'; projectId: string; sessionId: string; runId: string; boundaryId: string }
  | { type: 'traceEvent'; projectId: string; sessionId: string; runId: string; eventId: string }
  | { type: 'artifact'; projectId: string; path: string; artifact?: ProjectArtifactView }
  | { type: 'file'; projectId: string; path: string };

interface UIState {
  sidebarCollapsed: boolean;
  inspectorCollapsed: boolean;
  developerMode: boolean;
  activeInspectorTab: InspectorTab;
  activeSidebarTab: SidebarTab;
  pendingActionsOpen: boolean;
  diagnosticsOpen: boolean;
  connectControlPlaneOpen: boolean;
  connectProviderOpen: boolean;
  deviceModelProviderTarget: DeviceModelProviderDialogTarget | null;
  serverModelConnectionTarget: ServerModelConnectionDialogTarget | null;
  modelSettingsOpen: boolean;
  sessionAction?: SessionActionRequest;
  selectedProjectId?: string;
  selectedSessionId?: string;
  selectedRunId?: string;
  selectedObject: SelectedObject;
  selectedToolDetail?: ToolInspectorSnapshot;
  taskAttentionItems: TaskAttentionItem[];
  taskAttentionReadIds: string[];
  taskAttentionNotice?: string;
  modelProviders: ModelProviderViewModel[];
  deviceModelProviders: ModelProviderViewModel[];
  serverModelCatalog?: ModelCatalog;
  serverModelConnections: ModelConnection[];
  modelDiscoveryStatus: ModelDiscoveryStatus;
  modelDiscoveryMessage?: string;
  selectedAgent: ComposerAgentSelection;
  selectedModel: ComposerModelSelection;
  reasoningEffort: ReasoningEffort;
  composerAuthority: string;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  setInspectorCollapsed: (collapsed: boolean) => void;
  toggleDeveloperMode: () => void;
  setDeveloperMode: (enabled: boolean) => void;
  setActiveInspectorTab: (tab: InspectorTab) => void;
  setActiveSidebarTab: (tab: SidebarTab) => void;
  setPendingActionsOpen: (open: boolean) => void;
  setDiagnosticsOpen: (open: boolean) => void;
  setConnectControlPlaneOpen: (open: boolean) => void;
  setConnectProviderOpen: (open: boolean) => void;
  setDeviceModelProviderTarget: (target: DeviceModelProviderDialogTarget | null) => void;
  setServerModelConnectionTarget: (target: ServerModelConnectionDialogTarget | null) => void;
  setModelSettingsOpen: (open: boolean) => void;
  setSessionAction: (action?: SessionActionRequest) => void;
  setProjectId: (id: string | undefined) => void;
  setSessionId: (id: string | undefined) => void;
  setRunId: (id: string | undefined) => void;
  setSelectedObject: (obj: SelectedObject) => void;
  setSelectedToolDetail: (detail: ToolInspectorSnapshot | undefined) => void;
  recordTaskAttention: (item: TaskAttentionItem) => void;
  dismissTaskAttention: (id: string) => void;
  markSessionAttentionRead: (sessionId: string) => void;
  setTaskAttentionNotice: (notice?: string) => void;
  setSelectedAgent: (agent: ComposerAgentSelection) => void;
  setSelectedModel: (model: ComposerModelSelection) => void;
  setDefaultModel: (model: ComposerModelSelection) => void;
  setReasoningEffort: (effort: ReasoningEffort) => void;
  setComposerAuthority: (authority: string) => void;
  upsertModelProvider: (provider: ModelProviderViewModel) => void;
  upsertServerModelConnection: (connection: ModelConnection) => void;
  refreshModelProvidersFromWaggleConfig: () => Promise<void>;
  refreshModelProvidersFromControlPlane: (client: ModelDiscoveryClient) => Promise<void>;
  markServerModelProvidersStale: (message?: string) => void;
}

const developerModeStorageKey = 'waggle.desktop.developerMode';
const sidebarCollapsedStorageKey = 'waggle.desktop.sidebarCollapsed';
const modelPreferenceStorageKey = 'waggle.desktop.modelPreference';
const composerPreferencesStorageKey = 'waggle.desktop.composerPreferences.v1';
const modelProvidersStorageKey = 'waggle.desktop.modelProviders';
const lastWorkbenchSelectionStorageKey = 'waggle.desktop.lastWorkbenchSelection';
const taskAttentionStorageKey = 'waggle.desktop.taskAttention';
const taskAttentionReadStorageKey = 'waggle.desktop.taskAttentionRead';
export const maxTaskAttentionItems = 50;
const maxTaskAttentionReadIds = 100;

const stringField = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

export const readLastWorkbenchSelection = (): LastWorkbenchSelection => {
  try {
    const raw = globalThis.localStorage?.getItem(lastWorkbenchSelectionStorageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      projectId: stringField(parsed.projectId),
      sessionId: stringField(parsed.sessionId),
      runId: stringField(parsed.runId),
    };
  } catch (error) {
    console.debug('Unable to read last workbench selection.', error);
    return {};
  }
};

const persistLastWorkbenchSelection = (selection: LastWorkbenchSelection) => {
  try {
    if (!selection.projectId) return;
    globalThis.localStorage?.setItem(lastWorkbenchSelectionStorageKey, JSON.stringify(selection));
  } catch (error) {
    console.debug('Unable to persist last workbench selection.', error);
  }
};

const readTaskAttentionItems = (): TaskAttentionItem[] => {
  try {
    const parsed = JSON.parse(globalThis.localStorage?.getItem(taskAttentionStorageKey) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is TaskAttentionItem => {
      if (!item || typeof item !== 'object') return false;
      const record = item as Record<string, unknown>;
      return ['id', 'projectId', 'sessionId', 'runId', 'sessionTitle', 'kind', 'updatedAt'].every((key) => typeof record[key] === 'string')
        && ['approval', 'completed', 'failed', 'stopped', 'timed_out'].includes(String(record.kind));
    }).slice(0, maxTaskAttentionItems);
  } catch {
    return [];
  }
};

const persistTaskAttentionItems = (items: TaskAttentionItem[]) => {
  try {
    globalThis.localStorage?.setItem(taskAttentionStorageKey, JSON.stringify(items));
  } catch {
    // Bounded non-sensitive attention metadata remains best effort.
  }
};

const readTaskAttentionReadIds = (): string[] => {
  try {
    const parsed = JSON.parse(globalThis.localStorage?.getItem(taskAttentionReadStorageKey) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, maxTaskAttentionReadIds) : [];
  } catch {
    return [];
  }
};

const persistTaskAttentionReadIds = (ids: string[]) => {
  try {
    globalThis.localStorage?.setItem(taskAttentionReadStorageKey, JSON.stringify(ids));
  } catch {
    // Bounded non-sensitive read markers remain best effort.
  }
};

const lastSelectionFromObject = (obj: SelectedObject): LastWorkbenchSelection | undefined => {
  if (obj.type === 'none') return undefined;
  if (obj.type === 'project' || obj.type === 'file' || obj.type === 'artifact') return { projectId: obj.projectId };
  if (obj.type === 'session') return { projectId: obj.projectId, sessionId: obj.sessionId };
  return { projectId: obj.projectId, sessionId: obj.sessionId, runId: obj.runId };
};

const readDeveloperModePreference = () => {
  try {
    return globalThis.localStorage?.getItem(developerModeStorageKey) === '1';
  } catch {
    return false;
  }
};

const persistDeveloperModePreference = (enabled: boolean) => {
  try {
    globalThis.localStorage?.setItem(developerModeStorageKey, enabled ? '1' : '0');
  } catch {
    // Preference persistence is best-effort; UI state still updates in memory.
  }
};

const readSidebarCollapsedPreference = () => {
  try {
    return globalThis.localStorage?.getItem(sidebarCollapsedStorageKey) === '1';
  } catch {
    return false;
  }
};

const persistSidebarCollapsedPreference = (collapsed: boolean) => {
  try {
    globalThis.localStorage?.setItem(sidebarCollapsedStorageKey, collapsed ? '1' : '0');
  } catch {
    // Layout preference persistence is best-effort; the current toggle still works.
  }
};

const readModelPreference = (): { selectedModel?: ComposerModelSelection; reasoningEffort?: ReasoningEffort } => {
  try {
    const raw = globalThis.localStorage?.getItem(modelPreferenceStorageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { selectedModel?: ComposerModelSelection; reasoningEffort?: ReasoningEffort };
    return parsed;
  } catch (error) {
    console.debug('Unable to read model preference.', error);
    return {};
  }
};

const persistModelPreference = (selectedModel: ComposerModelSelection, reasoningEffort: ReasoningEffort) => {
  try {
    globalThis.localStorage?.setItem(modelPreferenceStorageKey, JSON.stringify({ selectedModel, reasoningEffort }));
  } catch (error) {
    console.debug('Unable to persist model preference.', error);
  }
};

const readComposerPreferences = (fallback: ReturnType<typeof defaultComposerPreference>): StoredComposerPreferences => {
  try {
    const raw = globalThis.localStorage?.getItem(composerPreferencesStorageKey);
    return parseStoredComposerPreferences(raw ? JSON.parse(raw) : undefined, fallback);
  } catch {
    return parseStoredComposerPreferences(undefined, fallback);
  }
};

const persistComposerPreferences = (preferences: StoredComposerPreferences) => {
  try {
    globalThis.localStorage?.setItem(composerPreferencesStorageKey, JSON.stringify(preferences));
  } catch {
    // Bounded, non-sensitive composer choices remain best effort.
  }
};

const readModelProviders = (): ModelProviderViewModel[] => {
  return defaultModelProviders;
};

const providerStatusFromCredential = (source: string | undefined, keyFingerprint: string | undefined): ModelProviderViewModel['status'] => {
  if (source === 'none') return 'local';
  if (source === 'env') return 'connected';
  if (source === 'waggle_auth') return keyFingerprint ? 'connected' : 'missing_key';
  return 'missing_key';
};

const providerKindFromConfig = (kind: string): ModelProviderViewModel['kind'] => {
  if (kind === 'openai' || kind === 'anthropic' || kind === 'google' || kind === 'openrouter' || kind === 'github-copilot' || kind === 'ollama' || kind === 'openai-compatible') return kind;
  return 'openai-compatible';
};

const persistModelProviders = (_providers: ModelProviderViewModel[]) => {
  try {
    globalThis.localStorage?.removeItem(modelProvidersStorageKey);
  } catch (error) {
    console.debug('Unable to persist model providers.', error);
  }
};

const storedModelPreference = readModelPreference();
let hasExplicitModelPreference = Boolean(storedModelPreference.selectedModel);
const initialSelectedModel = storedModelPreference.selectedModel
  ?? { providerId: 'control-plane-default', modelId: 'server-default', source: 'global' as const };
const initialReasoningEffort = storedModelPreference.reasoningEffort ?? 'auto';
let storedComposerPreferences = readComposerPreferences(defaultComposerPreference(initialSelectedModel, initialReasoningEffort));

const composerScope = (state: Pick<UIState, 'composerAuthority' | 'selectedProjectId' | 'selectedSessionId'>): ComposerPreferenceScope | undefined => (
  state.selectedProjectId && state.selectedSessionId
    ? { authority: state.composerAuthority, projectId: state.selectedProjectId, sessionId: state.selectedSessionId }
    : undefined
);

const activateComposerScope = (scope?: ComposerPreferenceScope) => {
  const active = activateComposerPreference(storedComposerPreferences, scope);
  storedComposerPreferences = active.stored;
  persistComposerPreferences(storedComposerPreferences);
  return active.preference;
};

const updateActiveComposerPreference = (state: UIState, patch: Parameters<typeof updateComposerPreference>[2]) => {
  const scope = composerScope(state);
  storedComposerPreferences = updateComposerPreference(storedComposerPreferences, scope, patch);
  persistComposerPreferences(storedComposerPreferences);
  if (!scope) persistModelPreference(
    patch.selectedModel ?? state.selectedModel,
    patch.reasoningEffort ?? state.reasoningEffort,
  );
};

const errorStatus = (error: unknown) => typeof error === 'object' && error !== null && 'status' in error
  ? (error as { status?: unknown }).status
  : undefined;

const modelDiscoveryErrorMessage = (error: unknown) => error instanceof Error
  ? error.message
  : 'Unable to load models and connections from the Control Plane.';

const markServerRowsStale = (providers: ModelProviderViewModel[]) => providers.map((provider) => (
  provider.source === 'server-catalog' || provider.source === 'server-connection'
    ? { ...provider, stale: true }
    : provider
));

let modelDiscoveryRequestVersion = 0;

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: readSidebarCollapsedPreference(),
  inspectorCollapsed: true,
  developerMode: readDeveloperModePreference(),
  activeInspectorTab: 'details',
  activeSidebarTab: 'sessions',
  pendingActionsOpen: false,
  diagnosticsOpen: false,
  connectControlPlaneOpen: false,
  connectProviderOpen: false,
  deviceModelProviderTarget: null,
  serverModelConnectionTarget: null,
  modelSettingsOpen: false,
  sessionAction: undefined,
  selectedProjectId: undefined,
  selectedSessionId: undefined,
  selectedRunId: undefined,
  selectedObject: { type: 'none' },
  selectedToolDetail: undefined,
  taskAttentionItems: readTaskAttentionItems(),
  taskAttentionReadIds: readTaskAttentionReadIds(),
  taskAttentionNotice: undefined,
  modelProviders: readModelProviders(),
  deviceModelProviders: [],
  serverModelCatalog: undefined,
  serverModelConnections: [],
  modelDiscoveryStatus: 'idle',
  modelDiscoveryMessage: undefined,
  selectedAgent: storedComposerPreferences.defaults.selectedAgent,
  selectedModel: storedComposerPreferences.defaults.selectedModel,
  reasoningEffort: storedComposerPreferences.defaults.reasoningEffort,
  composerAuthority: 'unresolved',
  toggleSidebar: () => set((state) => {
    const sidebarCollapsed = !state.sidebarCollapsed;
    persistSidebarCollapsedPreference(sidebarCollapsed);
    return { sidebarCollapsed };
  }),
  toggleInspector: () => set((state) => ({ inspectorCollapsed: !state.inspectorCollapsed })),
  setInspectorCollapsed: (inspectorCollapsed) => set({ inspectorCollapsed }),
  toggleDeveloperMode: () => set((state) => {
    const developerMode = !state.developerMode;
    persistDeveloperModePreference(developerMode);
    return { developerMode };
  }),
  setDeveloperMode: (developerMode) => {
    persistDeveloperModePreference(developerMode);
    set({ developerMode });
  },
  setActiveInspectorTab: (activeInspectorTab) => set({ activeInspectorTab }),
  setActiveSidebarTab: (activeSidebarTab) => set({ activeSidebarTab }),
  setPendingActionsOpen: (open) => set({ pendingActionsOpen: open, ...(open ? { taskAttentionNotice: undefined } : {}) }),
  setDiagnosticsOpen: (open) => set({ diagnosticsOpen: open }),
  setConnectControlPlaneOpen: (open) => set({ connectControlPlaneOpen: open }),
  setConnectProviderOpen: (open) => set({
    connectProviderOpen: open,
    deviceModelProviderTarget: open ? { mode: 'create' } : null,
  }),
  setDeviceModelProviderTarget: (deviceModelProviderTarget) => set({
    deviceModelProviderTarget,
    connectProviderOpen: Boolean(deviceModelProviderTarget),
  }),
  setServerModelConnectionTarget: (serverModelConnectionTarget) => set({ serverModelConnectionTarget }),
  setModelSettingsOpen: (open) => set({ modelSettingsOpen: open }),
  setSessionAction: (sessionAction) => set({ sessionAction }),
  setProjectId: (id) => set((state) => {
    const sameProject = Boolean(id && state.selectedProjectId === id);
    if (id) {
      persistLastWorkbenchSelection({ projectId: id, ...(sameProject ? { sessionId: state.selectedSessionId, runId: state.selectedRunId } : {}) });
    }
    if (sameProject) return { selectedProjectId: id };
    const preference = activateComposerScope();
    return {
      selectedProjectId: id,
      selectedSessionId: undefined,
      selectedRunId: undefined,
      ...preference,
    };
  }),
  setSessionId: (id) => set((state) => {
    if (state.selectedProjectId && id) {
      persistLastWorkbenchSelection({ projectId: state.selectedProjectId, sessionId: id, runId: state.selectedRunId });
    }
    const preference = activateComposerScope(state.selectedProjectId && id
      ? { authority: state.composerAuthority, projectId: state.selectedProjectId, sessionId: id }
      : undefined);
    return { selectedSessionId: id, ...preference };
  }),
  setRunId: (id) => set((state) => {
    if (state.selectedProjectId && state.selectedSessionId && id) {
      persistLastWorkbenchSelection({ projectId: state.selectedProjectId, sessionId: state.selectedSessionId, runId: id });
    }
    return { selectedRunId: id };
  }),
  setSelectedObject: (obj) => set((state) => {
    const selection = lastSelectionFromObject(obj);
    const sameProject = Boolean(selection?.projectId && state.selectedProjectId === selection.projectId);
    const preservesTaskSelection = obj.type === 'file' || obj.type === 'artifact';
    const selectedSessionId = selection?.sessionId
      ?? (preservesTaskSelection && sameProject ? state.selectedSessionId : undefined);
    const selectedRunId = selection?.runId
      ?? (obj.type === 'session' && sameProject && state.selectedSessionId === obj.sessionId
        ? state.selectedRunId
        : preservesTaskSelection && sameProject
          ? state.selectedRunId
          : undefined);
    if (selection?.projectId) persistLastWorkbenchSelection({
      projectId: selection.projectId,
      ...(selectedSessionId ? { sessionId: selectedSessionId } : {}),
      ...(selectedRunId ? { runId: selectedRunId } : {}),
    });
    const preference = selection
      ? activateComposerScope(selectedSessionId
        ? { authority: state.composerAuthority, projectId: selection.projectId, sessionId: selectedSessionId }
        : undefined)
      : undefined;
    return {
      selectedObject: obj,
      ...(selection ? {
        selectedProjectId: selection.projectId,
        selectedSessionId,
        selectedRunId,
      } : {}),
      ...(preference ?? {}),
    };
  }),
  setSelectedToolDetail: (selectedToolDetail) => set({ selectedToolDetail }),
  recordTaskAttention: (item) => set((state) => {
    if (state.taskAttentionReadIds.includes(item.id)) return state;
    const taskAttentionItems = [item, ...state.taskAttentionItems.filter((existing) => existing.id !== item.id)]
      .slice(0, maxTaskAttentionItems);
    persistTaskAttentionItems(taskAttentionItems);
    return { taskAttentionItems };
  }),
  dismissTaskAttention: (id) => set((state) => {
    const taskAttentionItems = state.taskAttentionItems.filter((item) => item.id !== id);
    const taskAttentionReadIds = [id, ...state.taskAttentionReadIds.filter((existing) => existing !== id)].slice(0, maxTaskAttentionReadIds);
    persistTaskAttentionItems(taskAttentionItems);
    persistTaskAttentionReadIds(taskAttentionReadIds);
    return { taskAttentionItems, taskAttentionReadIds };
  }),
  markSessionAttentionRead: (sessionId) => set((state) => {
    const readItems = state.taskAttentionItems.filter((item) => item.sessionId === sessionId);
    const taskAttentionItems = state.taskAttentionItems.filter((item) => item.sessionId !== sessionId);
    if (taskAttentionItems.length === state.taskAttentionItems.length) return state;
    const readIds = new Set(readItems.map((item) => item.id));
    const taskAttentionReadIds = [...readIds, ...state.taskAttentionReadIds.filter((id) => !readIds.has(id))].slice(0, maxTaskAttentionReadIds);
    persistTaskAttentionItems(taskAttentionItems);
    persistTaskAttentionReadIds(taskAttentionReadIds);
    return { taskAttentionItems, taskAttentionReadIds };
  }),
  setTaskAttentionNotice: (taskAttentionNotice) => set({ taskAttentionNotice }),
  setSelectedAgent: (selectedAgent) => set((state) => {
    updateActiveComposerPreference(state, { selectedAgent });
    return { selectedAgent };
  }),
  setSelectedModel: (selectedModel) => set((state) => {
    hasExplicitModelPreference = true;
    updateActiveComposerPreference(state, { selectedModel });
    return { selectedModel };
  }),
  setDefaultModel: (selectedModel) => set((state) => {
    hasExplicitModelPreference = true;
    storedComposerPreferences = updateComposerPreference(storedComposerPreferences, undefined, { selectedModel });
    persistComposerPreferences(storedComposerPreferences);
    persistModelPreference(selectedModel, storedComposerPreferences.defaults.reasoningEffort);
    return state.selectedSessionId ? {} : { selectedModel };
  }),
  setReasoningEffort: (reasoningEffort) => set((state) => {
    updateActiveComposerPreference(state, { reasoningEffort });
    return { reasoningEffort };
  }),
  setComposerAuthority: (composerAuthority) => set((state) => {
    const normalizedAuthority = composerAuthority.trim().replace(/\/$/, '') || 'unresolved';
    if (normalizedAuthority === state.composerAuthority) return {};
    const preference = activateComposerScope(state.selectedProjectId && state.selectedSessionId
      ? { authority: normalizedAuthority, projectId: state.selectedProjectId, sessionId: state.selectedSessionId }
      : undefined);
    return { composerAuthority: normalizedAuthority, ...preference };
  }),
  upsertModelProvider: (provider) => set((state) => {
    const deviceModelProviders = state.deviceModelProviders.some((item) => item.id === provider.id)
      ? state.deviceModelProviders.map((item) => (item.id === provider.id ? provider : item))
      : [...state.deviceModelProviders, provider];
    const modelProviders = mergeModelProviderSources(deviceModelProviders, state.serverModelCatalog, state.serverModelConnections);
    persistModelProviders(modelProviders);
    return { deviceModelProviders, modelProviders };
  }),
  upsertServerModelConnection: (connection) => set((state) => {
    const serverModelConnections = state.serverModelConnections.some((item) => item.id === connection.id)
      ? state.serverModelConnections.map((item) => (item.id === connection.id ? connection : item))
      : [...state.serverModelConnections, connection];
    return {
      serverModelConnections,
      modelProviders: mergeModelProviderSources(state.deviceModelProviders, state.serverModelCatalog, serverModelConnections),
    };
  }),
  refreshModelProvidersFromWaggleConfig: async () => {
    if (!window.waggleDesktop) return;
    const waggleConfig = await window.waggleDesktop.waggleConfig.load();
    const configuredProviders: ModelProviderViewModel[] = waggleConfig.providers.map((provider) => ({
      id: provider.id,
      providerId: provider.id,
      name: provider.name,
      kind: providerKindFromConfig(provider.kind),
      runtimeKind: runtimeKindFromDeviceKind(provider.kind),
      source: 'device' as const,
      status: providerStatusFromCredential(provider.credentialSource, provider.keyFingerprint),
      baseURL: provider.baseURL,
      credentialEnvKey: provider.credentialSource === 'env' ? provider.keyFingerprint : undefined,
      credentialSource: provider.credentialSource,
      credentialRef: provider.credentialRef,
      keyFingerprint: provider.keyFingerprint,
      models: provider.models.map((model) => ({
        providerId: provider.id,
        modelId: model.modelId,
        displayName: model.name ?? model.modelId,
        supportsReasoning: true,
        supportsTools: true,
      })),
    })).filter((provider) => provider.models.length > 0);

    const configuredModel = waggleConfig.model?.includes('/') ? waggleConfig.model : undefined;
    const [providerId, modelId] = configuredModel?.split('/') ?? [];
    set((state) => {
      const configuredSelectionExists = Boolean(providerId && modelId && configuredProviders.some((provider) => (
        provider.id === providerId && provider.models.some((model) => model.modelId === modelId)
      )));
      const selectedDeviceModelStillExists = configuredProviders.some((provider) => (
        provider.id === state.selectedModel.providerId && provider.models.some((model) => model.modelId === state.selectedModel.modelId)
      ));
      const selectedServerRow = state.selectedModel.providerId.startsWith('connection:') || state.selectedModel.providerId.startsWith('catalog:');
      const shouldAdoptConfiguredSelection = hasExplicitModelPreference
        && configuredSelectionExists
        && !selectedServerRow
        && (state.selectedModel.providerId === 'control-plane-default' || !selectedDeviceModelStillExists);
      const configuredSelection = shouldAdoptConfiguredSelection
        ? { providerId: providerId!, modelId: modelId!, source: 'global' as const }
        : undefined;
      if (configuredSelection && !state.selectedSessionId) {
        storedComposerPreferences = updateComposerPreference(storedComposerPreferences, undefined, { selectedModel: configuredSelection });
        persistComposerPreferences(storedComposerPreferences);
        persistModelPreference(configuredSelection, storedComposerPreferences.defaults.reasoningEffort);
      }
      return {
        deviceModelProviders: configuredProviders,
        modelProviders: mergeModelProviderSources(configuredProviders, state.serverModelCatalog, state.serverModelConnections),
        selectedModel: configuredSelection && !state.selectedSessionId
          ? configuredSelection
          : state.selectedModel,
      };
    });
  },
  refreshModelProvidersFromControlPlane: async (client) => {
    const requestVersion = ++modelDiscoveryRequestVersion;
    set({ modelDiscoveryStatus: 'loading', modelDiscoveryMessage: undefined });
    try {
      const [catalog, connections] = await Promise.all([
        client.catalog(),
        client.connections(),
      ]);
      if (requestVersion !== modelDiscoveryRequestVersion) return;
      set((state) => ({
        serverModelCatalog: catalog,
        serverModelConnections: [...connections.modelConnections],
        modelProviders: mergeModelProviderSources(state.deviceModelProviders, catalog, connections.modelConnections),
        selectedModel: hasExplicitModelPreference
          ? state.selectedModel
          : { providerId: 'control-plane-default', modelId: 'server-default', source: 'global' as const },
        modelDiscoveryStatus: 'ready',
        modelDiscoveryMessage: undefined,
      }));
    } catch (error) {
      if (requestVersion !== modelDiscoveryRequestVersion) return;
      if (errorStatus(error) === 404) {
        set((state) => ({
          serverModelCatalog: undefined,
          serverModelConnections: [],
          modelProviders: mergeModelProviderSources(state.deviceModelProviders),
          modelDiscoveryStatus: 'unsupported',
          modelDiscoveryMessage: undefined,
        }));
        return;
      }
      set((state) => ({
        modelProviders: markServerRowsStale(state.modelProviders),
        modelDiscoveryStatus: state.serverModelCatalog || state.serverModelConnections.length > 0 ? 'stale' : 'error',
        modelDiscoveryMessage: modelDiscoveryErrorMessage(error),
      }));
    }
  },
  markServerModelProvidersStale: (message) => {
    modelDiscoveryRequestVersion += 1;
    set((state) => {
      if (!state.serverModelCatalog && state.serverModelConnections.length === 0) return {};
      return {
        modelProviders: markServerRowsStale(state.modelProviders),
        modelDiscoveryStatus: 'stale',
        modelDiscoveryMessage: message ?? 'Reconnect to refresh server models and connections.',
      };
    });
  },
}));
