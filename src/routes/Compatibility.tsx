import { Activity, Server, Cpu, Database, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';

export function Compatibility() {
  return (
    <div className="h-full flex flex-col pt-8 px-8 max-w-4xl mx-auto w-full">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Compatibility & Doctor</h1>
          <p className="text-sm text-wg-text-muted mt-1">Verify connection status and capability support with the Control Plane.</p>
        </div>
        <div className="flex items-center gap-2 bg-wg-cyan/10 border border-wg-cyan/20 text-wg-cyan px-3 py-1.5 rounded-full text-xs font-medium">
          <Activity size={14} />
          Ready
        </div>
      </div>

      <div className="space-y-6">
        <div className="wg-card p-6">
          <h2 className="text-sm font-medium text-wg-text-secondary uppercase tracking-wider mb-6 flex items-center gap-2">
            <Server size={16} /> Server Connection
          </h2>
          <div className="grid grid-cols-2 gap-x-12 gap-y-6">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-wg-text-muted uppercase tracking-wider">Control Plane URL</span>
              <span className="text-sm font-mono font-medium">http://127.0.0.1:8080</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-wg-text-muted uppercase tracking-wider">Status</span>
              <span className="text-sm text-wg-cyan flex items-center gap-1.5 font-medium">
                <CheckCircle2 size={14} /> Connected
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-wg-text-muted uppercase tracking-wider">Server Version</span>
              <span className="text-sm font-mono">v1.0.0-rc.4</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-wg-text-muted uppercase tracking-wider">Protocol Version</span>
              <span className="text-sm font-mono">v1</span>
            </div>
          </div>
        </div>

        <div className="wg-card p-6">
          <h2 className="text-sm font-medium text-wg-text-secondary uppercase tracking-wider mb-6 flex items-center gap-2">
            <Cpu size={16} /> Capabilities
          </h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 rounded bg-wg-bg-surface border border-wg-border-subtle">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Event Stream (SSE)</span>
                <span className="text-xs text-wg-text-muted">Real-time run events delivery</span>
              </div>
              <span className="text-wg-cyan"><CheckCircle2 size={16} /></span>
            </div>
            
            <div className="flex items-center justify-between p-3 rounded bg-wg-bg-surface border border-wg-border-subtle">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Confirmation Engine</span>
                <span className="text-xs text-wg-text-muted">Support for Permission Asks and Proposals</span>
              </div>
              <span className="text-wg-cyan"><CheckCircle2 size={16} /></span>
            </div>

            <div className="flex items-center justify-between p-3 rounded bg-wg-bg-surface border border-wg-border-subtle border-wg-honey/30">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Isolated Sandbox</span>
                <span className="text-xs text-wg-text-muted">Run agents in isolated environments</span>
              </div>
              <span className="text-wg-honey flex items-center gap-1.5 text-sm font-medium"><AlertTriangle size={14} /> Not Available</span>
            </div>
            
          </div>
        </div>
      </div>
    </div>
  );
}
