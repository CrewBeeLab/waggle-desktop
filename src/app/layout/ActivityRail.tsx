import { NavLink } from 'react-router-dom';
import { FolderTree, GitPullRequest, MessageSquare, Stethoscope } from 'lucide-react';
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
          {isActive && <div className="absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-r bg-wg-honey" />}
          <item.icon size={18} strokeWidth={1.5} />
        </>
      )}
    </NavLink>
  );
}

function SidebarActionButton({ label, active, disabled, onClick, icon: Icon }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; icon: typeof MessageSquare }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'relative flex aspect-square w-full cursor-pointer items-center justify-center text-wg-text-faint transition-colors hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-40',
        active && 'text-wg-text-primary',
      )}
    >
      {active && <div className="absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-r bg-wg-honey" />}
      <Icon size={18} strokeWidth={1.5} />
    </button>
  );
}

export function ActivityRail() {
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const activeSidebarTab = useUIStore((state) => state.activeSidebarTab);
  const setActiveSidebarTab = useUIStore((state) => state.setActiveSidebarTab);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const workbenchPath = selectedProjectId
    ? selectedRunId
      ? `/workbench/${selectedProjectId}/session/sdk/run/${selectedRunId}`
      : `/workbench/${selectedProjectId}`
    : '/start';

  return (
    <div className="flex w-11 flex-shrink-0 flex-col items-center border-r border-wg-border-subtle bg-wg-bg-shell py-3">
      <div className="flex w-full flex-1 flex-col gap-2.5 pt-1">
        {primaryNavigationItems.map((item) => (
          <NavigationIconLink key={item.id} item={item} to={item.id === 'workbench' ? workbenchPath : item.path} />
        ))}
        <div className="mx-auto my-1 h-px w-5 bg-wg-border-subtle" />
        <SidebarActionButton label="Sessions" icon={MessageSquare} active={activeSidebarTab === 'sessions'} disabled={!selectedProjectId} onClick={() => setActiveSidebarTab('sessions')} />
        <SidebarActionButton label="Project Files" icon={FolderTree} active={activeSidebarTab === 'files'} disabled={!selectedProjectId} onClick={() => setActiveSidebarTab('files')} />
        <SidebarActionButton label="Changes" icon={GitPullRequest} active={activeSidebarTab === 'changes'} disabled={!selectedProjectId} onClick={() => setActiveSidebarTab('changes')} />
        <SidebarActionButton label="Doctor" icon={Stethoscope} onClick={() => setDiagnosticsOpen(true)} />
      </div>

      <div className="mt-auto flex w-full flex-col gap-2.5">
        {utilityNavigationItems.map((item) => (
          <NavigationIconLink key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}
