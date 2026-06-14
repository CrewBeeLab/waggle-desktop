import { create } from 'zustand';
import { defaultModelProviders, type ComposerModelSelection, type ModelProviderViewModel } from '@/features/models/model-provider-catalog';

export type InspectorTab = 'file' | 'diff' | 'approval' | 'activity' | 'scope' | 'trace' | 'evidence' | 'raw' | 'provider';
export type SidebarTab = 'sessions' | 'files' | 'changes';
export type ReasoningEffort = 'auto' | 'low' | 'medium' | 'high';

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
  selectedProjectId?: string;
  selectedSessionId?: string;
  selectedRunId?: string;
  selectedObject: SelectedObject;
  modelProviders: ModelProviderViewModel[];
  selectedAgent: ComposerAgentSelection;
  selectedModel: ComposerModelSelection;
  reasoningEffort: ReasoningEffort;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  toggleDeveloperMode: () => void;
  setDeveloperMode: (enabled: boolean) => void;
  setActiveInspectorTab: (tab: InspectorTab) => void;
  setActiveSidebarTab: (tab: SidebarTab) => void;
  setPendingActionsOpen: (open: boolean) => void;
  setDiagnosticsOpen: (open: boolean) => void;
  setConnectControlPlaneOpen: (open: boolean) => void;
  setConnectProviderOpen: (open: boolean) => void;
  setModelSettingsOpen: (open: boolean) => void;
  setProjectId: (id: string | undefined) => void;
  setSessionId: (id: string | undefined) => void;
  setRunId: (id: string | undefined) => void;
  setSelectedObject: (obj: SelectedObject) => void;
  setSelectedAgent: (agent: ComposerAgentSelection) => void;
  setSelectedModel: (model: ComposerModelSelection) => void;
  setReasoningEffort: (effort: ReasoningEffort) => void;
  upsertModelProvider: (provider: ModelProviderViewModel) => void;
}

const developerModeStorageKey = 'waggle.desktop.developerMode';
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
  try {
    const raw = globalThis.localStorage?.getItem(modelProvidersStorageKey);
    if (!raw) return defaultModelProviders;
    const parsed = JSON.parse(raw) as ModelProviderViewModel[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : defaultModelProviders;
  } catch (error) {
    console.debug('Unable to read model providers.', error);
    return defaultModelProviders;
  }
};

const persistModelProviders = (providers: ModelProviderViewModel[]) => {
  try {
    globalThis.localStorage?.setItem(modelProvidersStorageKey, JSON.stringify(providers));
  } catch (error) {
    console.debug('Unable to persist model providers.', error);
  }
};

const storedModelPreference = readModelPreference();
const initialSelectedModel = storedModelPreference.selectedModel ?? { providerId: 'ollama', modelId: 'llama3.1', source: 'global' as const };
const initialReasoningEffort = storedModelPreference.reasoningEffort ?? 'auto';

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: false,
  inspectorCollapsed: false,
  developerMode: readDeveloperModePreference(),
  activeInspectorTab: 'file',
  activeSidebarTab: 'sessions',
  pendingActionsOpen: false,
  diagnosticsOpen: false,
  connectControlPlaneOpen: false,
  connectProviderOpen: false,
  modelSettingsOpen: false,
  selectedProjectId: undefined,
  selectedSessionId: undefined,
  selectedRunId: undefined,
  selectedObject: { type: 'none' },
  modelProviders: readModelProviders(),
  selectedAgent: {},
  selectedModel: initialSelectedModel,
  reasoningEffort: initialReasoningEffort,
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  toggleInspector: () => set((state) => ({ inspectorCollapsed: !state.inspectorCollapsed })),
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
  setSelectedObject: (obj) => set(() => {
    const selection = lastSelectionFromObject(obj);
    if (selection?.projectId) persistLastWorkbenchSelection(selection);
    return {
      selectedObject: obj,
      ...(selection ? {
        selectedProjectId: selection.projectId,
        selectedSessionId: selection.sessionId,
        selectedRunId: selection.runId,
      } : {}),
    };
  }),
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
}));
