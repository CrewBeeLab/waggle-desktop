import { useEffect, useMemo, useState } from 'react';
import type {
  ModelCatalog,
  ModelCatalogProvider,
  ModelConnection,
  ModelConnectionCredential,
  ModelConnectionScope,
  ModelProviderKind,
} from '@crewbeelab/waggle-sdk';
import { WaggleAPIError } from '@crewbeelab/waggle-sdk';
import { useUIStore } from '@/app/state/ui-store';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export type ServerModelConnectionDialogTarget =
  | { mode: 'create'; providerId?: string }
  | { mode: 'edit'; connection: ModelConnection };

const providerKinds: ModelProviderKind[] = [
  'openai-responses',
  'openai-chat-completions',
  'anthropic-messages',
  'google-generative-ai',
  'google-vertex',
  'bedrock-converse',
  'openai-compatible',
  'ollama',
  'custom',
];

const errorRecovery: Record<string, string> = {
  invalid_model_connection_request: 'Check the highlighted connection fields and try again.',
  model_catalog_provider_not_found: 'The Catalog changed. Refresh it and select the provider again.',
  model_connection_requires_models: 'Choose at least one model.',
  model_connection_default_model_not_found: 'Choose a default model that belongs to this connection.',
  model_connection_requires_base_url: 'Enter the provider Base URL.',
  unsafe_model_base_url: 'Use HTTPS, or HTTP only for a local endpoint.',
  model_connection_requires_credential_ref: 'Choose an environment or secret reference.',
  model_connection_not_found: 'This connection no longer exists. Refresh the connection list.',
};

export function formatModelConnectionError(error: unknown) {
  if (error instanceof WaggleAPIError) {
    const recovery = error.code ? errorRecovery[error.code] : undefined;
    return recovery ? `${recovery} (${error.code})` : `${error.message}${error.code ? ` (${error.code})` : ''}`;
  }
  return error instanceof Error ? error.message : 'The model connection could not be saved.';
}

function firstCatalogProvider(catalog: ModelCatalog | undefined, providerId?: string) {
  return catalog?.providers.find((provider) => provider.id === providerId) ?? catalog?.providers[0];
}

export function ServerModelConnectionDialog({
  target,
  onClose,
}: {
  target: ServerModelConnectionDialogTarget | null;
  onClose: () => void;
}) {
  const catalog = useUIStore((state) => state.serverModelCatalog);
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const refresh = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const runtimeClient = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>({
    open: Boolean(target),
    onClose,
  });
  const initialConnection = target?.mode === 'edit' ? target.connection : undefined;
  const initialProvider = firstCatalogProvider(catalog, target?.mode === 'create' ? target.providerId : initialConnection?.providerId);
  const [source, setSource] = useState<'catalog' | 'custom'>(initialConnection?.source ?? (initialProvider ? 'catalog' : 'custom'));
  const [providerId, setProviderId] = useState(initialConnection?.providerId ?? initialProvider?.id ?? '');
  const [displayName, setDisplayName] = useState(initialConnection?.displayName ?? initialProvider?.displayName ?? '');
  const [providerKind, setProviderKind] = useState<ModelProviderKind>(initialConnection?.providerKind ?? initialProvider?.kind ?? 'openai-compatible');
  const [baseURL, setBaseURL] = useState(initialConnection?.baseURL ?? initialProvider?.defaultBaseURL ?? '');
  const initialModelId = initialConnection?.defaultModelId ?? Object.keys(initialConnection?.models ?? initialProvider?.models ?? {})[0] ?? '';
  const [modelId, setModelId] = useState(initialModelId);
  const [modelName, setModelName] = useState(initialConnection?.models[initialModelId]?.name ?? initialProvider?.models[initialModelId]?.name ?? initialModelId);
  const [scopeType, setScopeType] = useState<'system' | 'project'>(initialConnection?.scope.type === 'project' ? 'project' : 'system');
  const [credentialType, setCredentialType] = useState<ModelConnectionCredential['type']>(initialConnection?.credential.type ?? (initialProvider?.credentialEnvKeys.length ? 'env_ref' : 'none'));
  const [credentialRef, setCredentialRef] = useState(initialConnection?.credential.type === 'env_ref'
    ? initialConnection.credential.envKey
    : initialConnection?.credential.type === 'secret_ref'
      ? initialConnection.credential.secretRef
      : initialProvider?.credentialEnvKeys[0] ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const catalogProvider = useMemo(() => catalog?.providers.find((provider) => provider.id === providerId), [catalog, providerId]);
  const availableModels = source === 'catalog' ? Object.entries(catalogProvider?.models ?? {}) : [];

  useEffect(() => {
    if (!target) return;
    const connection = target.mode === 'edit' ? target.connection : undefined;
    const provider = firstCatalogProvider(catalog, target.mode === 'create' ? target.providerId : connection?.providerId);
    const nextModelId = connection?.defaultModelId ?? Object.keys(connection?.models ?? provider?.models ?? {})[0] ?? '';
    setSource(connection?.source ?? (provider ? 'catalog' : 'custom'));
    setProviderId(connection?.providerId ?? provider?.id ?? '');
    setDisplayName(connection?.displayName ?? provider?.displayName ?? '');
    setProviderKind(connection?.providerKind ?? provider?.kind ?? 'openai-compatible');
    setBaseURL(connection?.baseURL ?? provider?.defaultBaseURL ?? '');
    setModelId(nextModelId);
    setModelName(connection?.models[nextModelId]?.name ?? provider?.models[nextModelId]?.name ?? nextModelId);
    setScopeType(connection?.scope.type === 'project' ? 'project' : 'system');
    setCredentialType(connection?.credential.type ?? (provider?.credentialEnvKeys.length ? 'env_ref' : 'none'));
    setCredentialRef(connection?.credential.type === 'env_ref'
      ? connection.credential.envKey
      : connection?.credential.type === 'secret_ref'
        ? connection.credential.secretRef
        : provider?.credentialEnvKeys[0] ?? '');
    setMessage(null);
  }, [catalog, target]);

  if (!target) return null;

  const chooseCatalogProvider = (provider: ModelCatalogProvider) => {
    const nextModelId = Object.keys(provider.models)[0] ?? '';
    setProviderId(provider.id);
    setDisplayName(provider.displayName);
    setProviderKind(provider.kind);
    setBaseURL(provider.defaultBaseURL ?? '');
    setModelId(nextModelId);
    setModelName(provider.models[nextModelId]?.name ?? nextModelId);
    setCredentialType(provider.credentialEnvKeys.length ? 'env_ref' : 'none');
    setCredentialRef(provider.credentialEnvKeys[0] ?? '');
  };

  const save = async () => {
    const scope: ModelConnectionScope = scopeType === 'project' && selectedProjectId
      ? { type: 'project', projectId: selectedProjectId }
      : { type: 'system' };
    const credential: ModelConnectionCredential = credentialType === 'env_ref'
      ? { type: 'env_ref', envKey: credentialRef.trim() }
      : credentialType === 'secret_ref'
        ? { type: 'secret_ref', secretRef: credentialRef.trim() }
        : { type: 'none' };
    const definition = source === 'catalog' ? catalogProvider?.models[modelId] : { name: modelName.trim(), providerKind };
    if (!providerId.trim() || !displayName.trim() || !modelId.trim() || !definition) {
      setMessage('Provider, connection name, and model are required.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await runtimeClient.sdk.models.saveConnection({
        ...(initialConnection ? { id: initialConnection.id } : {}),
        displayName: displayName.trim(),
        providerId: providerId.trim(),
        providerKind,
        scope,
        ...(baseURL.trim() ? { baseURL: baseURL.trim() } : {}),
        models: { [modelId.trim()]: definition },
        defaultModelId: modelId.trim(),
        credential,
        source,
        ...(source === 'catalog' && catalog ? { catalogVersion: catalog.version } : {}),
      });
      await refresh(runtimeClient.sdk.models);
      onClose();
    } catch (error) {
      setMessage(formatModelConnectionError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-start justify-center overflow-y-auto bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={containerRef} role="dialog" aria-modal="true" aria-labelledby="server-model-connection-title" tabIndex={-1} onKeyDown={onKeyDown} className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl custom-scrollbar">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="server-model-connection-title" className="text-lg font-medium text-wg-text-primary">{initialConnection ? 'Edit server connection' : 'Add server connection'}</h2>
            <p className="mt-1 text-sm text-wg-text-muted">Store provider metadata and a credential reference on the Control Plane. Raw keys are not accepted here.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close server connection dialog" className="text-wg-text-muted hover:text-wg-text-primary">×</button>
        </div>
        <div className="grid gap-3">
          {!initialConnection && (
            <div className="flex gap-2" role="group" aria-label="Connection source">
              <button type="button" aria-pressed={source === 'catalog'} disabled={!catalog?.providers.length} onClick={() => { setSource('catalog'); const provider = firstCatalogProvider(catalog, providerId); if (provider) chooseCatalogProvider(provider); }} className="rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary disabled:opacity-50">Catalog</button>
              <button type="button" aria-pressed={source === 'custom'} onClick={() => setSource('custom')} className="rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary">Custom</button>
            </div>
          )}
          {source === 'catalog' ? (
            <label className="text-xs text-wg-text-muted">Catalog provider
              <select value={providerId} onChange={(event) => { const provider = catalog?.providers.find((item) => item.id === event.target.value); if (provider) chooseCatalogProvider(provider); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary">
                {catalog?.providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.displayName}</option>)}
              </select>
            </label>
          ) : (
            <label className="text-xs text-wg-text-muted">Provider id
              <input value={providerId} onChange={(event) => setProviderId(event.target.value)} placeholder="zai" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
            </label>
          )}
          <label className="text-xs text-wg-text-muted">Connection name
            <input aria-label="Server connection name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
          </label>
          <label className="text-xs text-wg-text-muted">Adapter
            <select value={providerKind} disabled={source === 'catalog'} onChange={(event) => setProviderKind(event.target.value as ModelProviderKind)} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary disabled:opacity-60">
              {providerKinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
            </select>
          </label>
          <label className="text-xs text-wg-text-muted">Base URL
            <input value={baseURL} onChange={(event) => setBaseURL(event.target.value)} placeholder="https://api.example.com/v1" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {source === 'catalog' ? (
              <label className="text-xs text-wg-text-muted">Default model
                <select value={modelId} onChange={(event) => { setModelId(event.target.value); setModelName(catalogProvider?.models[event.target.value]?.name ?? event.target.value); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary">
                  {availableModels.map(([id, model]) => <option key={id} value={id}>{model.name ?? id}</option>)}
                </select>
              </label>
            ) : (
              <label className="text-xs text-wg-text-muted">Model id
                <input value={modelId} onChange={(event) => setModelId(event.target.value)} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
              </label>
            )}
            {source === 'custom' && <label className="text-xs text-wg-text-muted">Model name
              <input value={modelName} onChange={(event) => setModelName(event.target.value)} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
            </label>}
            <label className="text-xs text-wg-text-muted">Scope
              <select value={scopeType} onChange={(event) => setScopeType(event.target.value as 'system' | 'project')} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary">
                <option value="system">System</option>
                <option value="project" disabled={!selectedProjectId}>Current project</option>
              </select>
            </label>
          </div>
          <div className="rounded-md border border-wg-border-subtle bg-wg-bg-surface p-3">
            <label className="text-xs text-wg-text-muted">Credential reference type
              <select value={credentialType} onChange={(event) => setCredentialType(event.target.value as ModelConnectionCredential['type'])} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 text-xs text-wg-text-primary">
                <option value="env_ref">Environment variable</option>
                <option value="secret_ref">Server secret reference</option>
                <option value="none">No credential</option>
              </select>
            </label>
            {credentialType !== 'none' && <label className="mt-3 block text-xs text-wg-text-muted">{credentialType === 'env_ref' ? 'Environment variable name' : 'Secret reference'}
              <input value={credentialRef} onChange={(event) => setCredentialRef(event.target.value)} autoComplete="off" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 font-mono text-xs text-wg-text-primary" />
            </label>}
          </div>
        </div>
        {message && <div role="alert" className="mt-3 rounded border border-wg-danger/35 bg-wg-bg-surface px-3 py-2 text-xs text-wg-danger">{message}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary">Cancel</button>
          <button type="button" onClick={() => void save()} disabled={saving || server.mode !== 'live' || server.status !== 'connected'} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving…' : 'Save connection'}</button>
        </div>
      </div>
    </div>
  );
}
