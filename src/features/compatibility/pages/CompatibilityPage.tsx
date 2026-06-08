import { Activity, AlertTriangle, CheckCircle2, Cpu, Server } from 'lucide-react';
import { demoCompatibilityCapabilities, demoServer } from '@/shared/fixtures/demo-workspace';

export function CompatibilityPage() {
  return (
    <div className="mx-auto flex h-full w-full max-w-4xl flex-col px-8 pt-8">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Compatibility & Doctor</h1>
          <p className="mt-1 text-sm text-wg-text-muted">Verify connection status and capability support with the Control Plane.</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-wg-border-subtle bg-wg-bg-surface px-3 py-1.5 text-xs font-medium text-wg-text-secondary">
          <Activity size={14} />
          Ready
        </div>
      </div>

      <div className="space-y-6">
        <div className="wg-card p-6">
          <h2 className="mb-6 flex items-center gap-2 text-sm font-medium uppercase tracking-wider text-wg-text-secondary">
            <Server size={16} /> Server Connection
          </h2>
          <div className="grid grid-cols-2 gap-x-12 gap-y-6">
            <div className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-wider text-wg-text-muted">Control Plane URL</span>
              <span className="font-mono text-sm font-medium">{demoServer.url}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-wider text-wg-text-muted">Status</span>
              <span className="flex items-center gap-1.5 text-sm font-medium text-wg-text-secondary">
                <CheckCircle2 size={14} /> Connected
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-wider text-wg-text-muted">Server Version</span>
              <span className="font-mono text-sm">{demoServer.version}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-wider text-wg-text-muted">Protocol Version</span>
              <span className="font-mono text-sm">{demoServer.protocolVersion}</span>
            </div>
          </div>
        </div>

        <div className="wg-card p-6">
          <h2 className="mb-6 flex items-center gap-2 text-sm font-medium uppercase tracking-wider text-wg-text-secondary">
            <Cpu size={16} /> Capabilities
          </h2>
          <div className="space-y-4">
            {demoCompatibilityCapabilities.map((capability) => (
              <div
                key={capability.title}
                className={capability.status === 'ready'
                  ? 'flex items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-surface p-3'
                  : 'flex items-center justify-between rounded border border-wg-honey/30 bg-wg-bg-surface p-3'}
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{capability.title}</span>
                  <span className="text-xs text-wg-text-muted">{capability.description}</span>
                </div>
                {capability.status === 'ready' ? (
                  <span className="text-wg-text-muted"><CheckCircle2 size={16} /></span>
                ) : (
                  <span className="flex items-center gap-1.5 text-sm font-medium text-wg-honey"><AlertTriangle size={14} /> Not Available</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
