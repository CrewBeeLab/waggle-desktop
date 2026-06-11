import { create } from 'zustand';

export type ActivityId = 'home' | 'sessions' | 'files' | 'teams';
export type InspectorTab = 'file' | 'diff' | 'approval' | 'evidence' | 'dev';
export type ReasoningEffort = 'auto' | 'low' | 'medium' | 'high';

export type ModelProviderKind = 'openai' | 'anthropic' | 'google' | 'openrouter' | 'github-copilot' | 'ollama' | 'openai-compatible';
export type ModelProviderStatus = 'connected' | 'missing_key' | 'invalid_key' | 'local' | 'disabled' | 'error';

export interface ModelViewModel {
  providerId: string;
  modelId: string;
  displayName: string;
  supportsReasoning?: boolean;
  supportsTools?: boolean;
  disabled?: boolean;
  disabledReason?: string;
}

export interface ModelProviderViewModel {
  id: string;
  name: string;
  kind: ModelProviderKind;
  status: ModelProviderStatus;
  baseURL?: string;
  keyFingerprint?: string;
  models: ModelViewModel[];
}

export interface ComposerAgentSelection {
  agentId: string;
  agentPackageId?: string;
  teamId?: string;
}

export interface ComposerModelSelection {
  providerId: string;
  modelId: string;
  source: 'session' | 'project' | 'global';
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
  activeSidebarTab: ActivityId;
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
  setActiveSidebarTab: (tab: ActivityId) => void;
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

const defaultModelProviders: ModelProviderViewModel[] = [
  {
    id: 'github-copilot',
    name: 'GitHub Copilot',
    kind: 'github-copilot',
    status: 'missing_key',
    models: [
      { providerId: 'github-copilot', modelId: 'gpt-5.5', displayName: 'GPT-5.5', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect provider to use this model.' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai',
    status: 'missing_key',
    baseURL: 'https://api.openai.com/v1',
    models: [
      { providerId: 'openai', modelId: 'gpt-5.5', displayName: 'GPT-5.5', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect OpenAI before sending tasks.' },
      { providerId: 'openai', modelId: 'gpt-5.5-mini', displayName: 'GPT-5.5 mini', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect OpenAI before sending tasks.' },
    ],
  },
  {
    id: 'google',
    name: 'Google',
    kind: 'google',
    status: 'missing_key',
    models: [
      { providerId: 'google', modelId: 'gemini-3.1-pro-preview', displayName: 'Gemini 3.1 Pro Preview', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect Google before sending tasks.' },
      { providerId: 'google', modelId: 'gemini-3.5-flash', displayName: 'Gemini 3.5 Flash', supportsReasoning: false, supportsTools: true, disabled: true, disabledReason: 'Connect Google before sending tasks.' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'anthropic',
    status: 'missing_key',
    models: [
      { providerId: 'anthropic', modelId: 'claude-sonnet', displayName: 'Claude Sonnet', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect Anthropic before sending tasks.' },
      { providerId: 'anthropic', modelId: 'claude-haiku', displayName: 'Claude Haiku', supportsReasoning: false, supportsTools: true, disabled: true, disabledReason: 'Connect Anthropic before sending tasks.' },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama',
    kind: 'ollama',
    status: 'local',
    baseURL: 'http://localhost:11434/v1',
    models: [
      { providerId: 'ollama', modelId: 'llama3.1', displayName: 'llama3.1', supportsReasoning: false, supportsTools: true },
    ],
  },
];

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

const storedModelPreference = readModelPreference();
const initialSelectedModel = storedModelPreference.selectedModel ?? { providerId: 'ollama', modelId: 'llama3.1', source: 'global' as const };
const initialReasoningEffort = storedModelPreference.reasoningEffort ?? 'auto';

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: false,
  inspectorCollapsed: false,
  developerMode: readDeveloperModePreference(),
  activeSidebarTab: 'sessions',
  activeInspectorTab: 'file',
  pendingActionsOpen: false,
  diagnosticsOpen: false,
  connectProviderOpen: false,
  modelSettingsOpen: false,
  selectedProjectId: undefined,
  selectedRunId: undefined,
  selectedObject: { type: 'none' },
  modelProviders: defaultModelProviders,
  selectedAgent: { agentId: 'coding-leader', agentPackageId: 'waggle.reference-client', teamId: 'crewbee-coding-team' },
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
  setActiveSidebarTab: (activeSidebarTab) => set({ activeSidebarTab }),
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
  upsertModelProvider: (provider) => set((state) => ({
    modelProviders: state.modelProviders.some((item) => item.id === provider.id)
      ? state.modelProviders.map((item) => (item.id === provider.id ? provider : item))
      : [...state.modelProviders, provider],
  })),
}));
