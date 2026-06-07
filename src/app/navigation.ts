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
    path: '/start',
  },
];

export const utilityNavigationItems: NavigationItem[] = [
  { id: 'projects', icon: FolderKanban, label: 'Switch Project', path: '/start' },
  { id: 'settings', icon: Settings, label: 'Settings', path: '/settings' },
];
