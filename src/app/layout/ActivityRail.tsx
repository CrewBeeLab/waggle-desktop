import { Hexagon } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { primaryNavigationItems, utilityNavigationItems, type NavigationItem } from '@/app/navigation';
import { cn } from '@/shared/lib/cn';

function NavigationIconLink({ item }: { item: NavigationItem; key?: string }) {
  return (
    <NavLink
      to={item.path}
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
  return (
    <div className="flex w-12 flex-shrink-0 flex-col items-center border-r border-wg-border-subtle bg-wg-bg-shell py-4">
      <div className="mb-8 text-wg-honey">
        <div className="flex h-6 w-6 items-center justify-center rounded border border-wg-honey/20 bg-wg-bg-elevated shadow-softHoney">
          <Hexagon size={16} className="text-wg-honey" />
        </div>
      </div>

      <div className="flex w-full flex-1 flex-col gap-4">
        {primaryNavigationItems.map((item) => (
          <NavigationIconLink key={item.id} item={item} />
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
