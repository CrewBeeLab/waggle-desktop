import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Code2, Cpu, Database, KeyRound, Plug, Server, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ModelSelectorPopover, useSelectedModelLabel } from '@/features/models/components/ModelProviderControls';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

interface DesktopDiagnosticsView {
  waggleConfigPath?: string;
  waggleAuthPath?: string;
  secureTokenStore: 'electron-safe-storage' | 'unavailable';
  sidecar: {
    status: 'not_implemented_p0';
  };
}

export function SettingsPage() {
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const toggleDeveloperMode = useUIStore((state) => state.toggleDeveloperMode);
  const modelProviders = useUIStore((state) => state.modelProviders);
  const setConnectProviderOpen = useUIStore((state) => state.setConnectProviderOpen);
  const modelLabel = useSelectedModelLabel();
  const server = useWaggleRuntimeStore((state) => state.server);
  const setControlPlaneUrl = useWaggleRuntimeStore((state) => state.setControlPlaneUrl);
  const [serverUrlDraft, setServerUrlDraft] = useState(server.url);
  const [tokenDraft, setTokenDraft] = useState('');
  const [diagnostics, setDiagnostics] = useState<DesktopDiagnosticsView | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setServerUrlDraft(server.url);
  }, [server.url]);

  useEffect(() => {
    let cancelled = false;

    const loadDesktopState = async () => {
      if (!window.waggleDesktop) return;

      const [desktopDiagnostics, activeProfile] = await Promise.all([
        window.waggleDesktop.app.getDiagnostics(),
        window.waggleDesktop.serverProfiles.getActive(),
      ]);
      const token = activeProfile ? await window.waggleDesktop.secureToken.get(activeProfile.id) : undefined;

      if (!cancelled) {
        setDiagnostics(desktopDiagnostics);
        setTokenDraft(token ?? '');
      }
    };

    void loadDesktopState().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const saveConnection = async () => {
    const nextUrl = serverUrlDraft.trim();
    if (!nextUrl) {
      setMessage('Control Plane server URL is required.');
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      await setControlPlaneUrl(nextUrl, { authToken: tokenDraft });
      setMessage(window.waggleDesktop ? 'Saved to Desktop server profile and secure token store.' : 'Saved web preview server URL; token kept in memory only.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save connection profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header>
          <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-honey">
            <ShieldCheck size={14} /> Desktop Settings
          </div>
          <h1 className="text-2xl font-medium tracking-tight text-wg-text-primary">Reference Client Configuration</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-wg-text-muted">
            Waggle Desktop remains a thin shell. Renderer uses @crewbeelab/waggle-sdk over HTTP/SSE; Electron only stores local profile metadata, secure tokens, dialogs, notifications, and P1 sidecar lifecycle seams.
          </p>
        </header>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <h2 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <Server size={14} /> Control Plane Profile
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] text-wg-text-muted">Server URL</label>
              <input
                type="text"
                value={serverUrlDraft}
                onChange={(event) => setServerUrlDraft(event.target.value)}
                className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] text-wg-text-muted"><KeyRound size={12} /> Bearer token</label>
              <input
                type="password"
                value={tokenDraft}
                onChange={(event) => setTokenDraft(event.target.value)}
                placeholder="Optional Control Plane token"
                className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-all focus:border-wg-honey focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="text-xs text-wg-text-muted">
              {window.waggleDesktop ? 'Token is stored through Electron safeStorage. Leave blank and save to clear it.' : 'Web preview does not persist tokens to localStorage.'}
            </div>
            <button type="button" onClick={() => void saveConnection()} disabled={saving} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-4 py-2 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">
              {saving ? 'Saving…' : 'Save & Connect'}
            </button>
          </div>
          {message && <div className="mt-4 rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-secondary">{message}</div>}
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><Cpu size={13} /> Runtime</div>
            <div className="font-mono text-sm text-wg-text-primary">{server.mode === 'fixture' ? 'Demo data' : 'SDK over HTTP/SSE'}</div>
          </div>
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4">
            <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Secure token store</div>
            <div className={diagnostics?.secureTokenStore === 'electron-safe-storage' ? 'flex items-center gap-1.5 text-sm font-medium text-wg-text-secondary' : 'flex items-center gap-1.5 text-sm font-medium text-wg-honey'}>
              {diagnostics?.secureTokenStore === 'electron-safe-storage' ? <CheckCircle2 size={14} /> : <TriangleAlert size={14} />}
              {diagnostics?.secureTokenStore ?? (window.waggleDesktop ? 'loading' : 'web-memory-only')}
            </div>
          </div>
          <div className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4">
            <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Sidecar</div>
            <div className="font-mono text-sm text-wg-honey">P1 / not implemented in P0</div>
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
                <Cpu size={14} /> Models & Providers
              </h2>
              <p className="max-w-3xl text-sm leading-relaxed text-wg-text-muted">
                Desktop reads and writes Waggle OpenCode-like model config, stores local secrets in Waggle auth fallback, and injects run-scoped credentials. Current model: <span className="text-wg-text-secondary">{modelLabel}</span>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ModelSelectorPopover />
              <button type="button" onClick={() => setConnectProviderOpen(true)} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15">
                Model settings
              </button>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {modelProviders.map((provider) => (
              <div key={provider.id} className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-wg-text-primary">{provider.name}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-wg-text-faint">{provider.baseURL ?? provider.kind}</div>
                  </div>
                  <span className={provider.status === 'connected' || provider.status === 'local' ? 'rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-success' : 'rounded px-1.5 py-0.5 text-[10px] font-medium text-wg-honey'}>{provider.status.replace('_', ' ')}</span>
                </div>
                <div className="mt-3 grid gap-1 text-xs text-wg-text-muted">
                  <span>Models: {provider.models.map((model) => model.displayName).join(', ')}</span>
                <span>Credential: {provider.credentialSource === 'env' ? `env ${provider.keyFingerprint ?? provider.credentialEnvKey}` : provider.credentialSource === 'waggle_auth' ? `local auth ${provider.keyFingerprint ?? 'missing key'}` : provider.keyFingerprint ?? (provider.status === 'local' ? 'local / no key' : 'not saved')}</span>
              </div>
            </div>
          ))}
          </div>
          {diagnostics?.waggleConfigPath && (
            <div className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-[11px] text-wg-text-muted">
              Config: <span className="font-mono text-wg-text-secondary">{diagnostics.waggleConfigPath}</span><br />
              Local auth fallback: <span className="font-mono text-wg-text-secondary">{diagnostics.waggleAuthPath}</span>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <h2 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <Plug size={14} /> Default Agent
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Run default</div>
              <div className="text-sm font-medium text-wg-text-primary">Control Plane default or selected package agent</div>
              <p className="mt-2 text-xs leading-relaxed text-wg-text-muted">Desktop sends the selected agentPackageId and agentId when provided. If no explicit agent is selected, the server resolves the default package and root agent, then records the resolved IDs in trace and evidence.</p>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Protocol</div>
              <div className="text-sm text-wg-text-secondary">RunRequest supports optional agentPackageId and agentId.</div>
              <div className="mt-1 font-mono text-[10px] text-wg-text-faint">no entrypointId · no memberId · no mode routing</div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
                <Code2 size={14} /> Developer Mode
              </h2>
              <p className="max-w-3xl text-sm leading-relaxed text-wg-text-muted">
                Shows Waggle internal governance records such as RunPermissionBoundary, trace events, audit bundles, provider debug payloads, raw IDs, and fixture details. Normal task work does not require it.
              </p>
            </div>
            <button
              type="button"
              onClick={toggleDeveloperMode}
              className={developerMode ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-4 py-2 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15' : 'rounded border border-wg-border-subtle bg-wg-bg-surface px-4 py-2 text-xs font-medium text-wg-text-secondary transition-colors hover:text-wg-text-primary'}
            >
              {developerMode ? 'Developer Mode On' : 'Turn on Developer Mode'}
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <h2 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <ShieldCheck size={14} /> Client Integration Baseline
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><Database size={13} /> Project creation</div>
              <div className="text-sm text-wg-text-secondary">Desktop creates typeless Projects with <span className="font-mono text-wg-text-primary">templateId=desktop-default</span> and a <span className="font-mono text-wg-text-primary">filesystem</span> config for either the selected machine folder or a managed workspace.</div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><Plug size={13} /> Capability model</div>
              <div className="text-sm text-wg-text-secondary">process_local means the current Control Plane or Desktop sidecar process must directly see the selected folder; Docker container paths are never used as a silent substitute.</div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><ShieldCheck size={13} /> Direct Mode ask</div>
              <div className="text-sm text-wg-text-secondary">Waggle Desktop may show tool/path/diff risk asks; product-owned business confirmations remain outside this Desktop UI.</div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><Plug size={13} /> Dynamic provider surface</div>
              <div className="text-sm text-wg-text-secondary">ProviderAvailability is candidate scope only. Tool Proxy uses the run-scoped RunProviderSurface plus RunPermissionBoundary.</div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted"><Cpu size={13} /> Thin shell</div>
              <div className="text-sm text-wg-text-secondary">Renderer uses SDK HTTP/SSE only. Electron is limited to server profiles, safe token storage, dialogs, notifications, and P1 sidecar seams.</div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <h2 className="mb-4 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
            <BookOpen size={14} /> Product Mode Reference
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Business confirmation</div>
              <div className="text-sm text-wg-text-secondary">Product users should see business-level proposal cards, not Waggle tool names, boundary records, or raw provider payloads.</div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Evidence association</div>
              <div className="text-sm text-wg-text-secondary">Developer views can show BusinessEffectProposal, ProductConfirmationDecision, ProductCommitResult, callbacks, and audit links for product integration debugging.</div>
            </div>
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">Proposal-commit split</div>
              <div className="text-sm text-wg-text-secondary">Agent output remains a proposal. Product Backend performs deterministic commit and reports ProductCommitRecord for evidence linkage.</div>
            </div>
          </div>
          {!developerMode && <p className="mt-3 text-xs text-wg-text-muted">Turn on Developer Mode to inspect raw reference records. Keep ordinary product UX at business language level.</p>}
        </section>

        <section className="rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-wg-text-secondary">
              <TriangleAlert size={14} /> Doctor
            </h2>
            <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
              Open Connection & Runtime Drawer
            </button>
            <Link to="/compatibility" className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
              Open Compatibility Page
            </Link>
          </div>
          {developerMode ? (
            <pre className="overflow-x-auto rounded border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[10px] leading-relaxed text-wg-text-secondary">
              {JSON.stringify({ server, desktop: diagnostics ?? 'web-preview' }, null, 2)}
            </pre>
          ) : (
            <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3 text-sm leading-relaxed text-wg-text-muted">
              Doctor summarizes what is working, what needs attention, and how to fix it. Raw diagnostics are hidden until Developer Mode is enabled.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
