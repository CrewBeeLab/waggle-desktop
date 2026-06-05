import {
  Activity,
  Hexagon,
  LayoutDashboard,
  Settings,
  ShieldQuestion,
  type LucideIcon,
} from 'lucide-react';

export interface NavigationItem {
  id: string;
  icon: LucideIcon;
  label: string;
  path: string;
}

export const primaryNavigationItems: NavigationItem[] = [
  { id: 'home', icon: Hexagon, label: 'Home', path: '/' },
  {
    id: 'workbench',
    icon: LayoutDashboard,
    label: 'Workbench',
    path: '/workbench/proj_1/session/sess_1/run/run_8A9B1',
  },
  { id: 'confirmations', icon: ShieldQuestion, label: 'Confirmations', path: '/confirmations' },
  { id: 'diagnostics', icon: Activity, label: 'Diagnostics', path: '/diagnostics' },
];

export const utilityNavigationItems: NavigationItem[] = [
  { id: 'settings', icon: Settings, label: 'Settings', path: '/settings' },
];
