import { create } from 'zustand';
import type { ModelCatalog, ModelConnectionsResponse, ModelProviderKind as RuntimeModelProviderKind } from '@crewbeelab/waggle-sdk/contracts';
import { defaultModelProviders, type ComposerModelSelection, type ModelProviderKind, type ModelProviderViewModel, type ModelRuntimeKind } from '@/features/models/model-provider-catalog';

export type InspectorTab =
  | 'details'
  | 'approval'
  | 'changes'
  | 'developer.providerSurface'
  | 'developer.boundary'
  | 'developer.activityLog'
  | 'developer.auditBundle'
  | 'developer.raw';
export type SidebarTab = 'sessions' | 'files' | 'changes' | 'doctor' | 'developer';
export type ReasoningEffort = 'auto' | 'low' | 'medium' | 'high';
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
}

export interface ComposerAgentSelection {
  agentId?: string;
  agentPackageId?: string;
  teamId?: string;
}

export interface LastWorkbenchSelection {
  projectId?: string;
  sessionId?: string;
  runId?: string;
}

export type SelectedObject =
  | { type: 'none' }
  | { type: 'project'; projectId: string }
  | { type: 'session'; projectId: string; sessionId: string }
  | { type: 'run'; projectId: string; sessionId: string; runId: string }
  | { type: 'toolCall'; projectId: string; sessionId: string; runId: string; toolCallId: string }
  | { type: 'confirmation'; projectId: string; sessionId: string; runId: string; confirmationId: string }
  | { type: 'boundary'; projectId: string; sessionId: string; runId: string; boundaryId: string }
  | { type: 'traceEvent'; projectId: string; sessionId: string; runId: string; eventId: string }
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
  modelSettingsOpen: boolean;
  sessionAction?: SessionActionRequest;
  selectedProjectId?: string;
  selectedSessionId?: string;
  selectedRunId?: string;
  selectedObject: SelectedObject;
  selectedToolDetail?: ToolInspectorSnapshot;
  modelProviders: ModelProviderViewModel[];
  selectedAgent: ComposerAgentSelection;
  selectedModel: ComposerModelSelection;
  reasoningEffort: ReasoningEffort;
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
  setModelSettingsOpen: (open: boolean) => void;
  setSessionAction: (action?: SessionActionRequest) => void;
  setProjectId: (id: string | undefined) => void;
  setSessionId: (id: string | undefined) => void;
  setRunId: (id: string | undefined) => void;
  setSelectedObject: (obj: SelectedObject) => void;
  setSelectedToolDetail: (detail: ToolInspectorSnapshot | undefined) => void;
  setSelectedAgent: (agent: ComposerAgentSelection) => void;
  setSelectedModel: (model: ComposerModelSelection) => void;
  setReasoningEffort: (effort: ReasoningEffort) => void;
  upsertModelProvider: (provider: ModelProviderViewModel) => void;
  refreshModelProvidersFromWaggleConfig: () => Promise<void>;
  refreshModelProvidersFromControlPlane: (catalog: ModelCatalog, connections: ModelConnectionsResponse) => void;
}

const developerModeStorageKey = 'waggle.desktop.developerMode';
const sidebarCollapsedStorageKey = 'waggle.desktop.sidebarCollapsed';
const modelPreferenceStorageKey = 'waggle.desktop.modelPreference';
const modelProvidersStorageKey = 'waggle.desktop.modelProviders';
const lastWorkbenchSelectionStorageKey = 'waggle.desktop.lastWorkbenchSelection';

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

const lastSelectionFromObject = (obj: SelectedObject): LastWorkbenchSelection | undefined => {
  if (obj.type === 'none') return undefined;
  if (obj.type === 'project' || obj.type === 'file') return { projectId: obj.projectId };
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

const runtimeKindFromConfig = (kind: string): ModelRuntimeKind => {
  if (kind === 'openai') return 'openai-responses';
  if (kind === 'anthropic') return 'anthropic-messages';
  if (kind === 'google') return 'google-generative-ai';
  if (kind === 'ollama') return 'ollama';
  if (kind === 'openai-responses' || kind === 'openai-chat-completions' || kind === 'anthropic-messages' || kind === 'google-generative-ai' || kind === 'google-vertex' || kind === 'bedrock-converse' || kind === 'openai-compatible' || kind === 'custom') return kind;
  return 'openai-compatible';
};

const displayKindForProvider = (providerId: string, runtimeKind: RuntimeModelProviderKind): ModelProviderKind => {
  if (providerId === 'openai') return 'openai';
  if (providerId === 'anthropic') return 'anthropic';
  if (providerId === 'google' || providerId === 'google-vertex') return 'google';
  if (providerId === 'openrouter') return 'openrouter';
  if (providerId === 'github-copilot') return 'github-copilot';
  if (runtimeKind === 'ollama') return 'ollama';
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
const initialSelectedModel = storedModelPreference.selectedModel?.providerId === 'control-plane-default'
  ? storedModelPreference.selectedModel
  : { providerId: 'control-plane-default', modelId: 'server-default', source: 'global' as const };
const initialReasoningEffort = storedModelPreference.reasoningEffort ?? 'auto';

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
  modelSettingsOpen: false,
  sessionAction: undefined,
  selectedProjectId: undefined,
  selectedSessionId: undefined,
  selectedRunId: undefined,
  selectedObject: { type: 'none' },
  selectedToolDetail: undefined,
  modelProviders: readModelProviders(),
  selectedAgent: {},
  selectedModel: initialSelectedModel,
  reasoningEffort: initialReasoningEffort,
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
  setPendingActionsOpen: (open) => set({ pendingActionsOpen: open }),
  setDiagnosticsOpen: (open) => set({ diagnosticsOpen: open }),
  setConnectControlPlaneOpen: (open) => set({ connectControlPlaneOpen: open }),
  setConnectProviderOpen: (open) => set({ connectProviderOpen: open }),
  setModelSettingsOpen: (open) => set({ modelSettingsOpen: open }),
  setSessionAction: (sessionAction) => set({ sessionAction }),
  setProjectId: (id) => set((state) => {
    const sameProject = Boolean(id && state.selectedProjectId === id);
    if (id) {
      persistLastWorkbenchSelection({ projectId: id, ...(sameProject ? { sessionId: state.selectedSessionId, runId: state.selectedRunId } : {}) });
    }
    return sameProject ? { selectedProjectId: id } : { selectedProjectId: id, selectedSessionId: undefined, selectedRunId: undefined };
  }),
  setSessionId: (id) => set((state) => {
    if (state.selectedProjectId && id) {
      persistLastWorkbenchSelection({ projectId: state.selectedProjectId, sessionId: id, runId: state.selectedRunId });
    }
    return { selectedSessionId: id };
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
    const selectedSessionId = selection?.sessionId
      ?? (obj.type === 'file' && sameProject ? state.selectedSessionId : undefined);
    const selectedRunId = selection?.runId
      ?? (obj.type === 'session' && sameProject && state.selectedSessionId === obj.sessionId
        ? state.selectedRunId
        : obj.type === 'file' && sameProject
          ? state.selectedRunId
          : undefined);
    if (selection?.projectId) persistLastWorkbenchSelection({
      projectId: selection.projectId,
      ...(selectedSessionId ? { sessionId: selectedSessionId } : {}),
      ...(selectedRunId ? { runId: selectedRunId } : {}),
    });
    return {
      selectedObject: obj,
      ...(selection ? {
        selectedProjectId: selection.projectId,
        selectedSessionId,
        selectedRunId,
      } : {}),
    };
  }),
  setSelectedToolDetail: (selectedToolDetail) => set({ selectedToolDetail }),
  setSelectedAgent: (selectedAgent) => set({ selectedAgent }),
  setSelectedModel: (selectedModel) => set((state) => {
    persistModelPreference(selectedModel, state.reasoningEffort);
    return { selectedModel };
  }),
  setReasoningEffort: (reasoningEffort) => set((state) => {
    persistModelPreference(state.selectedModel, reasoningEffort);
    return { reasoningEffort };
  }),
  upsertModelProvider: (provider) => set((state) => {
    const modelProviders = state.modelProviders.some((item) => item.id === provider.id)
      ? state.modelProviders.map((item) => (item.id === provider.id ? provider : item))
      : [...state.modelProviders, provider];
    persistModelProviders(modelProviders);
    return { modelProviders };
  }),
  refreshModelProvidersFromWaggleConfig: async () => {
    if (!window.waggleDesktop) return;
    const waggleConfig = await window.waggleDesktop.waggleConfig.load();
    const configuredProviders: ModelProviderViewModel[] = waggleConfig.providers.map((provider) => ({
      id: provider.id,
      providerId: provider.id,
      name: provider.name,
      kind: providerKindFromConfig(provider.kind),
      runtimeKind: runtimeKindFromConfig(provider.kind),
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
    set((state) => ({
      modelProviders: [...defaultModelProviders, ...configuredProviders, ...state.modelProviders.filter((provider) => provider.source === 'server-catalog' || provider.source === 'server-connection')],
      ...(providerId && modelId && configuredProviders.some((provider) => provider.id === providerId && provider.models.some((model) => model.modelId === modelId))
        ? { selectedModel: { providerId, modelId, source: 'global' as const } }
        : { selectedModel: state.selectedModel }),
    }));
  },
  refreshModelProvidersFromControlPlane: (catalog, connections) => set((state) => {
    const localProviders = state.modelProviders.filter((provider) => provider.source === 'device');
    const connectedProviderIds = new Set(connections.modelConnections.filter((connection) => connection.status === 'active').map((connection) => connection.providerId));
    const catalogProviders: ModelProviderViewModel[] = catalog.providers.map((provider) => ({
      id: `catalog:${provider.id}`,
      providerId: provider.id,
      name: provider.displayName,
      kind: displayKindForProvider(provider.id, provider.kind),
      runtimeKind: provider.kind,
      source: 'server-catalog',
      catalogVersion: catalog.version,
      status: connectedProviderIds.has(provider.id) ? 'disabled' : 'missing_key',
      baseURL: provider.defaultBaseURL,
      credentialSource: 'control-plane',
      models: Object.entries(provider.models).map(([modelId, model]) => ({
        providerId: provider.id,
        modelId,
        displayName: model.name ?? modelId,
        supportsReasoning: model.supportsReasoning,
        supportsTools: model.supportsToolCalling,
        disabled: true,
        disabledReason: connectedProviderIds.has(provider.id) ? 'Use a configured connection for this provider.' : 'Connect this provider before using the model.',
      })),
    }));
    const serverConnections: ModelProviderViewModel[] = connections.modelConnections.map((connection) => ({
      id: `connection:${connection.id}`,
      providerId: connection.providerId,
      connectionId: connection.id,
      name: connection.displayName,
      kind: displayKindForProvider(connection.providerId, connection.providerKind),
      runtimeKind: connection.providerKind,
      source: 'server-connection',
      catalogVersion: connection.catalogVersion,
      status: connection.status === 'active' ? (connection.credential.type === 'none' ? 'local' : 'connected') : 'disabled',
      baseURL: connection.baseURL,
      credentialSource: 'control-plane',
      models: Object.entries(connection.models).map(([modelId, model]) => ({
        providerId: connection.providerId,
        modelId,
        displayName: model.name ?? modelId,
        supportsReasoning: model.supportsReasoning,
        supportsTools: model.supportsToolCalling,
        disabled: connection.status !== 'active',
        disabledReason: connection.status === 'active' ? undefined : 'This connection is disabled.',
      })),
    }));
    return { modelProviders: [...defaultModelProviders, ...localProviders, ...serverConnections, ...catalogProviders] };
  }),
}));
