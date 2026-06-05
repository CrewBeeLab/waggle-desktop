import { cn } from '@/lib/utils';
import { Hexagon, LayoutDashboard, Folder, PlayCircle, ShieldQuestion, Activity, Settings } from 'lucide-react';
import { NavLink } from 'react-router-dom';

const activityItems = [
  { id: "home", icon: Hexagon, label: "Home", path: "/" },
  { id: "workbench", icon: LayoutDashboard, label: "Workbench", path: "/workbench/proj_1/session/sess_1/run/run_8A9B1" },
  { id: "confirmations", icon: ShieldQuestion, label: "Confirmations", path: "/confirmations" },
  { id: "diagnostics", icon: Activity, label: "Diagnostics", path: "/diagnostics" },
];

const bottomItems = [
  { id: "settings", icon: Settings, label: "Settings", path: "/settings" }
];

export function ActivityRail() {
  return (
    <div className="w-12 border-r border-wg-border-subtle bg-wg-bg-shell flex flex-col items-center py-4 flex-shrink-0">
      <div className="text-wg-honey mb-8">
        <div className="w-6 h-6 rounded flex items-center justify-center bg-wg-bg-elevated border border-wg-honey/20 shadow-softHoney">
          <Hexagon size={16} className="text-wg-honey" />
        </div>
      </div>

      <div className="flex flex-col gap-4 flex-1 w-full">
        {activityItems.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            className={({ isActive }) =>
              cn(
                "relative w-full aspect-square flex items-center justify-center text-wg-text-faint hover:text-wg-text-primary transition-colors cursor-pointer",
                isActive && "text-wg-text-primary"
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-6 bg-wg-honey rounded-r shadow-softHoney" />
                )}
                <item.icon size={22} strokeWidth={1.5} />
              </>
            )}
          </NavLink>
        ))}
      </div>

      <div className="flex flex-col gap-4 w-full mt-auto">
        {bottomItems.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            className={({ isActive }) =>
              cn(
                "relative w-full aspect-square flex items-center justify-center text-wg-text-faint hover:text-wg-text-primary transition-colors cursor-pointer",
                isActive && "text-wg-text-primary"
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-6 bg-wg-honey rounded-r shadow-softHoney" />
                )}
                <item.icon size={22} strokeWidth={1.5} />
              </>
            )}
          </NavLink>
        ))}
      </div>
    </div>
  );
}
