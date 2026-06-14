import { useEffect, useState, type ReactNode } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Cpu, ExternalLink, RotateCcw, Server, ShieldQuestion, X } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { cn } from '@/shared/lib/cn';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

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
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const client = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const refreshPendingActions = useWaggleRuntimeStore((state) => state.refreshPendingActions);

  useEffect(() => {
    if (open) {
      void refreshPendingActions(selectedRunId);
    }
  }, [open, refreshPendingActions, selectedRunId]);

  const decide = async (confirmationId: string, decision: 'approve' | 'deny') => {
    if (!selectedRunId || server.mode === 'fixture') return;
    await client.decideConfirmation(selectedRunId, confirmationId, {
      decision,
      decidedBy: 'desktop:user',
      reason: `Decision submitted from Waggle Desktop Actions Required drawer (${decision}).`,
    });
    await refreshPendingActions(selectedRunId);
  };

  const viewEvidence = (confirmationId: string, runId: string) => {
    if (!selectedProjectId) return;

    setSelectedObject({
      type: 'confirmation',
      projectId: selectedProjectId,
      sessionId: 'sdk',
      runId,
      confirmationId,
    });
    setOpen(false);
  };

  return (
    <DrawerShell title="Actions Required" subtitle="Review requests that paused the current session." open={open} onClose={() => setOpen(false)}>
      <div className="mb-4 flex items-center gap-2 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">
        <ShieldQuestion size={14} />
        <span>{pendingActions.length} action{pendingActions.length === 1 ? '' : 's'} required in the current session</span>
      </div>

      <div className="space-y-3">
        {pendingActions.map((action) => (
          <div key={action.id} className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-wg-text-primary">{action.title}</div>
                <div className="mt-1 text-xs text-wg-text-muted">{action.sessionTitle} · {action.runId}</div>
              </div>
              <span className="rounded border border-wg-honey/30 bg-wg-honey/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-honey">Action required</span>
            </div>

            <p className="text-sm leading-relaxed text-wg-text-secondary">{action.description}</p>
            <div className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 font-mono text-[11px] text-wg-text-muted">
              {action.boundary} · requested {action.requestedAt}
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button type="button" onClick={() => viewEvidence(action.id, action.runId)} disabled={!selectedProjectId} className="flex items-center gap-1.5 rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60">
                <ExternalLink size={13} /> Inspect
              </button>
              <button type="button" disabled={action.origin === 'fixture'} onClick={() => void decide(action.id, 'deny')} className="rounded border border-wg-danger/30 px-3 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/10 disabled:cursor-not-allowed disabled:opacity-60">Deny</button>
              <button type="button" disabled={action.origin === 'fixture'} onClick={() => void decide(action.id, 'approve')} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">Approve Once</button>
            </div>
          </div>
        ))}
        {pendingActions.length === 0 && (
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4 text-sm text-wg-text-muted">
            No action required for the current run.
          </div>
        )}
      </div>
    </DrawerShell>
  );
}

function DiagnosticsDrawer() {
  const open = useUIStore((state) => state.diagnosticsOpen);
  const setOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const server = useWaggleRuntimeStore((state) => state.server);
  const capabilities = useWaggleRuntimeStore((state) => state.capabilities);
  const doctor = useWaggleRuntimeStore((state) => state.doctor);
  const refreshDiagnostics = useWaggleRuntimeStore((state) => state.refreshDiagnostics);

  useEffect(() => {
    if (open && server.mode === 'live') {
      void refreshDiagnostics();
    }
  }, [open, refreshDiagnostics, server.mode]);

  const doctorText = doctor ? JSON.stringify(doctor).toLowerCase() : '';
  const governanceChecks = [
    {
      title: 'ProjectTemplate recipes',
      description: 'desktop-default / product-provider-default are creation recipes, not runtime Project types.',
      keywords: ['template', 'desktop-default', 'product-provider-default'],
    },
    {
      title: 'Default filesystem',
      description: 'waggle.filesystem resolves host_local or sandbox_virtual bindings for Project workspace operations.',
      keywords: ['filesystem', 'host_local', 'sandbox_virtual', 'fileSystemBinding'.toLowerCase()],
    },
    {
      title: 'Capability bindings',
      description: 'Project behavior is derived from bound capabilities and policies.',
      keywords: ['capability', 'capabilitybinding'],
    },
    {
      title: 'ProviderAvailability',
      description: 'Candidate provider scope is resolver input only, never a runtime tool allowlist.',
      keywords: ['provideravailability', 'provider_availability', 'availability', 'provider'],
    },
    {
      title: 'RunProviderSurface',
      description: 'Run-scoped active Provider capability snapshot referenced by RunPermissionBoundary.',
      keywords: ['runprovidersurface', 'provider_surface', 'surface', 'providerresolver'],
    },
    {
      title: 'Business effect evidence',
      description: 'Proposal, product confirmation, callback, and commit evidence pipeline.',
      keywords: ['business', 'proposal', 'commit', 'callback'],
    },
  ].map((check) => ({
    ...check,
    status: doctorText ? (check.keywords.some((keyword) => doctorText.includes(keyword)) ? 'reported' : 'not_reported') : 'waiting',
  }));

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
              <div className="mt-1 font-mono text-xs text-wg-text-primary">{server.url}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-wg-text-muted">Status</div>
              <div className={server.status === 'connected' ? 'mt-1 flex items-center gap-1.5 text-xs font-medium text-wg-text-secondary' : 'mt-1 flex items-center gap-1.5 text-xs font-medium text-wg-honey'}>
                {server.status === 'connected' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                {server.mode === 'fixture' ? 'Demo data' : server.status}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-wg-text-muted">Server Version</div>
              <div className="mt-1 font-mono text-xs text-wg-text-primary">{server.version}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-wg-text-muted">Protocol</div>
              <div className="mt-1 font-mono text-xs text-wg-text-primary">{server.protocolVersion}</div>
            </div>
          </div>
          {server.lastError && <div className="mt-4 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs text-wg-honey">{server.lastError}</div>}
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
          <h3 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <Cpu size={14} /> Runtime
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2">
              <span className="text-wg-text-secondary">Event stream</span>
              <span className={server.eventStream === 'sse' ? 'font-mono text-xs text-wg-text-secondary' : 'font-mono text-xs text-wg-honey'}>{server.eventStream}</span>
            </div>
            <div className="flex items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2">
              <span className="text-wg-text-secondary">Worker</span>
              <span className="font-mono text-xs text-wg-text-primary">{doctor ? 'Reported by doctor' : 'Unknown'}</span>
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
            {capabilities.map((capability) => (
              <div key={capability.title} className="flex items-center justify-between rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2">
                <div>
                  <div className="text-sm font-medium text-wg-text-primary">{capability.title}</div>
                  <div className="text-xs text-wg-text-muted">{capability.description}</div>
                </div>
                <span className={cn('text-xs font-medium', capability.status === 'ready' ? 'text-wg-text-secondary' : 'text-wg-honey')}>
                  {capability.status === 'ready' ? 'Ready' : capability.status === 'warning' ? 'Warning' : 'Unavailable'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
          <h3 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <ShieldQuestion size={14} /> Governance Surface
          </h3>
          <div className="space-y-2">
            {governanceChecks.map((check) => (
              <div key={check.title} className="flex items-center justify-between gap-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2">
                <div>
                  <div className="text-sm font-medium text-wg-text-primary">{check.title}</div>
                  <div className="text-xs text-wg-text-muted">{check.description}</div>
                </div>
                <span className={check.status === 'reported' ? 'flex-shrink-0 font-mono text-xs text-wg-text-secondary' : 'flex-shrink-0 font-mono text-xs text-wg-honey'}>
                  {check.status === 'reported' ? 'reported' : check.status === 'waiting' ? 'waiting' : 'not reported'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </DrawerShell>
  );
}

function ConnectControlPlaneDialog() {
  const open = useUIStore((state) => state.connectControlPlaneOpen);
  const setOpen = useUIStore((state) => state.setConnectControlPlaneOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const server = useWaggleRuntimeStore((state) => state.server);
  const setControlPlaneUrl = useWaggleRuntimeStore((state) => state.setControlPlaneUrl);
  const [serverUrl, setServerUrl] = useState(server.url || 'http://127.0.0.1:8787');
  const [authToken, setAuthToken] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setServerUrl(server.url || 'http://127.0.0.1:8787');
      setMessage(server.lastError ?? null);
    }
  }, [open, server.lastError, server.url]);

  if (!open) return null;

  const connect = async () => {
    const nextUrl = serverUrl.trim();
    if (!nextUrl) {
      setMessage('Server URL is required. The default local Control Plane URL is http://127.0.0.1:8787.');
      return;
    }

    setConnecting(true);
    setMessage(null);
    try {
      await setControlPlaneUrl(nextUrl, { authToken });
      setOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not connect to Waggle Control Plane.');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4" onClick={() => setOpen(false)}>
      <div className="w-full max-w-lg rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-medium text-wg-text-primary">Connect to Waggle Control Plane</h2>
            <p className="mt-1 text-sm text-wg-text-muted">Connect before sending tasks. Local default: <span className="font-mono text-wg-text-secondary">http://127.0.0.1:8787</span>.</p>
          </div>
          <button type="button" onClick={() => setOpen(false)} className="text-wg-text-muted hover:text-wg-text-primary">×</button>
        </div>

        <div className="grid gap-3">
          <label className="text-xs text-wg-text-muted">Server URL
            <input value={serverUrl} onChange={(event) => setServerUrl(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void connect(); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary focus:border-wg-honey focus:outline-none" />
          </label>
          <label className="text-xs text-wg-text-muted">Auth token, optional
            <input type="password" value={authToken} onChange={(event) => setAuthToken(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void connect(); }} placeholder="Optional Control Plane token" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary focus:border-wg-honey focus:outline-none" />
          </label>
        </div>

        {message && <div className="mt-3 rounded border border-wg-honey/30 bg-wg-honey/10 px-3 py-2 text-xs leading-relaxed text-wg-honey">{message}</div>}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => { setOpen(false); setDiagnosticsOpen(true); }} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">Diagnostics</button>
          <button type="button" onClick={() => setServerUrl('http://127.0.0.1:8787')} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">Use local default</button>
          <button type="button" onClick={() => void connect()} disabled={connecting} className="flex items-center gap-1 rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey hover:bg-wg-honey/15 disabled:cursor-wait disabled:opacity-60">
            <RotateCcw size={13} /> {connecting ? 'Connecting…' : 'Save and Connect'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function UtilityDrawers() {
  return (
    <>
      <PendingActionsDrawer />
      <DiagnosticsDrawer />
      <ConnectControlPlaneDialog />
    </>
  );
}
