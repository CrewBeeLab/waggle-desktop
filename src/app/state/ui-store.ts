import { create } from 'zustand';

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
  activeSidebarTab: 'sessions' | 'files' | 'changes';
  pendingActionsOpen: boolean;
  diagnosticsOpen: boolean;
  selectedProjectId?: string;
  selectedRunId?: string;
  selectedObject: SelectedObject;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  toggleDeveloperMode: () => void;
  setDeveloperMode: (enabled: boolean) => void;
  setActiveSidebarTab: (tab: UIState['activeSidebarTab']) => void;
  setPendingActionsOpen: (open: boolean) => void;
  setDiagnosticsOpen: (open: boolean) => void;
  setProjectId: (id: string | undefined) => void;
  setRunId: (id: string | undefined) => void;
  setSelectedObject: (obj: SelectedObject) => void;
}

const developerModeStorageKey = 'waggle.desktop.developerMode';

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

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: false,
  inspectorCollapsed: false,
  developerMode: readDeveloperModePreference(),
  activeSidebarTab: 'sessions',
  pendingActionsOpen: false,
  diagnosticsOpen: false,
  selectedProjectId: undefined,
  selectedRunId: undefined,
  selectedObject: { type: 'none' },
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
  setPendingActionsOpen: (open) => set({ pendingActionsOpen: open }),
  setDiagnosticsOpen: (open) => set({ diagnosticsOpen: open }),
  setProjectId: (id) => set({ selectedProjectId: id }),
  setRunId: (id) => set({ selectedRunId: id }),
  setSelectedObject: (obj) => set({ selectedObject: obj }),
}));
