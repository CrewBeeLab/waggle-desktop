import {
  FolderKanban,
  LayoutDashboard,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavigationItem {
  id: string;
  icon: LucideIcon;
  label: string;
  path: string;
}

export const primaryNavigationItems: NavigationItem[] = [
  {
    id: 'workbench',
    icon: LayoutDashboard,
    label: 'Workbench',
    path: '/workbench/proj_1/session/sess_2/run/run_8A9B1',
  },
];

export const utilityNavigationItems: NavigationItem[] = [
  { id: 'projects', icon: FolderKanban, label: 'Switch Project', path: '/start' },
  { id: 'settings', icon: Settings, label: 'Settings', path: '/start' },
];
