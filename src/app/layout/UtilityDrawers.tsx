import { useEffect, useState, type ReactNode } from 'react';
import { Activity, AlertTriangle, Check, CheckCircle2, Copy, Cpu, ExternalLink, Server, ShieldQuestion, X } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { ControlPlaneConnectionDialog } from '@/features/projects/components/ControlPlaneConnectionDialog';
import { evaluateConfirmationReview } from '@/features/runs/confirmation-review';
import { cn } from '@/shared/lib/cn';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import { buildSafeDiagnosticsReport } from '@/shared/security/diagnostics-report';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

function DrawerShell({ title, subtitle, open, onClose, children }: { title: string; subtitle: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const titleId = `drawer-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const { containerRef, onKeyDown } = useModalFocus<HTMLElement>({ open, onClose });
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-wg-bg-app/40 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="h-full w-[420px] max-w-[calc(100vw-48px)] border-l border-wg-border-subtle bg-wg-bg-panel shadow-2xl"
      >
        <div className="flex h-14 items-center justify-between border-b border-wg-border-subtle px-5">
          <div>
            <h2 id={titleId} className="text-sm font-medium text-wg-text-primary">{title}</h2>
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

function ActionsRequiredDrawer() {
  const open = useUIStore((state) => state.pendingActionsOpen);
  const setOpen = useUIStore((state) => state.setPendingActionsOpen);
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const setSelectedObject = useUIStore((state) => state.setSelectedObject);
  const developerMode = useUIStore((state) => state.developerMode);
  const server = useWaggleRuntimeStore((state) => state.server);
  const pendingActions = useWaggleRuntimeStore((state) => state.pendingActions);
  const projectChanges = useWaggleRuntimeStore((state) => state.projectChanges);
  const confirmationDecisionsInFlight = useWaggleRuntimeStore((state) => state.confirmationDecisionsInFlight);
  const refreshPendingActions = useWaggleRuntimeStore((state) => state.refreshPendingActions);
  const decidePendingAction = useWaggleRuntimeStore((state) => state.decidePendingAction);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      void refreshPendingActions(selectedRunId);
    }
  }, [open, refreshPendingActions, selectedRunId]);

  const decide = async (runId: string, confirmationId: string, decision: 'approve' | 'deny') => {
    if (server.mode !== 'live' || server.status !== 'connected') return;
    setDecisionError(null);
    try {
      await decidePendingAction(runId, confirmationId, decision);
    } catch (error) {
      setDecisionError(error instanceof Error ? error.message : `Unable to ${decision} confirmation.`);
    }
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
      {decisionError && <div className="mb-4 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs text-wg-danger" role="alert">{decisionError}</div>}

      <div className="space-y-3">
        {pendingActions.map((action) => {
          const decisionInFlight = confirmationDecisionsInFlight[action.id];
          const review = evaluateConfirmationReview(action, projectChanges.changes);
          return (
          <div key={action.id} aria-busy={Boolean(decisionInFlight)} className="rounded-xl border border-wg-border-subtle bg-wg-bg-surface p-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-wg-text-primary">{action.title}</div>
                <div className="mt-1 text-xs text-wg-text-muted">{action.sessionTitle}</div>
              </div>
              <span className="rounded border border-wg-honey/30 bg-wg-honey/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-wg-honey">Action required</span>
            </div>

            <p className="text-sm leading-relaxed text-wg-text-secondary">{action.description}</p>
            {action.target && action.target !== 'pending-change' && <div className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 font-mono text-[11px] text-wg-text-muted">{action.target}</div>}
            {developerMode && <div className="mt-2 font-mono text-[10px] text-wg-text-faint">runId={action.runId} · boundary={action.boundary} · requested={action.requestedAt}</div>}
            {!review.ready && <div className="mt-3 rounded border border-wg-honey/25 bg-wg-honey/10 px-3 py-2 text-xs leading-relaxed text-wg-honey" role="status">{review.reason}</div>}
            {action.origin === 'fixture' && <div className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 text-xs leading-relaxed text-wg-text-muted">Demo actions are illustrative and cannot be submitted to a live Control Plane.</div>}

            <div className="mt-4 flex items-center justify-end gap-2">
              <button type="button" onClick={() => viewEvidence(action.id, action.runId)} disabled={!selectedProjectId} className="flex items-center gap-1.5 rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-60">
                <ExternalLink size={13} /> Review
              </button>
              <button type="button" disabled={action.origin === 'fixture' || Boolean(decisionInFlight)} onClick={() => void decide(action.runId, action.id, 'deny')} className="rounded border border-wg-danger/30 px-3 py-1.5 text-xs font-medium text-wg-danger transition-colors hover:bg-wg-danger/10 disabled:cursor-not-allowed disabled:opacity-60">{decisionInFlight === 'deny' ? 'Denying…' : 'Deny'}</button>
              <button type="button" disabled={action.origin === 'fixture' || Boolean(decisionInFlight) || !review.ready} onClick={() => void decide(action.runId, action.id, 'approve')} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">{decisionInFlight === 'approve' ? 'Approving…' : 'Approve Once'}</button>
            </div>
            {decisionInFlight && <div className="mt-2 text-[11px] text-wg-text-muted" role="status">Submitting decision to the Control Plane…</div>}
          </div>
          );
        })}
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
  const setConnectControlPlaneOpen = useUIStore((state) => state.setConnectControlPlaneOpen);
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const selectedRunId = useUIStore((state) => state.selectedRunId);
  const server = useWaggleRuntimeStore((state) => state.server);
  const bootstrap = useWaggleRuntimeStore((state) => state.bootstrap);
  const compatibility = useWaggleRuntimeStore((state) => state.compatibility);
  const capabilities = useWaggleRuntimeStore((state) => state.capabilities);
  const doctor = useWaggleRuntimeStore((state) => state.doctor);
  const runTransports = useWaggleRuntimeStore((state) => state.runTransports);
  const eventPreference = useWaggleRuntimeStore((state) => state.eventPreference);
  const refreshDiagnostics = useWaggleRuntimeStore((state) => state.refreshDiagnostics);
  const setControlPlaneUrl = useWaggleRuntimeStore((state) => state.setControlPlaneUrl);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    if (open) {
      setCopyStatus('idle');
      if (server.mode === 'live') void refreshDiagnostics();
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
      description: 'waggle.filesystem resolves process_local or managed_workspace bindings; local folder Projects require the Control Plane or sidecar to directly see the selected machine path.',
      keywords: ['filesystem', 'process_local', 'managed_workspace', 'desktop_local', 'fileSystemBinding'.toLowerCase()],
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

  const copyDiagnostics = async () => {
    const report = buildSafeDiagnosticsReport({
      serverUrl: server.url,
      server,
      selection: { projectId: selectedProjectId, sessionId: selectedSessionId, runId: selectedRunId },
      activeRunTransport: selectedRunId ? runTransports[selectedRunId] : undefined,
      runTransports,
      eventPreference,
      capabilities,
      bootstrap,
      compatibility,
      doctor,
    });

    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  };

  const retryConnection = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      await setControlPlaneUrl(server.url);
    } catch {
      // Runtime state owns the redacted connection error shown below.
    } finally {
      setReconnecting(false);
    }
  };

  const editConnection = () => {
    setOpen(false);
    setConnectControlPlaneOpen(true);
  };

  return (
    <DrawerShell title="Connection & Runtime" subtitle="Control Plane, stream, worker, and capability status." open={open} onClose={() => setOpen(false)}>
      <div className="space-y-4">
        <div className="flex min-h-8 items-center justify-end gap-2">
          {copyStatus === 'failed' && <span className="text-xs text-wg-danger" role="alert">Copy failed</span>}
          {server.status !== 'connected' && (
            <button type="button" onClick={() => void retryConnection()} disabled={reconnecting} className="rounded border border-wg-border-default px-2.5 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary disabled:cursor-wait disabled:opacity-60">
              {reconnecting ? 'Retrying…' : 'Retry connection'}
            </button>
          )}
          <button type="button" onClick={editConnection} className="rounded border border-wg-border-default px-2.5 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">
            Edit connection
          </button>
          <button type="button" onClick={() => void copyDiagnostics()} aria-label={copyStatus === 'copied' ? 'Diagnostics copied' : 'Copy diagnostics'} aria-live="polite" title="Copy diagnostics" className="flex items-center gap-1.5 rounded border border-wg-border-default px-2.5 py-1.5 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-elevated hover:text-wg-text-primary">
            {copyStatus === 'copied' ? <Check size={13} /> : <Copy size={13} />}
            {copyStatus === 'copied' ? 'Copied' : 'Copy diagnostics'}
          </button>
        </div>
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
                {server.mode === 'fixture' ? 'Demo data' : server.mode === 'offline' ? 'Unavailable' : server.status}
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
          {server.lastError && <div role="alert" className="mt-4 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs text-wg-danger">{server.lastError}</div>}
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
              <span className="text-wg-text-secondary">Live update preference</span>
              <span className="font-mono text-xs text-wg-text-primary">{eventPreference === 'polling' ? 'polling only' : 'automatic'}</span>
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

export function UtilityDrawers() {
  return (
    <>
      <ActionsRequiredDrawer />
      <DiagnosticsDrawer />
      <ControlPlaneConnectionDialog />
    </>
  );
}
