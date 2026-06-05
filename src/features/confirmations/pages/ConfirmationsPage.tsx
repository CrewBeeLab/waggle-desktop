import { ChevronRight, LayoutDashboard, ShieldQuestion } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { demoRunContext } from '@/shared/fixtures/demo-workspace';

export function ConfirmationsPage() {
  const navigate = useNavigate();
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);

  const viewInRun = () => {
    navigate('/workbench/proj_1/session/sess_1/run/run_8A9B1');
    setSelectedObject({ type: 'toolCall', projectId: 'proj_1', sessionId: 'sess_1', runId: 'run_8A9B1', toolCallId: 'call_124' });
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col px-8 pt-8">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Confirmations Inbox</h1>
          <p className="mt-1 text-sm text-wg-text-muted">Review and action pending permission requests across all your projects.</p>
        </div>
      </div>

      <div className="flex h-[calc(100%-100px)] gap-6">
        <div className="flex w-64 flex-shrink-0 flex-col gap-2">
          <div className="mb-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">Filters</div>
          <button className="flex items-center justify-between rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-sm text-wg-text-primary">
            <span>All Pending</span>
            <span className="rounded bg-wg-honey/10 px-1.5 py-0.5 text-xs leading-none text-wg-honey">1</span>
          </button>
          <button className="rounded-md px-3 py-2 text-left text-sm text-wg-text-secondary transition-colors hover:bg-wg-bg-surface">Permission Asks</button>
          <button className="rounded-md px-3 py-2 text-left text-sm text-wg-text-secondary transition-colors hover:bg-wg-bg-surface">Business Proposals</button>
          <button className="mt-4 rounded-md px-3 py-2 text-left text-sm text-wg-text-secondary transition-colors hover:bg-wg-bg-surface">
            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-wg-danger" /> High Risk</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="flex flex-col gap-4">
            <div className="wg-card group relative flex flex-col overflow-hidden border-wg-honey/50 p-5 shadow-[0_0_20px_rgba(242,168,42,0.1)]">
              <div className="pointer-events-none absolute right-0 top-0 h-32 w-32 rounded-full bg-wg-honey/5 blur-[40px]" />

              <div className="relative z-10 mb-4 flex items-center gap-2 border-b border-wg-border-subtle pb-3 font-mono text-xs text-wg-text-muted">
                <LayoutDashboard size={14} className="text-wg-text-secondary" />
                <span className="text-wg-text-primary">Code Refactor Service</span>
                <ChevronRight size={14} className="text-wg-text-faint" />
                <span>{demoRunContext.runId}</span>
                <button onClick={viewInRun} className="ml-auto rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 text-wg-text-secondary transition-colors hover:border-wg-border-default">
                  View in Run Console
                </button>
              </div>

              <div className="relative z-10 mb-4 flex items-start justify-between">
                <div className="flex gap-3">
                  <div className="mt-1 text-wg-honey"><ShieldQuestion size={20} /></div>
                  <div>
                    <div className="mb-1 flex items-center gap-2">
                      <span className="font-mono text-sm font-medium text-wg-text-primary">workspace.patch</span>
                      <span className="badge-ask rounded px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider">ask</span>
                    </div>
                  </div>
                </div>
                <div className="whitespace-nowrap text-xs text-wg-text-faint">Requested 2 mins ago</div>
              </div>

              <div className="relative z-10 mb-5 rounded border border-wg-border-subtle bg-wg-bg-surface p-4 text-sm text-wg-text-secondary">
                <div className="mb-2"><span className="font-medium text-wg-text-primary">Reason:</span> This tool modifies source code directly. Ensure you verify the changes before approving.</div>
                <div className="mt-2 border-t border-wg-border-subtle pt-2 font-mono text-xs text-wg-text-muted">Target: <span className="text-wg-text-secondary">src/middleware/auth.ts</span></div>
              </div>

              <div className="relative z-10 flex items-center gap-3">
                <button onClick={viewInRun} className="px-3 py-1.5 text-xs text-wg-text-secondary hover:text-wg-text-primary">
                  Review Evidence
                </button>
                <div className="ml-auto flex gap-3">
                  <button className="rounded border border-wg-danger/20 bg-wg-danger/10 px-4 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/20">
                    Deny
                  </button>
                  <button className="rounded bg-wg-honey px-4 py-1.5 text-xs font-medium text-wg-bg-app shadow-softHoney transition-colors hover:bg-wg-honey-soft">
                    Approve Once
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
