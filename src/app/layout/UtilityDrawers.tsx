import type { ReactNode } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Cpu, ExternalLink, Server, ShieldQuestion, X } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { demoCompatibilityCapabilities, demoPendingActions, demoServer } from '@/shared/fixtures/demo-workspace';
import { cn } from '@/shared/lib/cn';

function DrawerShell({ title, subtitle, open, onClose, children }: { title: string; subtitle: string; open: boolean; onClose: () => void; children: ReactNode }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-wg-bg-app/40 backdrop-blur-sm" onClick={onClose}>
      <aside
        className="h-full w-[420px] max-w-[calc(100vw-48px)] border-l border-wg-border-subtle bg-wg-bg-panel shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex h-14 items-center justify-between border-b border-wg-border-subtle px-5">
          <div>
            <h2 className="text-sm font-medium text-wg-text-primary">{title}</h2>
            <p className="mt-0.5 text-xs text-wg-text-muted">{subtitle}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded border border-wg-border-subtle p-1.5 text-wg-text-muted transition-colors hover:text-wg-text-primary" aria-label={`Close ${title}`}>
            <X size={14} />
          </button>
        </div>

        <div className="h-[calc(100%-56px)] overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}

function PendingActionsDrawer() {
  const open = useUIStore((state) => state.pendingActionsOpen);
  const setOpen = useUIStore((state) => state.setPendingActionsOpen);

  return (
    <DrawerShell title="Pending Actions" subtitle="Confirm tool access without leaving the current session." open={open} onClose={() => setOpen(false)}>
      <div className="mb-4 flex items-center gap-2 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">
        <ShieldQuestion size={14} />
        <span>{demoPendingActions.length} action waiting in the current session</span>
      </div>

      <div className="space-y-3">
        {demoPendingActions.map((action) => (
          <div key={action.id} className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-wg-text-primary">{action.title}</div>
                <div className="mt-1 text-xs text-wg-text-muted">{action.sessionTitle} · {action.runId}</div>
              </div>
              <span className="rounded border border-wg-honey/30 bg-wg-honey/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-wg-honey">Ask</span>
            </div>

            <p className="text-sm leading-relaxed text-wg-text-secondary">{action.description}</p>
            <div className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 font-mono text-[11px] text-wg-text-muted">
              {action.boundary} · requested {action.requestedAt}
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button type="button" className="flex items-center gap-1.5 rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">
                <ExternalLink size={13} /> View Evidence
              </button>
              <button type="button" className="rounded border border-wg-danger/30 px-3 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/10">Deny</button>
              <button type="button" className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15">Approve Once</button>
            </div>
          </div>
        ))}
      </div>
    </DrawerShell>
  );
}

function DiagnosticsDrawer() {
  const open = useUIStore((state) => state.diagnosticsOpen);
  const setOpen = useUIStore((state) => state.setDiagnosticsOpen);

  return (
    <DrawerShell title="Connection & Runtime" subtitle="Control Plane, stream, worker, and capability status." open={open} onClose={() => setOpen(false)}>
      <div className="space-y-4">
        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
          <h3 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <Server size={14} /> Connection
          </h3>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-wg-text-muted">Control Plane URL</div>
              <div className="mt-1 font-mono text-xs text-wg-text-primary">{demoServer.url}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-wg-text-muted">Status</div>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-wg-cyan"><CheckCircle2 size={13} /> Connected</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-wg-text-muted">Server Version</div>
              <div className="mt-1 font-mono text-xs text-wg-text-primary">{demoServer.version}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-wg-text-muted">Protocol</div>
              <div className="mt-1 font-mono text-xs text-wg-text-primary">{demoServer.protocolVersion}</div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
          <h3 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <Cpu size={14} /> Runtime
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2">
              <span className="text-wg-text-secondary">Event stream</span>
              <span className="font-mono text-xs text-wg-cyan">SSE active</span>
            </div>
            <div className="flex items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2">
              <span className="text-wg-text-secondary">Worker</span>
              <span className="font-mono text-xs text-wg-text-primary">Local worker</span>
            </div>
            <div className="flex items-center justify-between rounded border border-wg-honey/30 bg-wg-bg-panel px-3 py-2">
              <span className="text-wg-text-secondary">Sandbox</span>
              <span className="flex items-center gap-1.5 text-xs font-medium text-wg-honey"><AlertTriangle size={13} /> Not available</span>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
          <h3 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <Activity size={14} /> Capabilities
          </h3>
          <div className="space-y-2">
            {demoCompatibilityCapabilities.map((capability) => (
              <div key={capability.title} className="flex items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2">
                <div>
                  <div className="text-sm font-medium text-wg-text-primary">{capability.title}</div>
                  <div className="text-xs text-wg-text-muted">{capability.description}</div>
                </div>
                <span className={cn('text-xs font-medium', capability.status === 'ready' ? 'text-wg-cyan' : 'text-wg-honey')}>
                  {capability.status === 'ready' ? 'Ready' : 'Unavailable'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </DrawerShell>
  );
}

export function UtilityDrawers() {
  return (
    <>
      <PendingActionsDrawer />
      <DiagnosticsDrawer />
    </>
  );
}
