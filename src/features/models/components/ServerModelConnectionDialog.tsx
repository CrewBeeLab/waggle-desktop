import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ModelCatalog,
  ModelCatalogProvider,
  ModelConnection,
  ModelConnectionCredential,
  ModelConnectionScope,
  ModelDefinition,
  ModelProviderKind,
} from '@crewbeelab/waggle-sdk';
import { WaggleAPIError } from '@crewbeelab/waggle-sdk';
import { useUIStore, type ServerModelConnectionDialogTarget } from '@/app/state/ui-store';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

type ConnectionField = 'provider' | 'displayName' | 'baseURL' | 'models' | 'defaultModel' | 'scope' | 'credential';
type ConnectionFieldErrors = Partial<Record<ConnectionField, string>>;
type ScopeType = ModelConnectionScope['type'];

interface EditableCustomModel {
  key: number;
  id: string;
  name: string;
}

let nextCustomModelKey = 1;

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
  model_connection_not_found: 'This connection no longer exists. The connection list has been refreshed.',
};

const errorField: Partial<Record<string, ConnectionField>> = {
  model_catalog_provider_not_found: 'provider',
  model_connection_requires_models: 'models',
  model_connection_default_model_not_found: 'defaultModel',
  model_connection_requires_base_url: 'baseURL',
  unsafe_model_base_url: 'baseURL',
  model_connection_requires_credential_ref: 'credential',
};

const fieldErrorClass = 'mt-1 text-[11px] leading-relaxed text-wg-danger';
const invalidControlClass = 'border-wg-danger/70 focus:border-wg-danger';

export function formatModelConnectionError(error: unknown) {
  if (error instanceof WaggleAPIError) {
    const recovery = error.code ? errorRecovery[error.code] : undefined;
    return recovery ? `${recovery} (${error.code})` : `${error.message}${error.code ? ` (${error.code})` : ''}`;
  }
  return error instanceof Error ? error.message : 'The model connection could not be saved.';
}

export function validateModelConnectionBaseURL(baseURL: string) {
  if (!baseURL.trim()) return undefined;
  try {
    const parsed = new URL(baseURL.trim());
    const hostname = parsed.hostname.toLowerCase();
    const localHttp = parsed.protocol === 'http:'
      && (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost'));
    if (parsed.protocol !== 'https:' && !localHttp) return 'Use HTTPS, or HTTP only for a local endpoint.';
    if (parsed.username || parsed.password || parsed.search) return 'Remove credentials and query parameters from the Base URL.';
    if (hostname === '169.254.169.254' || hostname === 'metadata.google.internal') return 'Metadata service endpoints are not allowed.';
    return undefined;
  } catch {
    return 'Enter a complete URL such as https://api.example.com/v1.';
  }
}

function firstCatalogProvider(catalog: ModelCatalog | undefined, providerId?: string) {
  if (providerId) return catalog?.providers.find((provider) => provider.id === providerId);
  return catalog?.providers[0];
}

function connectionModels(connection: ModelConnection | undefined, provider: ModelCatalogProvider | undefined) {
  const ids = Object.keys(connection?.models ?? {});
  if (ids.length) return ids;
  return Object.keys(provider?.models ?? {}).slice(0, 1);
}

function editableCustomModels(connection: ModelConnection | undefined, provider: ModelCatalogProvider | undefined) {
  const entries = Object.entries(connection?.models ?? {});
  if (entries.length) {
    return entries.map(([id, model]) => ({ key: nextCustomModelKey++, id, name: model.name ?? id }));
  }
  const id = Object.keys(provider?.models ?? {})[0] ?? '';
  return [{ key: nextCustomModelKey++, id, name: provider?.models[id]?.name ?? id }];
}

function initialScopeType(connection: ModelConnection | undefined): ScopeType {
  return connection?.scope.type ?? 'system';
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
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const refresh = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const runtimeClient = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const providerSelectRef = useRef<HTMLSelectElement>(null);
  const providerInputRef = useRef<HTMLInputElement>(null);
  const displayNameRef = useRef<HTMLInputElement>(null);
  const baseURLRef = useRef<HTMLInputElement>(null);
  const modelsRef = useRef<HTMLDivElement>(null);
  const defaultModelRef = useRef<HTMLSelectElement>(null);
  const scopeRef = useRef<HTMLSelectElement>(null);
  const userIdRef = useRef<HTMLInputElement>(null);
  const credentialRefInput = useRef<HTMLInputElement>(null);
  const credentialTypeRef = useRef<HTMLSelectElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const keepEditingRef = useRef<HTMLButtonElement>(null);

  const initialConnection = target?.mode === 'edit' ? target.connection : undefined;
  const initialProvider = firstCatalogProvider(catalog, target?.mode === 'create' ? target.providerId : initialConnection?.providerId);
  const initialModelIds = connectionModels(initialConnection, initialProvider);
  const currentActorRef = sessions.find((session) => session.id === selectedSessionId)?.actorRef ?? 'desktop:user';
  const [source, setSource] = useState<'catalog' | 'custom'>(initialConnection?.source ?? (initialProvider ? 'catalog' : 'custom'));
  const [providerId, setProviderId] = useState(initialConnection?.providerId ?? initialProvider?.id ?? '');
  const [displayName, setDisplayName] = useState(initialConnection?.displayName ?? initialProvider?.displayName ?? '');
  const [providerKind, setProviderKind] = useState<ModelProviderKind>(initialConnection?.providerKind ?? initialProvider?.kind ?? 'openai-compatible');
  const [baseURL, setBaseURL] = useState(initialConnection?.baseURL ?? initialProvider?.defaultBaseURL ?? '');
  const [selectedModelIds, setSelectedModelIds] = useState(initialModelIds);
  const [defaultModelId, setDefaultModelId] = useState(initialConnection?.defaultModelId ?? initialModelIds[0] ?? '');
  const [customModels, setCustomModels] = useState<EditableCustomModel[]>(() => editableCustomModels(initialConnection, initialProvider));
  const [catalogModelQuery, setCatalogModelQuery] = useState('');
  const [scopeType, setScopeType] = useState<ScopeType>(initialScopeType(initialConnection));
  const [userId, setUserId] = useState(initialConnection?.scope.type === 'user' ? initialConnection.scope.userId : currentActorRef);
  const [credentialType, setCredentialType] = useState<ModelConnectionCredential['type']>(initialConnection?.credential.type ?? (initialProvider?.credentialEnvKeys.length ? 'env_ref' : 'none'));
  const [credentialRef, setCredentialRef] = useState(initialConnection?.credential.type === 'env_ref'
    ? initialConnection.credential.envKey
    : initialConnection?.credential.type === 'secret_ref'
      ? initialConnection.credential.secretRef
      : initialProvider?.credentialEnvKeys[0] ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ConnectionFieldErrors>({});
  const [dirty, setDirty] = useState(false);
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false);

  const requestClose = () => {
    if (saving) return;
    if (dirty) {
      setDiscardPromptOpen(true);
      return;
    }
    onClose();
  };
  const discardChanges = () => {
    setDirty(false);
    setDiscardPromptOpen(false);
    onClose();
  };
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>({
    open: Boolean(target),
    onClose: requestClose,
  });
  const { containerRef: discardPromptRef, onKeyDown: onDiscardPromptKeyDown } = useModalFocus<HTMLDivElement>({
    open: discardPromptOpen,
    onClose: () => setDiscardPromptOpen(false),
    initialFocusRef: keepEditingRef,
  });

  const catalogProvider = useMemo(() => catalog?.providers.find((provider) => provider.id === providerId), [catalog, providerId]);
  const catalogModelEntries = useMemo(() => {
    const entries = new Map(Object.entries(catalogProvider?.models ?? {}));
    if (initialConnection?.source === 'catalog' && initialConnection.providerId === providerId) {
      for (const [id, model] of Object.entries(initialConnection.models)) {
        if (!entries.has(id)) entries.set(id, model);
      }
    }
    const query = catalogModelQuery.trim().toLowerCase();
    return [...entries.entries()]
      .filter(([id, model]) => !query || id.toLowerCase().includes(query) || (model.name ?? '').toLowerCase().includes(query))
      .sort(([leftId, left], [rightId, right]) => {
        const selectedRank = Number(selectedModelIds.includes(rightId)) - Number(selectedModelIds.includes(leftId));
        return selectedRank || (left.name ?? leftId).localeCompare(right.name ?? rightId);
      });
  }, [catalogModelQuery, catalogProvider, initialConnection, providerId, selectedModelIds]);
  const customDefaultOptions = customModels
    .map((model) => ({ id: model.id.trim(), name: model.name.trim() || model.id.trim() }))
    .filter((model, index, models) => model.id && models.findIndex((candidate) => candidate.id === model.id) === index);

  useEffect(() => {
    if (!target) return;
    const connection = target.mode === 'edit' ? target.connection : undefined;
    const provider = firstCatalogProvider(catalog, target.mode === 'create' ? target.providerId : connection?.providerId);
    const nextModelIds = connectionModels(connection, provider);
    setSource(connection?.source ?? (provider ? 'catalog' : 'custom'));
    setProviderId(connection?.providerId ?? provider?.id ?? '');
    setDisplayName(connection?.displayName ?? provider?.displayName ?? '');
    setProviderKind(connection?.providerKind ?? provider?.kind ?? 'openai-compatible');
    setBaseURL(connection?.baseURL ?? provider?.defaultBaseURL ?? '');
    setSelectedModelIds(nextModelIds);
    setDefaultModelId(connection?.defaultModelId ?? nextModelIds[0] ?? '');
    setCustomModels(editableCustomModels(connection, provider));
    setCatalogModelQuery('');
    setScopeType(initialScopeType(connection));
    setUserId(connection?.scope.type === 'user' ? connection.scope.userId : currentActorRef);
    setCredentialType(connection?.credential.type ?? (provider?.credentialEnvKeys.length ? 'env_ref' : 'none'));
    setCredentialRef(connection?.credential.type === 'env_ref'
      ? connection.credential.envKey
      : connection?.credential.type === 'secret_ref'
        ? connection.credential.secretRef
        : provider?.credentialEnvKeys[0] ?? '');
    setMessage(null);
    setFieldErrors({});
    setDirty(false);
    setDiscardPromptOpen(false);
  }, [catalog, currentActorRef, target]);

  if (!target) return null;

  const clearFieldError = (field: ConnectionField) => {
    if (!fieldErrors[field]) return;
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setMessage(null);
  };

  const focusField = (field?: ConnectionField) => {
    const restoreFocus = () => {
      const targetElement = field === 'provider' ? (source === 'catalog' ? providerSelectRef.current : providerInputRef.current)
        : field === 'displayName' ? displayNameRef.current
          : field === 'baseURL' ? baseURLRef.current
            : field === 'models' ? modelsRef.current
              : field === 'defaultModel' ? defaultModelRef.current
                : field === 'scope' ? (scopeType === 'user' ? userIdRef.current : scopeRef.current)
                  : field === 'credential' ? (credentialType === 'none' ? credentialTypeRef.current : credentialRefInput.current)
                    : alertRef.current;
      targetElement?.focus();
      targetElement?.scrollIntoView({ block: 'nearest' });
    };
    window.queueMicrotask(restoreFocus);
    window.requestAnimationFrame(restoreFocus);
  };

  const chooseCatalogProvider = (provider: ModelCatalogProvider) => {
    setDirty(true);
    const nextModelId = Object.keys(provider.models)[0] ?? '';
    setProviderId(provider.id);
    setDisplayName(provider.displayName);
    setProviderKind(provider.kind);
    setBaseURL(provider.defaultBaseURL ?? '');
    setSelectedModelIds(nextModelId ? [nextModelId] : []);
    setDefaultModelId(nextModelId);
    setCatalogModelQuery('');
    setCredentialType(provider.credentialEnvKeys.length ? 'env_ref' : 'none');
    setCredentialRef(provider.credentialEnvKeys[0] ?? '');
    setFieldErrors({});
    setMessage(null);
  };

  const toggleCatalogModel = (modelId: string) => {
    setDirty(true);
    clearFieldError('models');
    setSelectedModelIds((current) => {
      const next = current.includes(modelId) ? current.filter((id) => id !== modelId) : [...current, modelId];
      if (!next.includes(defaultModelId)) setDefaultModelId(next[0] ?? '');
      if (!defaultModelId && next.length) setDefaultModelId(next[0]);
      return next;
    });
  };

  const updateCustomModel = (key: number, patch: Partial<Pick<EditableCustomModel, 'id' | 'name'>>) => {
    setDirty(true);
    clearFieldError('models');
    setCustomModels((current) => current.map((model) => {
      if (model.key !== key) return model;
      const next = { ...model, ...patch };
      if (patch.id !== undefined && (defaultModelId === model.id.trim() || !defaultModelId)) setDefaultModelId(next.id.trim());
      return next;
    }));
  };

  const removeCustomModel = (key: number) => {
    setDirty(true);
    clearFieldError('models');
    setCustomModels((current) => {
      const removed = current.find((model) => model.key === key);
      const next = current.filter((model) => model.key !== key);
      if (removed && defaultModelId === removed.id.trim()) setDefaultModelId(next[0]?.id.trim() ?? '');
      return next;
    });
  };

  const validate = () => {
    const errors: ConnectionFieldErrors = {};
    if (!providerId.trim() || (source === 'catalog' && !catalogProvider)) errors.provider = source === 'catalog'
      ? 'Choose a provider from the current Catalog.'
      : 'Enter a provider ID.';
    if (!displayName.trim()) errors.displayName = 'Enter a name people can recognize in the model picker.';

    const baseURLError = validateModelConnectionBaseURL(baseURL);
    if (baseURLError) errors.baseURL = baseURLError;
    if (source === 'custom' && (providerKind === 'openai-compatible' || providerKind === 'ollama') && !baseURL.trim()) {
      errors.baseURL = 'Enter the endpoint used by this custom provider.';
    }

    let models: Record<string, ModelDefinition> = {};
    if (source === 'catalog') {
      if (!selectedModelIds.length) errors.models = 'Choose at least one model for this connection.';
      for (const id of selectedModelIds) {
        const definition = catalogProvider?.models[id];
        if (!definition) {
          errors.models = 'Remove models that are no longer available in the current Catalog.';
          continue;
        }
        models[id] = definition;
      }
    } else {
      const normalized = customModels.map((model) => ({ id: model.id.trim(), name: model.name.trim() || model.id.trim() }));
      if (!normalized.length || normalized.some((model) => !model.id)) errors.models = 'Enter at least one model ID.';
      const ids = normalized.map((model) => model.id).filter(Boolean);
      if (new Set(ids).size !== ids.length) errors.models = 'Each model ID must be unique within the connection.';
      for (const model of normalized) {
        if (model.id) models[model.id] = { name: model.name, providerKind };
      }
    }
    if (!defaultModelId || !models[defaultModelId]) errors.defaultModel = 'Choose one of the included models as the default.';

    if (scopeType === 'project' && !selectedProjectId) errors.scope = 'Open a Project before creating a Project-scoped connection.';
    if (scopeType === 'user' && !userId.trim()) errors.scope = 'Enter the exact Control Plane user ID for this scope.';

    if (credentialType === 'env_ref' && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(credentialRef.trim())) {
      errors.credential = 'Enter a valid environment variable name, such as PROVIDER_API_KEY.';
    }
    if (credentialType === 'secret_ref' && !credentialRef.trim()) errors.credential = 'Enter a server secret reference.';
    return { errors, models };
  };

  const save = async () => {
    const { errors, models } = validate();
    const firstError = (Object.keys(errors) as ConnectionField[])[0];
    if (firstError) {
      setFieldErrors(errors);
      setMessage('Review the highlighted fields before saving this connection.');
      focusField(firstError);
      return;
    }

    const scope: ModelConnectionScope = scopeType === 'project'
      ? { type: 'project', projectId: selectedProjectId! }
      : scopeType === 'user'
        ? { type: 'user', userId: userId.trim() }
        : { type: 'system' };
    const credential: ModelConnectionCredential = credentialType === 'env_ref'
      ? { type: 'env_ref', envKey: credentialRef.trim() }
      : credentialType === 'secret_ref'
        ? { type: 'secret_ref', secretRef: credentialRef.trim() }
        : { type: 'none' };

    setSaving(true);
    setMessage(null);
    setFieldErrors({});
    try {
      await runtimeClient.sdk.models.saveConnection({
        ...(initialConnection ? { id: initialConnection.id } : {}),
        displayName: displayName.trim(),
        providerId: providerId.trim(),
        providerKind,
        scope,
        ...(baseURL.trim() ? { baseURL: baseURL.trim() } : {}),
        models,
        defaultModelId,
        credential,
        source,
        ...(source === 'catalog' && catalog ? { catalogVersion: catalog.version } : {}),
      });
      await refresh(runtimeClient.sdk.models);
      setDirty(false);
      onClose();
    } catch (error) {
      const field = error instanceof WaggleAPIError && error.code ? errorField[error.code] : undefined;
      if (field) setFieldErrors({ [field]: errorRecovery[error instanceof WaggleAPIError ? error.code ?? '' : ''] });
      if (error instanceof WaggleAPIError && (error.code === 'model_catalog_provider_not_found' || error.code === 'model_connection_not_found')) {
        await refresh(runtimeClient.sdk.models).catch(() => undefined);
      }
      setMessage(formatModelConnectionError(error));
      focusField(field);
    } finally {
      setSaving(false);
    }
  };

  const modelOptions = source === 'catalog'
    ? selectedModelIds.map((id) => ({ id, name: catalogProvider?.models[id]?.name ?? initialConnection?.models[id]?.name ?? id }))
    : customDefaultOptions;

  return (
    <div className="fixed inset-0 z-[85] flex items-start justify-center overflow-y-auto bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <div ref={containerRef} role="dialog" aria-modal="true" aria-hidden={discardPromptOpen || undefined} aria-labelledby="server-model-connection-title" tabIndex={-1} onKeyDown={onKeyDown} className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl custom-scrollbar">
        <div className="sticky top-0 z-10 -mx-5 -mt-5 mb-4 flex items-start justify-between gap-4 border-b border-wg-border-subtle bg-wg-bg-panel/95 px-5 py-4 backdrop-blur-sm">
          <div>
            <h2 id="server-model-connection-title" className="text-lg font-medium text-wg-text-primary">{initialConnection ? 'Edit server connection' : 'Add server connection'}</h2>
            <p className="mt-1 text-sm text-wg-text-muted">Choose the endpoint, models, scope, and credential reference available through this Control Plane. Raw keys are not accepted here.</p>
          </div>
          <button type="button" onClick={requestClose} disabled={saving} aria-label="Close server connection dialog" className="min-h-7 min-w-7 rounded text-wg-text-muted hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">×</button>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); void save(); }} noValidate>
          <div className="grid gap-3">
            {!initialConnection && (
              <div className="flex gap-2" role="group" aria-label="Connection source">
                <button type="button" aria-pressed={source === 'catalog'} disabled={!catalog?.providers.length} onClick={() => { setSource('catalog'); const provider = firstCatalogProvider(catalog, providerId) ?? firstCatalogProvider(catalog); if (provider) chooseCatalogProvider(provider); }} className="rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary aria-pressed:border-wg-honey/50 aria-pressed:text-wg-honey disabled:opacity-50">Catalog</button>
                <button type="button" aria-pressed={source === 'custom'} onClick={() => { setDirty(true); setSource('custom'); setMessage(null); setFieldErrors({}); if (!customModels.length) setCustomModels([{ key: nextCustomModelKey++, id: '', name: '' }]); }} className="rounded border border-wg-border-default px-3 py-1.5 text-xs text-wg-text-secondary aria-pressed:border-wg-honey/50 aria-pressed:text-wg-honey">Custom</button>
              </div>
            )}
            {source === 'catalog' ? (
              <label className="text-xs text-wg-text-muted">Catalog provider
                <select ref={providerSelectRef} value={catalogProvider ? providerId : ''} aria-invalid={Boolean(fieldErrors.provider)} aria-describedby={fieldErrors.provider ? 'server-connection-provider-error' : undefined} onChange={(event) => { const provider = catalog?.providers.find((item) => item.id === event.target.value); if (provider) chooseCatalogProvider(provider); }} className={`mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary ${fieldErrors.provider ? invalidControlClass : ''}`}>
                  {!catalogProvider && <option value="">Provider unavailable — choose another provider</option>}
                  {catalog?.providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.displayName}</option>)}
                </select>
                {fieldErrors.provider && <span id="server-connection-provider-error" className={fieldErrorClass}>{fieldErrors.provider}</span>}
              </label>
            ) : (
              <label className="text-xs text-wg-text-muted">Provider ID
                <input ref={providerInputRef} value={providerId} aria-invalid={Boolean(fieldErrors.provider)} aria-describedby={fieldErrors.provider ? 'server-connection-provider-error' : undefined} onChange={(event) => { setDirty(true); setProviderId(event.target.value); clearFieldError('provider'); }} placeholder="zai" className={`mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary ${fieldErrors.provider ? invalidControlClass : ''}`} />
                {fieldErrors.provider && <span id="server-connection-provider-error" className={fieldErrorClass}>{fieldErrors.provider}</span>}
              </label>
            )}
            <label className="text-xs text-wg-text-muted">Connection name
              <input ref={displayNameRef} aria-label="Server connection name" value={displayName} aria-invalid={Boolean(fieldErrors.displayName)} aria-describedby={fieldErrors.displayName ? 'server-connection-name-error' : undefined} onChange={(event) => { setDirty(true); setDisplayName(event.target.value); clearFieldError('displayName'); }} className={`mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary ${fieldErrors.displayName ? invalidControlClass : ''}`} />
              {fieldErrors.displayName && <span id="server-connection-name-error" className={fieldErrorClass}>{fieldErrors.displayName}</span>}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-wg-text-muted">Adapter
                <select value={providerKind} disabled={source === 'catalog'} onChange={(event) => { setDirty(true); setProviderKind(event.target.value as ModelProviderKind); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary disabled:opacity-60">
                  {providerKinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                </select>
              </label>
              <label className="text-xs text-wg-text-muted">Scope
                <select ref={scopeRef} aria-label="Server connection scope" value={scopeType} aria-invalid={Boolean(fieldErrors.scope)} aria-describedby={fieldErrors.scope ? 'server-connection-scope-error' : undefined} onChange={(event) => { setDirty(true); setScopeType(event.target.value as ScopeType); clearFieldError('scope'); }} className={`mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary ${fieldErrors.scope ? invalidControlClass : ''}`}>
                  <option value="system">Everyone on this server</option>
                  <option value="project" disabled={!selectedProjectId}>Current Project</option>
                  <option value="user">One Control Plane user</option>
                </select>
              </label>
            </div>
            {scopeType === 'user' && <label className="text-xs text-wg-text-muted">Control Plane user ID
              <input ref={userIdRef} aria-label="Server connection user ID" value={userId} aria-invalid={Boolean(fieldErrors.scope)} aria-describedby="server-connection-user-help" onChange={(event) => { setDirty(true); setUserId(event.target.value); clearFieldError('scope'); }} className={`mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary ${fieldErrors.scope ? invalidControlClass : ''}`} />
              <span id="server-connection-user-help" className={fieldErrors.scope ? fieldErrorClass : 'mt-1 block text-[11px] text-wg-text-faint'}>{fieldErrors.scope ?? 'Use the exact identity recognized by the connected Control Plane.'}</span>
            </label>}
            {scopeType !== 'user' && fieldErrors.scope && <p id="server-connection-scope-error" className={fieldErrorClass}>{fieldErrors.scope}</p>}
            <label className="text-xs text-wg-text-muted">Base URL <span className="text-wg-text-faint">(optional when the provider supplies one)</span>
              <input ref={baseURLRef} aria-label="Server connection Base URL" value={baseURL} aria-invalid={Boolean(fieldErrors.baseURL)} aria-describedby={fieldErrors.baseURL ? 'server-connection-base-url-error' : undefined} onChange={(event) => { setDirty(true); setBaseURL(event.target.value); clearFieldError('baseURL'); }} placeholder="https://api.example.com/v1" className={`mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary ${fieldErrors.baseURL ? invalidControlClass : ''}`} />
              {fieldErrors.baseURL && <span id="server-connection-base-url-error" className={fieldErrorClass}>{fieldErrors.baseURL}</span>}
            </label>

            <div ref={modelsRef} tabIndex={-1} aria-invalid={Boolean(fieldErrors.models)} aria-describedby={fieldErrors.models ? 'server-connection-models-error' : undefined} className={`rounded-md border bg-wg-bg-surface p-3 outline-none focus:ring-1 focus:ring-wg-honey/60 ${fieldErrors.models ? 'border-wg-danger/70' : 'border-wg-border-subtle'}`}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-medium text-wg-text-primary">Models on this connection</h3>
                  <p className="mt-0.5 text-[11px] text-wg-text-faint">Only included models can be selected for a task.</p>
                </div>
                <span className="shrink-0 text-[11px] text-wg-text-muted">{source === 'catalog' ? selectedModelIds.length : customDefaultOptions.length} selected</span>
              </div>
              {source === 'catalog' ? (
                <>
                  <input aria-label="Search Catalog models" value={catalogModelQuery} onChange={(event) => setCatalogModelQuery(event.target.value)} placeholder="Search models…" className="mt-3 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 text-xs text-wg-text-primary" />
                  <div role="group" aria-label="Models available on this connection" className="mt-2 max-h-40 overflow-y-auto rounded border border-wg-border-subtle bg-wg-bg-panel p-1 custom-scrollbar">
                    {catalogModelEntries.map(([id, model]) => {
                      const available = Boolean(catalogProvider?.models[id]);
                      return <label key={id} className="flex min-h-8 cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">
                        <input type="checkbox" aria-label={`Include ${model.name ?? id}`} checked={selectedModelIds.includes(id)} onChange={() => toggleCatalogModel(id)} />
                        <span className="min-w-0 flex-1 truncate">{model.name ?? id}</span>
                        <span className={`shrink-0 font-mono text-[10px] ${available ? 'text-wg-text-faint' : 'text-wg-danger'}`}>{available ? id : 'Unavailable'}</span>
                      </label>;
                    })}
                    {!catalogModelEntries.length && <p className="px-2 py-3 text-xs text-wg-text-muted">No Catalog models match this search.</p>}
                  </div>
                </>
              ) : (
                <div className="mt-3 grid gap-2">
                  {customModels.map((model, index) => <div key={model.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
                    <input aria-label={`Custom model ${index + 1} ID`} value={model.id} onChange={(event) => updateCustomModel(model.key, { id: event.target.value })} placeholder="model-id" className="min-w-0 rounded-md border border-wg-border-default bg-wg-bg-panel px-2 py-1.5 font-mono text-xs text-wg-text-primary" />
                    <input aria-label={`Custom model ${index + 1} name`} value={model.name} onChange={(event) => updateCustomModel(model.key, { name: event.target.value })} placeholder="Display name" className="min-w-0 rounded-md border border-wg-border-default bg-wg-bg-panel px-2 py-1.5 text-xs text-wg-text-primary" />
                    <button type="button" aria-label={`Remove custom model ${index + 1}`} onClick={() => removeCustomModel(model.key)} disabled={customModels.length === 1} className="min-h-8 min-w-8 rounded border border-wg-border-subtle text-wg-text-muted hover:text-wg-danger disabled:cursor-not-allowed disabled:opacity-35">×</button>
                  </div>)}
                  <button type="button" onClick={() => { setDirty(true); setCustomModels((current) => [...current, { key: nextCustomModelKey++, id: '', name: '' }]); }} className="justify-self-start rounded border border-wg-border-default px-2 py-1.5 text-xs text-wg-text-secondary">+ Add model</button>
                </div>
              )}
              {fieldErrors.models && <p id="server-connection-models-error" className={fieldErrorClass}>{fieldErrors.models}</p>}
            </div>

            <label className="text-xs text-wg-text-muted">Default model
              <select ref={defaultModelRef} aria-label="Server connection default model" value={modelOptions.some((model) => model.id === defaultModelId) ? defaultModelId : ''} disabled={!modelOptions.length} aria-invalid={Boolean(fieldErrors.defaultModel)} aria-describedby={fieldErrors.defaultModel ? 'server-connection-default-model-error' : undefined} onChange={(event) => { setDirty(true); setDefaultModelId(event.target.value); clearFieldError('defaultModel'); }} className={`mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary disabled:opacity-50 ${fieldErrors.defaultModel ? invalidControlClass : ''}`}>
                {!modelOptions.length && <option value="">Include a model first</option>}
                {modelOptions.map((model) => <option key={model.id} value={model.id}>{model.name} ({model.id})</option>)}
              </select>
              {fieldErrors.defaultModel && <span id="server-connection-default-model-error" className={fieldErrorClass}>{fieldErrors.defaultModel}</span>}
            </label>

            <div className={`rounded-md border bg-wg-bg-surface p-3 ${fieldErrors.credential ? 'border-wg-danger/70' : 'border-wg-border-subtle'}`}>
              <label className="text-xs text-wg-text-muted">Credential reference type
                <select ref={credentialTypeRef} value={credentialType} onChange={(event) => { setDirty(true); setCredentialType(event.target.value as ModelConnectionCredential['type']); clearFieldError('credential'); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 text-xs text-wg-text-primary">
                  <option value="env_ref">Environment variable</option>
                  <option value="secret_ref">Server secret reference</option>
                  <option value="none">No credential</option>
                </select>
              </label>
              {credentialType !== 'none' && <label className="mt-3 block text-xs text-wg-text-muted">{credentialType === 'env_ref' ? 'Environment variable name' : 'Secret reference'}
                <input ref={credentialRefInput} aria-label="Server connection credential reference" value={credentialRef} aria-invalid={Boolean(fieldErrors.credential)} aria-describedby={fieldErrors.credential ? 'server-connection-credential-error' : undefined} onChange={(event) => { setDirty(true); setCredentialRef(event.target.value); clearFieldError('credential'); }} autoComplete="off" className={`mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 font-mono text-xs text-wg-text-primary ${fieldErrors.credential ? invalidControlClass : ''}`} />
              </label>}
              {fieldErrors.credential && <p id="server-connection-credential-error" className={fieldErrorClass}>{fieldErrors.credential}</p>}
            </div>
          </div>
          {message && <div ref={alertRef} tabIndex={-1} role="alert" className="mt-3 rounded border border-wg-danger/35 bg-wg-danger/5 px-3 py-2 text-xs leading-relaxed text-wg-danger">{message}</div>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" data-cancel-server-connection onClick={requestClose} disabled={saving} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary disabled:cursor-not-allowed disabled:opacity-50">Cancel</button>
            <button type="submit" disabled={saving || server.mode !== 'live' || server.status !== 'connected'} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving…' : 'Save connection'}</button>
          </div>
        </form>
      </div>
      {discardPromptOpen && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setDiscardPromptOpen(false); }}>
          <div ref={discardPromptRef} role="alertdialog" aria-modal="true" aria-labelledby="discard-server-connection-title" aria-describedby="discard-server-connection-description" tabIndex={-1} onKeyDown={onDiscardPromptKeyDown} className="w-full max-w-sm rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl">
            <h3 id="discard-server-connection-title" className="text-base font-medium text-wg-text-primary">Discard connection changes?</h3>
            <p id="discard-server-connection-description" className="mt-2 text-sm leading-relaxed text-wg-text-muted">Your unsaved endpoint, model, scope, and credential reference changes will be lost.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button ref={keepEditingRef} type="button" data-keep-server-connection-editing onClick={() => setDiscardPromptOpen(false)} className="rounded border border-wg-border-default px-3 py-1.5 text-xs font-medium text-wg-text-primary hover:bg-wg-bg-surface">Keep editing</button>
              <button type="button" data-discard-server-connection-changes onClick={discardChanges} className="rounded border border-wg-danger/45 bg-wg-danger/10 px-3 py-1.5 text-xs font-medium text-wg-danger hover:bg-wg-danger/15">Discard changes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
