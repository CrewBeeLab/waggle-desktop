import { ShieldQuestion, Filter, Search, CheckCircle2, XCircle, LayoutDashboard, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '@/store/ui-store';

export function Confirmations() {
  const navigate = useNavigate();
  const setSelectedObject = useUIStore(s => s.setSelectedObject);

  const viewInRun = () => {
    // Navigate to the run and set selection
    navigate('/workbench/proj_1/session/sess_1/run/run_8A9B1');
    setSelectedObject({ type: 'toolCall', projectId: 'proj_1', sessionId: 'sess_1', runId: 'run_8A9B1', toolCallId: 'call_124' });
  };

  return (
    <div className="h-full flex flex-col pt-8 px-8 max-w-6xl mx-auto w-full">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Confirmations Inbox</h1>
          <p className="text-sm text-wg-text-muted mt-1">Review and action pending permission requests across all your projects.</p>
        </div>
      </div>

      <div className="flex gap-6 h-[calc(100%-100px)]">
        <div className="w-64 flex flex-col gap-2 flex-shrink-0">
          <div className="text-xs font-medium text-wg-text-secondary uppercase tracking-wider mb-2">Filters</div>
          <button className="flex items-center justify-between px-3 py-2 rounded-md bg-wg-bg-surface border border-wg-border-default text-sm text-wg-text-primary">
            <span>All Pending</span>
            <span className="bg-wg-honey/10 text-wg-honey px-1.5 rounded text-xs leading-none py-0.5">1</span>
          </button>
          <button className="flex items-center justify-between px-3 py-2 rounded-md hover:bg-wg-bg-surface text-sm text-wg-text-secondary transition-colors">
            <span>Permission Asks</span>
          </button>
          <button className="flex items-center justify-between px-3 py-2 rounded-md hover:bg-wg-bg-surface text-sm text-wg-text-secondary transition-colors">
            <span>Business Proposals</span>
          </button>
          <button className="flex items-center justify-between px-3 py-2 rounded-md hover:bg-wg-bg-surface text-sm text-wg-text-secondary mt-4 transition-colors">
            <span className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-wg-danger" /> High Risk</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="flex flex-col gap-4">
            
            <div className="wg-card p-5 flex flex-col border-wg-honey/50 shadow-[0_0_20px_rgba(242,168,42,0.1)] relative overflow-hidden group">
              <div className="absolute top-0 right-0 w-32 h-32 bg-wg-honey/5 rounded-full blur-[40px] pointer-events-none" />
              
              <div className="flex items-center gap-2 text-xs font-mono text-wg-text-muted mb-4 pb-3 border-b border-wg-border-subtle z-10 relative">
                <LayoutDashboard size={14} className="text-wg-text-secondary" />
                <span className="text-wg-text-primary">Code Refactor Service</span>
                <ChevronRight size={14} className="text-wg-text-faint" />
                <span>run_8A9B1</span>
                <button 
                  onClick={viewInRun}
                  className="ml-auto bg-wg-bg-surface border border-wg-border-subtle hover:border-wg-border-default px-2 py-1 rounded text-wg-text-secondary transition-colors"
                >
                  View in Run Console
                </button>
              </div>

              <div className="flex justify-between items-start mb-4 relative z-10">
                <div className="flex gap-3">
                  <div className="mt-1 text-wg-honey"><ShieldQuestion size={20} /></div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-mono text-sm font-medium text-wg-text-primary">workspace.patch</span>
                      <span className="badge-ask px-1.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider">ask</span>
                    </div>
                  </div>
                </div>
                <div className="text-xs text-wg-text-faint whitespace-nowrap">Requested 2 mins ago</div>
              </div>
              
              <div className="bg-wg-bg-surface border border-wg-border-subtle rounded p-4 text-sm text-wg-text-secondary mb-5 relative z-10">
                <div className="mb-2"><span className="font-medium text-wg-text-primary">Reason:</span> This tool modifies source code directly. Ensure you verify the changes before approving.</div>
                <div className="font-mono text-xs text-wg-text-muted border-t border-wg-border-subtle pt-2 mt-2">Target: <span className="text-wg-text-secondary">src/middleware/auth.ts</span></div>
              </div>

              <div className="flex items-center gap-3 relative z-10">
                <button 
                  onClick={viewInRun}
                  className="flex items-center gap-1.5 text-xs text-wg-text-secondary hover:text-wg-text-primary px-3 py-1.5"
                >
                  Review Evidence
                </button>
                <div className="ml-auto flex gap-3">
                  <button className="flex items-center gap-1.5 bg-wg-danger/10 text-wg-danger hover:bg-wg-danger/20 border border-wg-danger/20 rounded px-4 py-1.5 text-xs font-medium transition-colors">
                    Deny
                  </button>
                  <button className="flex items-center gap-1.5 bg-wg-honey text-wg-bg-app hover:bg-wg-honey-soft rounded px-4 py-1.5 text-xs font-medium transition-colors shadow-softHoney">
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
