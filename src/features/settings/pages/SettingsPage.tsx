import { useEffect, useState } from 'react';
import { CheckCircle2, Code2, Cpu, KeyRound, Plus, Server, ShieldCheck, TriangleAlert, Wrench } from 'lucide-react';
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
  const eventPreference = useWaggleRuntimeStore((state) => state.eventPreference);
  const setEventPreference = useWaggleRuntimeStore((state) => state.setEventPreference);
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
    <div className="h-full overflow-y-auto" data-settings-page>
      <div className="mx-auto max-w-5xl px-6 py-8 lg:px-8">
        <header className="border-b border-wg-border-subtle pb-6">
          <h1 className="text-xl font-semibold text-wg-text-primary">Desktop settings</h1>
          <p className="mt-1 text-sm text-wg-text-muted">Manage your connection, live updates, and model.</p>
        </header>

        <section className="border-b border-wg-border-subtle py-6" aria-labelledby="settings-connection-title">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 id="settings-connection-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary">
                <Server size={15} /> Connection
              </h2>
              <p className="mt-1 text-xs text-wg-text-muted">The server used for projects, sessions, and runs.</p>
            </div>
            <span className={server.status === 'connected' ? 'flex items-center gap-1.5 text-xs text-wg-success' : 'flex items-center gap-1.5 text-xs text-wg-honey'}>
              {server.status === 'connected' ? <CheckCircle2 size={14} /> : <TriangleAlert size={14} />}
              {server.status === 'connected' ? 'Connected' : 'Not connected'}
            </span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="settings-server-url" className="mb-1.5 block text-xs text-wg-text-secondary">Server URL</label>
              <input
                id="settings-server-url"
                type="url"
                value={serverUrlDraft}
                onChange={(event) => setServerUrlDraft(event.target.value)}
                spellCheck={false}
                className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-colors focus:border-wg-honey focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="settings-bearer-token" className="mb-1.5 flex items-center gap-1.5 text-xs text-wg-text-secondary"><KeyRound size={12} /> Bearer token</label>
              <input
                id="settings-bearer-token"
                type="password"
                value={tokenDraft}
                onChange={(event) => setTokenDraft(event.target.value)}
                placeholder="Optional"
                autoComplete="off"
                className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-colors focus:border-wg-honey focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-wg-text-muted">
              {window.waggleDesktop ? 'Stored securely on this device. Leave blank and save to clear it.' : 'Kept in memory for this browser session.'}
            </p>
            <button type="button" onClick={() => void saveConnection()} disabled={saving} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-4 py-2 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">
              {saving ? 'Saving…' : 'Save & Connect'}
            </button>
          </div>
          {message && <div role="status" aria-live="polite" className="mt-3 border-l-2 border-wg-border-default pl-3 text-xs text-wg-text-secondary">{message}</div>}
        </section>

        <section className="flex flex-wrap items-center justify-between gap-4 border-b border-wg-border-subtle py-6" aria-labelledby="settings-live-updates-title">
          <div>
            <h2 id="settings-live-updates-title" className="text-sm font-medium text-wg-text-primary">Live updates</h2>
            <p className="mt-1 text-xs text-wg-text-muted">Automatic works best for most networks.</p>
          </div>
          <div className="inline-flex rounded-md border border-wg-border-default bg-wg-bg-surface p-0.5" role="group" aria-label="Live update transport">
            <button type="button" onClick={() => setEventPreference('auto')} aria-pressed={eventPreference === 'auto'} title="Prefer live streaming and recover automatically" className={eventPreference === 'auto' ? 'rounded px-3 py-1.5 text-xs font-medium text-wg-text-primary bg-wg-bg-elevated' : 'rounded px-3 py-1.5 text-xs text-wg-text-muted hover:text-wg-text-primary'}>Automatic</button>
            <button type="button" onClick={() => setEventPreference('polling')} aria-pressed={eventPreference === 'polling'} title="Use periodic updates for restrictive networks" className={eventPreference === 'polling' ? 'rounded px-3 py-1.5 text-xs font-medium text-wg-text-primary bg-wg-bg-elevated' : 'rounded px-3 py-1.5 text-xs text-wg-text-muted hover:text-wg-text-primary'}>Polling only</button>
          </div>
        </section>

        <section className="border-b border-wg-border-subtle py-6" aria-labelledby="settings-models-title">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 id="settings-models-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary">
                <Cpu size={15} /> Models
              </h2>
              <p className="mt-1 text-xs text-wg-text-muted">Selected for new runs: <span className="text-wg-text-secondary">{modelLabel}</span></p>
            </div>
            <div className="flex items-center gap-2">
              <ModelSelectorPopover />
              <button type="button" onClick={() => setConnectProviderOpen(true)} className="flex items-center gap-1.5 rounded border border-wg-border-default px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                <Plus size={13} /> Add provider
              </button>
            </div>
          </div>
          <div className="divide-y divide-wg-border-subtle border-y border-wg-border-subtle">
            {modelProviders.map((provider) => (
              <div key={provider.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-wg-text-primary">{provider.name}</span>
                    <span className={provider.status === 'connected' || provider.status === 'local' ? 'text-[10px] font-medium text-wg-success' : 'text-[10px] font-medium text-wg-honey'}>{provider.status.replaceAll('_', ' ')}</span>
                  </div>
                  <div className="mt-1 truncate text-xs text-wg-text-muted">{provider.models.map((model) => model.displayName).join(', ') || 'No models available'}</div>
                </div>
                <span className="text-xs text-wg-text-muted">
                  {provider.status === 'local'
                    ? 'No key required'
                    : provider.credentialSource === 'env'
                      ? 'Environment variable'
                      : provider.credentialSource === 'waggle_auth'
                        ? 'Stored on this device'
                        : 'Not configured'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="flex items-center justify-between gap-4 border-b border-wg-border-subtle py-6" aria-labelledby="settings-developer-mode-title">
          <div>
            <h2 id="settings-developer-mode-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><Code2 size={15} /> Developer Mode</h2>
            <p className="mt-1 text-xs text-wg-text-muted">Show identifiers, governance records, and advanced runtime details.</p>
          </div>
          <button type="button" role="switch" aria-label="Developer Mode" aria-checked={developerMode} onClick={toggleDeveloperMode} className={developerMode ? 'relative h-6 w-11 shrink-0 rounded-full border border-wg-honey bg-wg-honey/25 transition-colors' : 'relative h-6 w-11 shrink-0 rounded-full border border-wg-border-default bg-wg-bg-surface transition-colors'}>
            <span className={developerMode ? 'absolute left-[22px] top-[3px] h-4 w-4 rounded-full bg-wg-honey transition-[left]' : 'absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-wg-text-muted transition-[left]'} />
          </button>
        </section>

        {developerMode && (
          <section className="border-b border-wg-border-subtle py-6" aria-labelledby="settings-advanced-runtime-title">
            <h2 id="settings-advanced-runtime-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><Wrench size={15} /> Advanced runtime</h2>
            <dl className="mt-4 divide-y divide-wg-border-subtle border-y border-wg-border-subtle text-xs">
              <div className="grid gap-1 py-3 sm:grid-cols-[180px_1fr]"><dt className="text-wg-text-muted">Event transport</dt><dd className="font-mono text-wg-text-secondary">{server.mode === 'fixture' ? 'demo data' : server.mode === 'offline' ? 'unavailable while disconnected' : eventPreference === 'polling' ? 'ordered polling' : 'SSE with ordered polling fallback'}</dd></div>
              <div className="grid gap-1 py-3 sm:grid-cols-[180px_1fr]"><dt className="text-wg-text-muted">Credential storage</dt><dd className="font-mono text-wg-text-secondary">{diagnostics?.secureTokenStore ?? (window.waggleDesktop ? 'checking' : 'memory only')}</dd></div>
              <div className="grid gap-1 py-3 sm:grid-cols-[180px_1fr]"><dt className="text-wg-text-muted">Local sidecar</dt><dd className="text-wg-text-secondary">Not available</dd></div>
              {diagnostics?.waggleConfigPath && <div className="grid gap-1 py-3 sm:grid-cols-[180px_1fr]"><dt className="text-wg-text-muted">Model configuration</dt><dd className="break-all font-mono text-wg-text-secondary">{diagnostics.waggleConfigPath}</dd></div>}
              {diagnostics?.waggleAuthPath && <div className="grid gap-1 py-3 sm:grid-cols-[180px_1fr]"><dt className="text-wg-text-muted">Local model credentials</dt><dd className="break-all font-mono text-wg-text-secondary">{diagnostics.waggleAuthPath}</dd></div>}
            </dl>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <div>
                <h3 className="text-xs font-medium text-wg-text-secondary">Local folder boundary</h3>
                <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">Selected local folders must be visible to the Control Plane process. Container paths are never substituted silently.</p>
              </div>
              <div>
                <h3 className="text-xs font-medium text-wg-text-secondary">Product integrations</h3>
                <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">Product users receive business-level confirmation. Tool names, provider details, and raw governance records remain developer-only.</p>
              </div>
            </div>
          </section>
        )}

        <section className="py-6" aria-labelledby="settings-troubleshooting-title">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="settings-troubleshooting-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><ShieldCheck size={15} /> Troubleshooting</h2>
              <p className="mt-1 text-xs text-wg-text-muted">Check connection health and compatibility.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setDiagnosticsOpen(true)} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                Open diagnostics
              </button>
              <Link to="/compatibility" className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                Compatibility
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
