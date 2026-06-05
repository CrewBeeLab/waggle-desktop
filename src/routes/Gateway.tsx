import { Hexagon, Globe, FolderKanban, ChevronRight, Activity, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const mockProjects = [
  { id: "proj_1", name: "Code Refactor Service", type: "coding_project", status: 'succeeded' },
  { id: "proj_2", name: "Onboarding Decision Engine", type: "decision_project", status: 'failed' },
];

export function Gateway() {
  const navigate = useNavigate();

  return (
    <div className="h-full flex items-center justify-center relative p-8">
      {/* Background glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-wg-honey/5 rounded-full blur-[100px] pointer-events-none" />
      
      <div className="grid grid-cols-2 gap-16 max-w-5xl w-full z-10">
        {/* Left side: branding and connection */}
        <div className="flex flex-col justify-center">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-xl bg-wg-bg-elevated border border-wg-border-default flex items-center justify-center shadow-softHoney relative">
              <div className="absolute inset-0 bg-wg-honey/10 rounded-xl animate-pulse" />
              <Hexagon size={24} className="text-wg-honey" />
            </div>
            <div>
              <h1 className="text-2xl font-medium tracking-tight">Waggle Desktop</h1>
              <p className="text-sm text-wg-text-secondary">Run agents within trusted boundaries.</p>
            </div>
          </div>
          
          <div className="bg-wg-bg-panel border border-wg-border-subtle rounded-xl p-5 relative overflow-hidden mt-4">
            <div className="absolute top-0 right-0 w-32 h-32 bg-wg-cyan/5 rounded-full blur-[50px] pointer-events-none" />
            <h3 className="text-xs font-medium text-wg-text-secondary mb-4 uppercase tracking-wider flex items-center gap-2">
              <Globe size={14} /> Server Connection
            </h3>
            
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-wg-text-muted mb-1">Server URL</label>
                <input 
                  type="text" 
                  value="http://127.0.0.1:8080" 
                  readOnly
                  className="w-full bg-wg-bg-surface border border-wg-border-default rounded-md px-3 py-1.5 text-xs text-wg-text-primary focus:outline-none focus:border-wg-honey transition-all font-mono"
                />
              </div>
              
              <div className="pt-2 flex items-center justify-between">
                <span className="text-xs text-wg-cyan flex items-center gap-1.5 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-wg-cyan animate-pulse" />
                  Connected to Local Server
                </span>
                <button className="px-3 py-1.5 rounded border border-wg-border-subtle hover:bg-wg-border-default transition-colors text-xs font-medium">
                  Disconnect
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right side: Projects */}
        <div className="flex flex-col justify-center">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-wg-text-primary">Recent Projects</h3>
            <button className="flex items-center gap-1.5 text-xs font-medium text-wg-honey hover:text-wg-honey-soft transition-colors">
              <Plus size={14} /> New Project
            </button>
          </div>
          
          <div className="space-y-3">
            {mockProjects.map(p => (
              <button 
                key={p.id}
                onClick={() => navigate(`/workbench/${p.id}/session/sess_1/run/run_8A9B1`)}
                className="w-full flex items-center gap-4 p-4 rounded-xl border border-wg-border-subtle bg-wg-bg-panel hover:bg-wg-bg-elevated transition-colors text-left group"
              >
                <div className="p-2 border border-wg-border-default rounded bg-wg-bg-surface text-wg-text-secondary group-hover:text-wg-honey transition-colors">
                  <FolderKanban size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate">{p.name}</div>
                  <div className="text-xs text-wg-text-muted font-mono truncate mt-0.5">{p.type}</div>
                </div>
                <div className="flex items-center gap-3">
                  <Activity size={14} className={p.status === 'succeeded' ? 'text-wg-success' : 'text-wg-danger'} />
                  <ChevronRight size={16} className="text-wg-text-faint group-hover:text-wg-text-primary transition-colors" />
                </div>
              </button>
            ))}

            <button className="w-full flex items-center gap-4 p-4 rounded-xl border border-dashed border-wg-border-strong bg-wg-bg-surface/30 hover:bg-wg-bg-surface transition-colors text-left group">
              <div className="p-2 border border-dashed border-wg-border-strong rounded bg-wg-bg-surface text-wg-text-muted group-hover:text-wg-text-primary transition-colors">
                <FolderKanban size={18} />
              </div>
              <div className="flex-1">
                <div className="font-medium text-sm text-wg-text-primary group-hover:text-wg-text-primary transition-colors">Open Local Folder</div>
                <div className="text-xs text-wg-text-muted mt-0.5">As a coding_project</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
