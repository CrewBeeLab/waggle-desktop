import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, Code2, Cpu, KeyRound, Plus, RefreshCw, Server, ShieldCheck, TriangleAlert, Wrench } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useUIStore } from '@/app/state/ui-store';
import { ModelSelectorPopover, useSelectedModelLabel } from '@/features/models/components/ModelProviderControls';
import { formatModelConnectionError } from '@/features/models/components/ServerModelConnectionDialog';
import { persistTaskNotificationPreferences, readTaskNotificationPreferences, type TaskNotificationMode } from '@/features/notifications/task-notifications';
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
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const developerMode = useUIStore((state) => state.developerMode);
  const toggleDeveloperMode = useUIStore((state) => state.toggleDeveloperMode);
  const modelProviders = useUIStore((state) => state.modelProviders);
  const serverModelConnections = useUIStore((state) => state.serverModelConnections);
  const setConnectProviderOpen = useUIStore((state) => state.setConnectProviderOpen);
  const setDeviceModelProviderTarget = useUIStore((state) => state.setDeviceModelProviderTarget);
  const setServerConnectionTarget = useUIStore((state) => state.setServerModelConnectionTarget);
  const modelDiscoveryStatus = useUIStore((state) => state.modelDiscoveryStatus);
  const modelDiscoveryMessage = useUIStore((state) => state.modelDiscoveryMessage);
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const modelLabel = useSelectedModelLabel();
  const requestedSection = searchParams.get('focus');
  const requestedReturnTo = (location.state as { returnTo?: unknown } | null)?.returnTo;
  const returnTo = typeof requestedReturnTo === 'string' && requestedReturnTo.startsWith('/workbench/') ? requestedReturnTo : undefined;
  const server = useWaggleRuntimeStore((state) => state.server);
  const eventPreference = useWaggleRuntimeStore((state) => state.eventPreference);
  const setEventPreference = useWaggleRuntimeStore((state) => state.setEventPreference);
  const setControlPlaneUrl = useWaggleRuntimeStore((state) => state.setControlPlaneUrl);
  const clearControlPlaneToken = useWaggleRuntimeStore((state) => state.clearControlPlaneToken);
  const runtimeClient = useWaggleRuntimeStore((state) => state.client);
  const [serverUrlDraft, setServerUrlDraft] = useState(server.url);
  const [tokenDraft, setTokenDraft] = useState('');
  const [diagnostics, setDiagnostics] = useState<DesktopDiagnosticsView | null>(null);
  const [saving, setSaving] = useState(false);
  const [clearingToken, setClearingToken] = useState(false);
  const [hasStoredToken, setHasStoredToken] = useState(false);
  const [notificationSupported, setNotificationSupported] = useState<boolean | null>(null);
  const [taskNotificationPreferences, setTaskNotificationPreferences] = useState(readTaskNotificationPreferences);
  const [message, setMessage] = useState<string | null>(null);
  const [serverConnectionMutationId, setServerConnectionMutationId] = useState<string | null>(null);
  const [serverConnectionMessage, setServerConnectionMessage] = useState<string | null>(null);
  const [catalogExpanded, setCatalogExpanded] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const catalogBrowseRef = useRef<HTMLButtonElement>(null);
  const catalogSearchRef = useRef<HTMLInputElement>(null);
  const configuredModelProviders = modelProviders.filter((provider) => provider.source !== 'server-catalog');
  const catalogModelProviders = modelProviders.filter((provider) => provider.source === 'server-catalog');
  const normalizedCatalogQuery = catalogQuery.trim().toLowerCase();
  const visibleCatalogProviders = normalizedCatalogQuery
    ? catalogModelProviders.filter((provider) => `${provider.name} ${provider.models.map((model) => `${model.displayName} ${model.modelId}`).join(' ')}`.toLowerCase().includes(normalizedCatalogQuery))
    : catalogModelProviders;

  const setTaskNotificationMode = (mode: TaskNotificationMode) => {
    const preferences = { ...taskNotificationPreferences, mode };
    persistTaskNotificationPreferences(preferences);
    setTaskNotificationPreferences(preferences);
  };

  const setTaskNotificationShowNames = (showNames: boolean) => {
    const preferences = { ...taskNotificationPreferences, showNames };
    persistTaskNotificationPreferences(preferences);
    setTaskNotificationPreferences(preferences);
  };

  useEffect(() => {
    setServerUrlDraft(server.url);
  }, [server.url]);

  useEffect(() => {
    if (requestedSection !== 'models') return undefined;
    let cancelled = false;
    const focusModels = () => {
      if (cancelled) return;
      const heading = document.getElementById('settings-models-title');
      heading?.scrollIntoView({ block: 'start' });
      heading?.focus({ preventScroll: true });
    };
    window.queueMicrotask(focusModels);
    const frame = window.requestAnimationFrame(focusModels);
    const timer = window.setTimeout(focusModels, 100);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [requestedSection]);

  useEffect(() => {
    let cancelled = false;

    const loadDesktopState = async () => {
      if (!window.waggleDesktop) return;

      const [desktopDiagnostics, activeProfile, supportsNotifications] = await Promise.all([
        window.waggleDesktop.app.getDiagnostics(),
        window.waggleDesktop.serverProfiles.getActive(),
        window.waggleDesktop.notification.isSupported(),
      ]);
      const storedToken = activeProfile ? await window.waggleDesktop.secureToken.has(activeProfile.id) : false;

      if (!cancelled) {
        setDiagnostics(desktopDiagnostics);
        setHasStoredToken(storedToken);
        setNotificationSupported(supportsNotifications);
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
      const replacementToken = tokenDraft.trim();
      await setControlPlaneUrl(nextUrl, replacementToken ? { authToken: replacementToken } : undefined);
      if (replacementToken) setHasStoredToken(true);
      setTokenDraft('');
      setMessage(window.waggleDesktop ? 'Connection saved. A new token was stored securely only when entered.' : 'Connection saved. A new token is kept in memory only when entered.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save connection profile.');
    } finally {
      setSaving(false);
    }
  };

  const clearSavedToken = async () => {
    setClearingToken(true);
    setMessage(null);
    try {
      await clearControlPlaneToken();
      setTokenDraft('');
      setHasStoredToken(false);
      const connection = useWaggleRuntimeStore.getState().server;
      setMessage(connection.status === 'connected'
        ? 'Saved token cleared. This Control Plane accepts a connection without it.'
        : 'Saved token cleared. Enter a new token to reconnect to this Control Plane.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to clear the saved token.');
    } finally {
      setClearingToken(false);
    }
  };

  const setServerConnectionStatus = async (connectionId: string, status: 'active' | 'disabled') => {
    setServerConnectionMutationId(connectionId);
    setServerConnectionMessage(null);
    try {
      await runtimeClient.sdk.models.setConnectionStatus(connectionId, status);
      await refreshModelProvidersFromControlPlane(runtimeClient.sdk.models);
    } catch (error) {
      setServerConnectionMessage(formatModelConnectionError(error));
      if ((error as { code?: string }).code === 'model_connection_not_found') {
        await refreshModelProvidersFromControlPlane(runtimeClient.sdk.models);
      }
    } finally {
      setServerConnectionMutationId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto" data-settings-page>
      <div className="mx-auto max-w-5xl px-6 py-8 lg:px-8">
        <header className="sticky top-0 z-10 -mx-2 flex flex-wrap items-start justify-between gap-4 border-b border-wg-border-subtle bg-wg-bg-base/95 px-2 pb-4 pt-1 backdrop-blur">
          <div>
            <h1 className="text-xl font-semibold text-wg-text-primary">Desktop settings</h1>
            <p className="mt-1 text-sm text-wg-text-muted">Manage your connection, live updates, and model.</p>
          </div>
          {returnTo && <Link to={returnTo} data-settings-return-to-task className="rounded border border-wg-border-default px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">Back to task</Link>}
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
                placeholder={hasStoredToken ? 'Saved token configured — enter only to replace' : 'Optional'}
                autoComplete="off"
                className="w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary transition-colors focus:border-wg-honey focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-wg-text-muted">
              {window.waggleDesktop ? 'Stored securely on this device. Leaving this blank keeps the saved token.' : 'Kept in memory for this browser session.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {hasStoredToken && window.waggleDesktop && (
                <button type="button" onClick={() => void clearSavedToken()} disabled={saving || clearingToken} className="rounded border border-wg-border-default px-3 py-2 text-xs text-wg-text-secondary transition-colors hover:border-wg-danger/40 hover:text-wg-danger disabled:cursor-not-allowed disabled:opacity-60">
                  {clearingToken ? 'Clearing…' : 'Clear saved token'}
                </button>
              )}
              <button type="button" onClick={() => void saveConnection()} disabled={saving || clearingToken} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-4 py-2 text-xs font-medium text-wg-honey transition-colors hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">
                {saving ? 'Saving…' : 'Save & Connect'}
              </button>
            </div>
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

        <section className="border-b border-wg-border-subtle py-6" aria-labelledby="settings-task-notifications-title" data-task-notification-settings>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <h2 id="settings-task-notifications-title" className="flex items-center gap-2 text-sm font-medium text-wg-text-primary"><Bell size={15} /> Task notifications</h2>
              <p className="mt-1 text-xs leading-relaxed text-wg-text-muted">Get a desktop alert when a background task needs approval, completes, fails, stops, or times out.</p>
            </div>
            <div className="inline-flex rounded-md border border-wg-border-default bg-wg-bg-surface p-0.5" role="group" aria-label="Task notification delivery">
              {([
                ['off', 'Off'],
                ['background', 'When unfocused'],
                ['always', 'Always'],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTaskNotificationMode(mode)}
                  aria-pressed={taskNotificationPreferences.mode === mode}
                  disabled={notificationSupported !== true}
                  className={taskNotificationPreferences.mode === mode ? 'rounded bg-wg-bg-elevated px-3 py-1.5 text-xs font-medium text-wg-text-primary' : 'rounded px-3 py-1.5 text-xs text-wg-text-muted hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50'}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-md border border-wg-border-subtle bg-wg-bg-surface/50 px-3 py-3">
            <div>
              <div className="text-xs font-medium text-wg-text-secondary">Show task names</div>
              <p className="mt-0.5 text-[11px] text-wg-text-muted">Off by default because task names may contain private project details.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Show task names in notifications"
              aria-checked={taskNotificationPreferences.showNames}
              disabled={taskNotificationPreferences.mode === 'off' || notificationSupported !== true}
              onClick={() => setTaskNotificationShowNames(!taskNotificationPreferences.showNames)}
              className={taskNotificationPreferences.showNames ? 'relative h-6 w-11 shrink-0 rounded-full border border-wg-honey bg-wg-honey/25 transition-colors disabled:cursor-not-allowed disabled:opacity-50' : 'relative h-6 w-11 shrink-0 rounded-full border border-wg-border-default bg-wg-bg-surface transition-colors disabled:cursor-not-allowed disabled:opacity-50'}
            >
              <span className={taskNotificationPreferences.showNames ? 'absolute left-[22px] top-[3px] h-4 w-4 rounded-full bg-wg-honey transition-[left]' : 'absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-wg-text-muted transition-[left]'} />
            </button>
          </div>
          {(!window.waggleDesktop || notificationSupported === false) && <p role="status" className="mt-3 text-xs text-wg-text-muted">Desktop notifications are not available on this system.</p>}
        </section>

        <section className="border-b border-wg-border-subtle py-6" aria-labelledby="settings-models-title" data-model-discovery-status={modelDiscoveryStatus}>
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 id="settings-models-title" tabIndex={-1} className="flex scroll-mt-24 items-center gap-2 text-sm font-medium text-wg-text-primary outline-none focus-visible:ring-2 focus-visible:ring-wg-honey/70">
                <Cpu size={15} /> Models
              </h2>
              <p className="mt-1 text-xs text-wg-text-muted">Selected for new runs: <span className="text-wg-text-secondary">{modelLabel}</span></p>
            </div>
            <div className="flex items-center gap-2">
              <ModelSelectorPopover />
              {modelDiscoveryStatus !== 'unsupported' && server.mode === 'live' && server.status === 'connected' && (
                <button type="button" aria-label="Add server connection" onClick={() => setServerConnectionTarget({ mode: 'create' })} className="flex items-center gap-1.5 rounded border border-wg-border-default px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                  <Plus size={13} /> Add server connection
                </button>
              )}
              <button type="button" onClick={() => setConnectProviderOpen(true)} className="flex items-center gap-1.5 rounded border border-wg-border-default px-3 py-1.5 text-xs font-medium text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary">
                <Plus size={13} /> Add device provider
              </button>
            </div>
          </div>
          {modelDiscoveryStatus !== 'unsupported' && modelDiscoveryStatus !== 'idle' && modelDiscoveryStatus !== 'ready' && (
            <div className="mb-3 flex min-h-9 items-center justify-between gap-3 rounded-md border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-secondary">
              <span className="flex min-w-0 items-center gap-2">
                {modelDiscoveryStatus === 'loading' && <RefreshCw size={13} className="shrink-0 animate-spin" />}
                <span className="truncate" title={modelDiscoveryMessage}>
                  {modelDiscoveryStatus === 'loading'
                    ? 'Loading models and connections from this server…'
                    : modelDiscoveryStatus === 'stale'
                        ? 'Server model information may be out of date.'
                        : 'Server models could not be loaded.'}
                </span>
              </span>
              {(modelDiscoveryStatus === 'stale' || modelDiscoveryStatus === 'error') && (
                <button
                  type="button"
                  disabled={server.mode !== 'live' || server.status !== 'connected'}
                  onClick={() => void refreshModelProvidersFromControlPlane(runtimeClient.sdk.models)}
                  className="shrink-0 rounded border border-wg-border-default px-2.5 py-1 text-xs text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Retry
                </button>
              )}
            </div>
          )}
          {serverConnectionMessage && <div role="alert" className="mb-3 rounded border border-wg-danger/35 bg-wg-bg-surface px-3 py-2 text-xs text-wg-danger">{serverConnectionMessage}</div>}
          <div className="divide-y divide-wg-border-subtle border-y border-wg-border-subtle">
            {configuredModelProviders.map((provider) => {
              const serverConnection = provider.connectionId
                ? serverModelConnections.find((connection) => connection.id === provider.connectionId)
                : undefined;
              return (
              <div key={provider.id} data-model-provider-source={provider.source} data-model-provider-id={provider.providerId} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-wg-text-primary">{provider.name}</span>
                    <span className={provider.status === 'connected' || provider.status === 'local' ? 'text-[10px] font-medium text-wg-success' : 'text-[10px] font-medium text-wg-honey'}>{provider.status.replaceAll('_', ' ')}</span>
                  </div>
                  <div className="mt-1 truncate text-xs text-wg-text-muted">{provider.models.map((model) => model.displayName).join(', ') || 'No models available'}</div>
                </div>
                <div className="flex items-center justify-end gap-2 text-xs text-wg-text-muted">
                  <span>
                  {provider.source === 'control-plane-default'
                    ? 'Control Plane default'
                    : provider.source === 'server-connection'
                      ? provider.stale ? 'Server connection · stale' : 'Server connection'
                      : provider.source === 'server-catalog'
                        ? 'Discovery only'
                        : provider.status === 'local'
                    ? 'No key required'
                    : provider.credentialSource === 'env'
                      ? 'Environment variable'
                      : provider.credentialSource === 'waggle_auth'
                        ? 'Stored on this device'
                        : 'Not configured'}
                  </span>
                  {provider.source === 'device' && (
                    <button type="button" aria-label={`Edit ${provider.name}`} onClick={() => setDeviceModelProviderTarget({ mode: 'edit', providerId: provider.id })} className="rounded border border-wg-border-default px-2 py-1 text-wg-text-secondary hover:bg-wg-bg-surface">Edit</button>
                  )}
                  {serverConnection && (
                    <>
                      <button type="button" onClick={() => setServerConnectionTarget({ mode: 'edit', connection: serverConnection })} className="rounded border border-wg-border-default px-2 py-1 text-wg-text-secondary hover:bg-wg-bg-surface">Edit</button>
                      <button
                        type="button"
                        disabled={serverConnectionMutationId === serverConnection.id}
                        onClick={() => void setServerConnectionStatus(serverConnection.id, serverConnection.status === 'active' ? 'disabled' : 'active')}
                        className="rounded border border-wg-border-default px-2 py-1 text-wg-text-secondary hover:bg-wg-bg-surface disabled:opacity-50"
                      >
                        {serverConnectionMutationId === serverConnection.id ? 'Saving…' : serverConnection.status === 'active' ? 'Disable' : 'Enable'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );})}
          </div>
          {catalogModelProviders.length > 0 && (
            <div className="mt-3 rounded-md border border-wg-border-subtle bg-wg-bg-surface/40" data-model-catalog-disclosure>
              <button
                ref={catalogBrowseRef}
                type="button"
                aria-label="Browse model catalog"
                aria-expanded={catalogExpanded}
                aria-controls="settings-model-catalog-browser"
                onClick={() => {
                  const willExpand = !catalogExpanded;
                  setCatalogExpanded(willExpand);
                  if (!willExpand) setCatalogQuery('');
                  else requestAnimationFrame(() => catalogSearchRef.current?.focus({ preventScroll: true }));
                }}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-wg-bg-surface"
              >
                <span>
                  <span className="block text-sm font-medium text-wg-text-primary">Browse model catalog</span>
                  <span className="mt-0.5 block text-xs text-wg-text-muted">{catalogModelProviders.length} discovery providers. Connect one only when you need it.</span>
                </span>
                <span className="shrink-0 text-xs text-wg-text-secondary">{catalogExpanded ? 'Hide' : 'Browse'}</span>
              </button>
              {catalogExpanded && (
                <div id="settings-model-catalog-browser" className="border-t border-wg-border-subtle px-3 pb-2 pt-3" data-model-catalog-browser>
                  <input
                    ref={catalogSearchRef}
                    value={catalogQuery}
                    onChange={(event) => setCatalogQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Escape') return;
                      event.preventDefault();
                      setCatalogQuery('');
                      setCatalogExpanded(false);
                      requestAnimationFrame(() => catalogBrowseRef.current?.focus({ preventScroll: true }));
                    }}
                    aria-label="Search model catalog"
                    placeholder="Search providers or models"
                    className="mb-2 w-full rounded-md border border-wg-border-default bg-wg-bg-base px-3 py-2 text-xs text-wg-text-primary focus:border-wg-honey focus:outline-none"
                  />
                  <div className="max-h-80 divide-y divide-wg-border-subtle overflow-y-auto">
                    {visibleCatalogProviders.map((provider) => (
                      <div key={provider.id} data-model-provider-source="server-catalog" data-model-provider-id={provider.providerId} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-wg-text-primary">{provider.name}</span>
                            <span className="text-[10px] font-medium text-wg-honey">Discovery only</span>
                          </div>
                          <div className="mt-1 truncate text-xs text-wg-text-muted">{provider.models.map((model) => model.displayName).join(', ') || 'No models available'}</div>
                        </div>
                        <button type="button" onClick={() => setServerConnectionTarget({ mode: 'create', providerId: provider.providerId })} className="justify-self-end rounded border border-wg-border-default px-2 py-1 text-xs text-wg-honey hover:bg-wg-bg-surface">Connect</button>
                      </div>
                    ))}
                    {visibleCatalogProviders.length === 0 && <div className="px-3 py-6 text-center text-xs text-wg-text-muted">No catalog providers match this search.</div>}
                  </div>
                </div>
              )}
            </div>
          )}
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
