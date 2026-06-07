import { NavLink } from 'react-router-dom';
import { primaryNavigationItems, utilityNavigationItems, type NavigationItem } from '@/app/navigation';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';

function NavigationIconLink({ item, to = item.path }: { item: NavigationItem; to?: string; key?: string }) {
  return (
    <NavLink
      to={to}
      aria-label={item.label}
      title={item.label}
      className={({ isActive }) =>
        cn(
          'relative flex aspect-square w-full cursor-pointer items-center justify-center text-wg-text-faint transition-colors hover:text-wg-text-primary',
          isActive && 'text-wg-text-primary',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <div className="absolute left-0 top-1/2 h-6 w-[2px] -translate-y-1/2 rounded-r bg-wg-honey shadow-softHoney" />}
          <item.icon size={22} strokeWidth={1.5} />
        </>
      )}
    </NavLink>
  );
}

export function ActivityRail() {
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const workbenchPath = selectedProjectId
    ? selectedRunId
      ? `/workbench/${selectedProjectId}/session/sdk/run/${selectedRunId}`
      : `/workbench/${selectedProjectId}`
    : '/start';

  return (
    <div className="flex w-12 flex-shrink-0 flex-col items-center border-r border-wg-border-subtle bg-wg-bg-shell py-4">
      <div className="flex w-full flex-1 flex-col gap-4 pt-1">
        {primaryNavigationItems.map((item) => (
          <NavigationIconLink key={item.id} item={item} to={item.id === 'workbench' ? workbenchPath : item.path} />
        ))}
      </div>

      <div className="mt-auto flex w-full flex-col gap-4">
        {utilityNavigationItems.map((item) => (
          <NavigationIconLink key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}
