import { create } from 'zustand';
import { defaultModelProviders, type ComposerModelSelection, type ModelProviderViewModel } from '@/features/models/model-provider-catalog';

export type InspectorTab = 'file' | 'diff' | 'approval' | 'model' | 'evidence' | 'dev';
export type ReasoningEffort = 'auto' | 'low' | 'medium' | 'high';

export interface ComposerAgentSelection {
  agentId?: string;
  agentPackageId?: string;
  teamId?: string;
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
  pendingActionsOpen: boolean;
  diagnosticsOpen: boolean;
  connectProviderOpen: boolean;
  modelSettingsOpen: boolean;
  selectedProjectId?: string;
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
  setPendingActionsOpen: (open: boolean) => void;
  setDiagnosticsOpen: (open: boolean) => void;
  setConnectProviderOpen: (open: boolean) => void;
  setModelSettingsOpen: (open: boolean) => void;
  setProjectId: (id: string | undefined) => void;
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
  pendingActionsOpen: false,
  diagnosticsOpen: false,
  connectProviderOpen: false,
  modelSettingsOpen: false,
  selectedProjectId: undefined,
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
  setPendingActionsOpen: (open) => set({ pendingActionsOpen: open }),
  setDiagnosticsOpen: (open) => set({ diagnosticsOpen: open }),
  setConnectProviderOpen: (open) => set({ connectProviderOpen: open }),
  setModelSettingsOpen: (open) => set({ modelSettingsOpen: open }),
  setProjectId: (id) => set({ selectedProjectId: id }),
  setRunId: (id) => set({ selectedRunId: id }),
  setSelectedObject: (obj) => set({ selectedObject: obj }),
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
