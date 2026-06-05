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
  pendingActionsOpen: boolean;
  diagnosticsOpen: boolean;
  selectedProjectId?: string;
  selectedRunId?: string;
  selectedObject: SelectedObject;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  setPendingActionsOpen: (open: boolean) => void;
  setDiagnosticsOpen: (open: boolean) => void;
  setProjectId: (id: string | undefined) => void;
  setRunId: (id: string | undefined) => void;
  setSelectedObject: (obj: SelectedObject) => void;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: false,
  inspectorCollapsed: false,
  pendingActionsOpen: false,
  diagnosticsOpen: false,
  selectedProjectId: undefined,
  selectedRunId: undefined,
  selectedObject: { type: 'none' },
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  toggleInspector: () => set((state) => ({ inspectorCollapsed: !state.inspectorCollapsed })),
  setPendingActionsOpen: (open) => set({ pendingActionsOpen: open }),
  setDiagnosticsOpen: (open) => set({ diagnosticsOpen: open }),
  setProjectId: (id) => set({ selectedProjectId: id }),
  setRunId: (id) => set({ selectedRunId: id }),
  setSelectedObject: (obj) => set({ selectedObject: obj }),
}));
