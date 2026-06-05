import { useState } from 'react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/store/ui-store';
import { MessageSquare, FolderTree, PlayCircle, Plus, ChevronDown, CheckCircle2, ChevronRight, Activity, TerminalSquare } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';

type Tab = 'sessions' | 'files' | 'runs';

export function ProjectSidebar() {
  const sidebarCollapsed = useUIStore(s => s.sidebarCollapsed);
  const [activeTab, setActiveTab] = useState<Tab>('sessions');
  const navigate = useNavigate();

  if (sidebarCollapsed) return null;

  return (
    <div className="w-[280px] border-r border-wg-border-subtle bg-wg-bg-panel flex flex-col flex-shrink-0">
      <div className="h-10 border-b border-wg-border-subtle flex items-center justify-between px-3">
        <span className="text-xs font-medium text-wg-text-secondary uppercase tracking-wider">Workspace</span>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-wg-border-subtle">
        <button 
          onClick={() => setActiveTab('sessions')}
          className={cn(
            "flex-1 h-9 flex items-center justify-center gap-1.5 text-xs transition-colors border-b-2",
            activeTab === 'sessions' ? "text-wg-honey border-wg-honey bg-wg-bg-surface" : "text-wg-text-faint border-transparent hover:text-wg-text-secondary hover:bg-wg-bg-surface/50"
          )}
        >
          <MessageSquare size={14} /> Sessions
        </button>
        <button 
          onClick={() => setActiveTab('files')}
          className={cn(
            "flex-1 h-9 flex items-center justify-center gap-1.5 text-xs transition-colors border-b-2",
            activeTab === 'files' ? "text-wg-honey border-wg-honey bg-wg-bg-surface" : "text-wg-text-faint border-transparent hover:text-wg-text-secondary hover:bg-wg-bg-surface/50"
          )}
        >
          <FolderTree size={14} /> Files
        </button>
        <button 
          onClick={() => setActiveTab('runs')}
          className={cn(
            "flex-1 h-9 flex items-center justify-center gap-1.5 text-xs transition-colors border-b-2",
            activeTab === 'runs' ? "text-wg-honey border-wg-honey bg-wg-bg-surface" : "text-wg-text-faint border-transparent hover:text-wg-text-secondary hover:bg-wg-bg-surface/50"
          )}
        >
          <TerminalSquare size={14} /> Runs
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'sessions' && (
          <div className="p-2 space-y-1">
            <button className="w-full flex items-center justify-center gap-2 py-1.5 rounded text-xs text-wg-text-secondary border border-dashed border-wg-border-strong hover:text-wg-text-primary hover:border-wg-border-default mb-2">
              <Plus size={14} /> New Session
            </button>
            
            <NavLink 
              to="/workbench/proj_1/session/sess_1"
              className={({isActive}) => cn(
                "flex items-start gap-2 p-2 rounded-md hover:bg-wg-bg-surface transition-colors cursor-pointer group",
                isActive && "bg-wg-bg-surface"
              )}
            >
              <div className="mt-0.5 text-wg-cyan"><MessageSquare size={14} /></div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-wg-text-primary truncate">Refactor Authentication</div>
                <div className="text-xs text-wg-text-muted flex items-center gap-2 mt-0.5">
                  <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 bg-wg-success rounded-full" /> done</span>
                  <span className="truncate">2 hrs ago</span>
                </div>
              </div>
            </NavLink>

            <NavLink 
              to="/workbench/proj_1/session/sess_2/run/run_8A9B1"
              className={({isActive}) => cn(
                "flex items-start gap-2 p-2 rounded-md hover:bg-wg-bg-surface transition-colors cursor-pointer group",
                isActive && "bg-wg-bg-surface border border-wg-border-subtle"
              )}
            >
              <div className="mt-0.5 text-wg-honey relative">
                <MessageSquare size={14} />
                <div className="absolute inset-0 bg-wg-honey/20 blur-sm rounded-full" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-wg-text-primary truncate">Migrate to Fetch API</div>
                <div className="text-xs text-wg-text-muted flex items-center gap-2 mt-0.5">
                  <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 bg-wg-honey rounded-full animate-pulse" /> waiting</span>
                  <span className="bg-wg-honey/10 text-wg-honey text-[10px] px-1 rounded font-mono">1 ask</span>
                </div>
              </div>
            </NavLink>
          </div>
        )}

        {activeTab === 'files' && (
          <div className="p-2 select-none text-sm text-wg-text-secondary">
            <div className="flex items-center gap-1.5 px-2 py-1 hover:bg-wg-bg-surface rounded cursor-pointer mt-1">
              <ChevronDown size={14} className="text-wg-text-faint" />
              <span className="font-medium">src</span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1 pl-6 hover:bg-wg-bg-surface rounded cursor-pointer">
              <ChevronRight size={14} className="text-wg-text-faint" />
              <span>components</span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1 pl-6 hover:bg-wg-bg-surface rounded cursor-pointer">
              <ChevronDown size={14} className="text-wg-text-faint" />
              <span>middleware</span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1 pl-10 hover:bg-wg-bg-surface rounded cursor-pointer text-wg-honey bg-wg-honey/5 border border-wg-honey/20">
              <span>auth.ts</span>
              <span className="text-[10px] text-wg-honey font-mono ml-auto">M</span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1 pl-6 hover:bg-wg-bg-surface rounded cursor-pointer">
              <ChevronRight size={14} className="text-wg-text-faint" />
              <span>lib</span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1 hover:bg-wg-bg-surface rounded cursor-pointer">
              <ChevronRight size={14} className="text-wg-text-faint" />
              <span>package.json</span>
            </div>
          </div>
        )}

        {activeTab === 'runs' && (
          <div className="p-2 space-y-1">
            <div className="px-2 py-1 text-xs font-medium text-wg-text-faint uppercase tracking-wider">Current Session</div>
            <div className="flex items-center justify-between px-2 py-1.5 rounded bg-wg-bg-surface border border-wg-border-subtle cursor-pointer hover:bg-wg-bg-elevated transition-colors group">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-wg-honey rounded-full animate-pulse" />
                <span className="text-sm font-medium text-wg-text-primary">run_8A9B1</span>
              </div>
              <span className="text-[10px] uppercase font-mono text-wg-honey tracking-wider">Waiting</span>
            </div>
            
            <div className="px-2 py-3 text-xs font-medium text-wg-text-faint uppercase tracking-wider mt-4">History</div>
            <div className="flex items-center justify-between px-2 py-1.5 rounded cursor-pointer hover:bg-wg-bg-surface transition-colors group">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={12} className="text-wg-success" />
                <span className="text-sm text-wg-text-secondary">run_7F2C0</span>
              </div>
              <span className="text-[10px] text-wg-text-faint">2 hrs ago</span>
            </div>
            <div className="flex items-center justify-between px-2 py-1.5 rounded cursor-pointer hover:bg-wg-bg-surface transition-colors group">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={12} className="text-wg-success" />
                <span className="text-sm text-wg-text-secondary">run_6E1B9</span>
              </div>
              <span className="text-[10px] text-wg-text-faint">3 hrs ago</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
