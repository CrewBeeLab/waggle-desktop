import { useCallback, useEffect, useRef, useState } from 'react';
import { useUIStore } from '@/app/state/ui-store';
import { validateModelBaseURL } from '@/features/models/model-base-url';
import { modelProviderKindLabels, type ModelProviderKind } from '@/features/models/model-provider-catalog';
import { UnsavedChangesPrompt } from '@/shared/components/UnsavedChangesPrompt';
import { cn } from '@/shared/lib/cn';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';

const zaiDeviceEndpoints = {
  coding_plan: {
    displayName: 'Z.ai Coding Plan',
    baseURL: 'https://open.bigmodel.cn/api/coding/paas/v4',
  },
  standard: {
    displayName: 'Z.ai Standard API',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
  },
} as const;

type ZaiDeviceEndpoint = keyof typeof zaiDeviceEndpoints | 'custom';
type DeviceProviderField = 'providerId' | 'baseURL' | 'modelId' | 'credential';

const fieldErrorClass = 'mt-1 block text-[11px] leading-relaxed text-wg-danger';
const invalidControlClass = 'border-wg-danger/70 focus:border-wg-danger';

const zaiEndpointFromBaseURL = (baseURL: string): ZaiDeviceEndpoint => {
  const normalized = baseURL.trim().replace(/\/$/, '');
  if (normalized === zaiDeviceEndpoints.coding_plan.baseURL) return 'coding_plan';
  if (normalized === zaiDeviceEndpoints.standard.baseURL) return 'standard';
  return 'custom';
};

export function ConnectModelProviderDialog() {
  const open = useUIStore((state) => state.connectProviderOpen);
  const target = useUIStore((state) => state.deviceModelProviderTarget);
  const deviceModelProviders = useUIStore((state) => state.deviceModelProviders);
  const setTarget = useUIStore((state) => state.setDeviceModelProviderTarget);
  const setSelectedModel = useUIStore((state) => state.setSelectedModel);
  const setDefaultModel = useUIStore((state) => state.setDefaultModel);
  const refreshModelProvidersFromWaggleConfig = useUIStore((state) => state.refreshModelProvidersFromWaggleConfig);
  const [providerId, setProviderId] = useState('zai');
  const [kind, setKind] = useState<ModelProviderKind>('openai-compatible');
  const [displayName, setDisplayName] = useState<string>(zaiDeviceEndpoints.coding_plan.displayName);
  const [baseURL, setBaseURL] = useState<string>(zaiDeviceEndpoints.coding_plan.baseURL);
  const [modelId, setModelId] = useState('glm-5.2');
  const [modelName, setModelName] = useState('GLM-5.2');
  const [credentialMode, setCredentialMode] = useState<'preserve' | 'env' | 'local_api_key' | 'none'>('local_api_key');
  const [envKey, setEnvKey] = useState('ZAI_API_KEY');
  const [localSecret, setLocalSecret] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<'status' | 'error'>('status');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<DeviceProviderField, string>>>({});
  const providerIdRef = useRef<HTMLInputElement>(null);
  const displayNameRef = useRef<HTMLInputElement>(null);
  const baseURLRef = useRef<HTMLInputElement>(null);
  const modelIdRef = useRef<HTMLInputElement>(null);
  const credentialRef = useRef<HTMLInputElement>(null);
  const editingProvider = target?.mode === 'edit'
    ? deviceModelProviders.find((provider) => provider.id === target.providerId)
    : undefined;
  const editing = target?.mode === 'edit';
  const close = useCallback(() => setTarget(null), [setTarget]);
  const requestClose = useCallback(() => {
    if (saving) return;
    if (dirty) {
      setDiscardPromptOpen(true);
      return;
    }
    close();
  }, [close, dirty, saving]);
  const discardChanges = useCallback(() => {
    setDirty(false);
    setDiscardPromptOpen(false);
    close();
  }, [close]);
  const { containerRef: dialogRef, onKeyDown: onDialogKeyDown } = useModalFocus<HTMLDivElement>({ open, onClose: requestClose, initialFocusRef: editing ? displayNameRef : providerIdRef });
  const showZaiEndpointPreset = providerId.trim().toLowerCase() === 'zai' && kind === 'openai-compatible';
  const zaiEndpoint = zaiEndpointFromBaseURL(baseURL);

  useEffect(() => {
    if (!open) return;
    if (editingProvider) {
      const model = editingProvider.models[0];
      setProviderId(editingProvider.providerId);
      setKind(editingProvider.kind);
      setDisplayName(editingProvider.name);
      setBaseURL(editingProvider.baseURL ?? '');
      setModelId(model?.modelId ?? '');
      setModelName(model?.displayName ?? model?.modelId ?? '');
      if (editingProvider.credentialSource === 'waggle_auth') setCredentialMode('preserve');
      else if (editingProvider.credentialSource === 'env') setCredentialMode('env');
      else setCredentialMode('none');
      setEnvKey(editingProvider.credentialEnvKey ?? 'ZAI_API_KEY');
      setLocalSecret('');
    } else {
      setProviderId('zai');
      setKind('openai-compatible');
      setDisplayName(zaiDeviceEndpoints.coding_plan.displayName);
      setBaseURL(zaiDeviceEndpoints.coding_plan.baseURL);
      setModelId('glm-5.2');
      setModelName('GLM-5.2');
      setCredentialMode('local_api_key');
      setEnvKey('ZAI_API_KEY');
      setLocalSecret('');
    }
    setMessage(null);
    setDirty(false);
    setDiscardPromptOpen(false);
    setFieldErrors({});
  }, [open, target]);

  const clearFieldError = (field: DeviceProviderField) => {
    const clearsLastError = Boolean(fieldErrors[field]) && Object.keys(fieldErrors).length === 1;
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    if (clearsLastError && messageKind === 'error') setMessage(null);
  };

  if (!open) return null;

  const saveProvider = async () => {
    if (!window.waggleDesktop) {
      setMessageKind('error');
      setMessage('Desktop model config requires Electron. Web preview cannot write ~/.config/waggle/config.json.');
      return;
    }

    const errors: Partial<Record<DeviceProviderField, string>> = {};
    if (!providerId.trim()) errors.providerId = 'Provider id is required.';
    const baseURLError = validateModelBaseURL(baseURL);
    if (baseURLError) errors.baseURL = baseURLError;
    if ((kind === 'openai-compatible' || kind === 'ollama') && !baseURL.trim()) {
      errors.baseURL = 'Enter the endpoint used by this provider.';
    }
    if (!modelId.trim()) errors.modelId = 'Model id is required.';
    if (credentialMode === 'env') {
      if (!envKey.trim()) errors.credential = 'Environment variable name is required.';
      else if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(envKey.trim())) errors.credential = 'Environment variable must start with a letter or underscore and contain only letters, numbers, and underscores.';
    } else if (credentialMode === 'local_api_key' && !localSecret.trim()) {
      errors.credential = 'API key is required.';
    }
    const firstError = (Object.keys(errors) as DeviceProviderField[])[0];
    if (firstError) {
      setFieldErrors(errors);
      setMessageKind('error');
      setMessage('Review the highlighted fields before saving this provider.');
      const refs: Record<DeviceProviderField, React.RefObject<HTMLInputElement | null>> = {
        providerId: providerIdRef,
        baseURL: baseURLRef,
        modelId: modelIdRef,
        credential: credentialRef,
      };
      requestAnimationFrame(() => {
        refs[firstError].current?.focus({ preventScroll: true });
        refs[firstError].current?.scrollIntoView({ block: 'center' });
      });
      return;
    }

    setSaving(true);
    setMessage(null);
    setMessageKind('status');
    setFieldErrors({});
    try {
      await window.waggleDesktop.waggleConfig.saveModelProvider({
        providerId: providerId.trim(),
        name: displayName.trim(),
        kind,
        baseURL: baseURL.trim(),
        modelId: modelId.trim(),
        modelName: modelName.trim(),
        credential: credentialMode === 'env'
          ? { mode: 'env', envKey: envKey.trim() }
          : credentialMode === 'local_api_key'
            ? { mode: 'local_api_key', secret: localSecret.trim() }
            : credentialMode === 'preserve'
              ? { mode: 'preserve', providerId: providerId.trim() }
              : { mode: 'none' },
        setDefault: true,
      });
      await refreshModelProvidersFromWaggleConfig();
      const selection = { providerId: providerId.trim(), modelId: modelId.trim(), source: 'global' as const };
      setDefaultModel(selection);
      setSelectedModel(selection);
      setLocalSecret('');
      setDirty(false);
      setFieldErrors({});
      setMessage(credentialMode === 'env'
        ? `Saved. New tasks will read the API key from ${envKey.trim()}; no key was stored by Waggle Desktop.`
        : credentialMode === 'none'
          ? 'Saved. This provider does not require a credential.'
          : credentialMode === 'preserve'
            ? 'Saved. The existing device credential was retained without exposing or rewriting it.'
            : 'Saved. The API key is kept in local Waggle credentials and is not written to project configuration.');
    } catch (error) {
      setMessageKind('error');
      setMessage(error instanceof Error ? error.message : 'Unable to save Waggle model config.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-hidden={discardPromptOpen || undefined} aria-labelledby="model-provider-dialog-title" tabIndex={-1} onKeyDown={onDialogKeyDown} className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-wg-border-subtle bg-wg-bg-panel shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-wg-border-subtle px-5 py-4">
          <div>
            <h2 id="model-provider-dialog-title" className="text-lg font-medium text-wg-text-primary">{editing ? 'Edit device provider' : 'Add device provider'}</h2>
            <p className="mt-1 text-sm text-wg-text-muted">Configure the model provider used for new tasks. Credentials stay on this device and are never added to project files.</p>
          </div>
          <button type="button" onClick={requestClose} disabled={saving} aria-label="Close model provider dialog" title="Close" className="min-h-7 min-w-7 rounded text-wg-text-muted hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">×</button>
        </div>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); void saveProvider(); }} noValidate>
        <div data-device-provider-form-scroll className="min-h-0 overflow-y-auto px-5 py-4 custom-scrollbar">
        <div className="grid gap-3">
          <label className="text-xs text-wg-text-muted">Provider id
            <input ref={providerIdRef} value={providerId} readOnly={editing} aria-readonly={editing} aria-invalid={Boolean(fieldErrors.providerId)} aria-describedby={fieldErrors.providerId ? 'device-provider-id-error' : editing ? 'device-provider-id-help' : undefined} onChange={(event) => { setDirty(true); setProviderId(event.target.value); clearFieldError('providerId'); }} placeholder="zai" className={cn('mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary read-only:cursor-not-allowed read-only:text-wg-text-muted', fieldErrors.providerId && invalidControlClass)} />
            {fieldErrors.providerId && <span id="device-provider-id-error" className={fieldErrorClass}>{fieldErrors.providerId}</span>}
            {editing && <span id="device-provider-id-help" className="mt-1 block text-[11px] leading-relaxed text-wg-text-faint">Provider id is the stable credential identity and cannot be changed.</span>}
          </label>
          <label className="text-xs text-wg-text-muted">Provider type
            <select value={kind} onChange={(event) => { setDirty(true); const next = event.target.value as ModelProviderKind; setKind(next); setDisplayName(modelProviderKindLabels[next]); setBaseURL(next === 'ollama' ? 'http://localhost:11434/v1' : next === 'openai-compatible' ? '' : baseURL); if (next === 'ollama') setCredentialMode('none'); else if (credentialMode === 'none') setCredentialMode('local_api_key'); clearFieldError('baseURL'); clearFieldError('credential'); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary">
              {Object.entries(modelProviderKindLabels).filter(([id]) => id !== 'control-plane').map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="text-xs text-wg-text-muted">Display name
            <input ref={displayNameRef} aria-label="Device provider display name" value={displayName} onChange={(event) => { setDirty(true); setDisplayName(event.target.value); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
          </label>
          {showZaiEndpointPreset && (
            <label className="text-xs text-wg-text-muted">Z.ai endpoint
              <select
                aria-label="Z.ai endpoint"
                value={zaiEndpoint}
                onChange={(event) => {
                  setDirty(true);
                  clearFieldError('baseURL');
                  const endpoint = event.target.value as ZaiDeviceEndpoint;
                  if (endpoint === 'custom') {
                    setBaseURL('');
                    setDisplayName('Z.ai Custom');
                    return;
                  }
                  setBaseURL(zaiDeviceEndpoints[endpoint].baseURL);
                  setDisplayName(zaiDeviceEndpoints[endpoint].displayName);
                }}
                className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary"
              >
                <option value="coding_plan">Coding Plan — recommended for coding subscriptions</option>
                <option value="standard">Standard API — usage-based account</option>
                <option value="custom">Custom endpoint</option>
              </select>
              <span className="mt-1 block text-[11px] leading-relaxed text-wg-text-faint">Coding Plan and Standard API use different account entitlements and never fall back to each other.</span>
            </label>
          )}
          <label className="text-xs text-wg-text-muted">Base URL
            <input ref={baseURLRef} aria-label="Device provider Base URL" value={baseURL} aria-invalid={Boolean(fieldErrors.baseURL)} aria-describedby={fieldErrors.baseURL ? 'device-provider-base-url-error' : undefined} onChange={(event) => { setDirty(true); setBaseURL(event.target.value); clearFieldError('baseURL'); }} placeholder="https://api.openai.com/v1" className={cn('mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary', fieldErrors.baseURL && invalidControlClass)} />
            {fieldErrors.baseURL && <span id="device-provider-base-url-error" className={fieldErrorClass}>{fieldErrors.baseURL}</span>}
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-xs text-wg-text-muted">Model id
              <input ref={modelIdRef} aria-label="Device provider model ID" value={modelId} aria-invalid={Boolean(fieldErrors.modelId)} aria-describedby={fieldErrors.modelId ? 'device-provider-model-id-error' : undefined} onChange={(event) => { setDirty(true); setModelId(event.target.value); clearFieldError('modelId'); }} placeholder="glm-5.2" className={cn('mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary', fieldErrors.modelId && invalidControlClass)} />
              {fieldErrors.modelId && <span id="device-provider-model-id-error" className={fieldErrorClass}>{fieldErrors.modelId}</span>}
            </label>
            <label className="text-xs text-wg-text-muted">Model name
              <input aria-label="Device provider model name" value={modelName} onChange={(event) => { setDirty(true); setModelName(event.target.value); }} placeholder="GLM-5.2" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
            </label>
          </div>
          <div className={cn('rounded-md border border-wg-border-subtle bg-wg-bg-surface p-3', fieldErrors.credential && 'border-wg-danger/70')}>
            <div className="mb-2 text-[11px] font-medium text-wg-text-secondary">Credential mode</div>
            <div className="mb-3 flex gap-2" role="group" aria-label="Credential mode">
              {editingProvider?.credentialSource === 'waggle_auth' && <button type="button" aria-pressed={credentialMode === 'preserve'} onClick={() => { setDirty(true); setCredentialMode('preserve'); setLocalSecret(''); clearFieldError('credential'); }} className={credentialMode === 'preserve' ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-2 py-1 text-xs text-wg-honey' : 'rounded border border-wg-border-subtle px-2 py-1 text-xs text-wg-text-muted'}>Stored key</button>}
              <button type="button" aria-pressed={credentialMode === 'local_api_key'} onClick={() => { setDirty(true); setCredentialMode('local_api_key'); setLocalSecret(''); clearFieldError('credential'); }} className={credentialMode === 'local_api_key' ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-2 py-1 text-xs text-wg-honey' : 'rounded border border-wg-border-subtle px-2 py-1 text-xs text-wg-text-muted'}>{editingProvider?.credentialSource === 'waggle_auth' ? 'Replace key' : 'Local API key'}</button>
              <button type="button" aria-pressed={credentialMode === 'env'} onClick={() => { setDirty(true); setCredentialMode('env'); clearFieldError('credential'); }} className={credentialMode === 'env' ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-2 py-1 text-xs text-wg-honey' : 'rounded border border-wg-border-subtle px-2 py-1 text-xs text-wg-text-muted'}>Env ref</button>
              {kind === 'ollama' && <button type="button" aria-pressed={credentialMode === 'none'} onClick={() => { setDirty(true); setCredentialMode('none'); clearFieldError('credential'); }} className={credentialMode === 'none' ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-2 py-1 text-xs text-wg-honey' : 'rounded border border-wg-border-subtle px-2 py-1 text-xs text-wg-text-muted'}>No key</button>}
            </div>
            {credentialMode === 'preserve' ? (
              <div data-stored-device-credential className="rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 text-xs text-wg-text-secondary">Keep the existing credential stored on this device{editingProvider?.keyFingerprint ? ` (${editingProvider.keyFingerprint})` : ''}. Its value is never loaded into this window.</div>
            ) : credentialMode === 'none' ? (
              <div className="rounded border border-wg-border-subtle bg-wg-bg-panel px-3 py-2 text-xs text-wg-text-secondary">No credential will be attached. Use this only for a trusted local endpoint such as Ollama.</div>
            ) : credentialMode === 'env' ? (
              <label className="text-xs text-wg-text-muted">Environment variable
                <input ref={credentialRef} value={envKey} aria-invalid={Boolean(fieldErrors.credential)} aria-describedby={fieldErrors.credential ? 'device-provider-credential-error' : undefined} onChange={(event) => { setDirty(true); setEnvKey(event.target.value); clearFieldError('credential'); }} placeholder="ZAI_API_KEY" aria-label="Environment variable" className={cn('mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 font-mono text-xs text-wg-text-primary', fieldErrors.credential && invalidControlClass)} />
              </label>
            ) : (
              <label className="text-xs text-wg-text-muted">Local API key
                <input ref={credentialRef} type="password" aria-label="Local API key" value={localSecret} aria-invalid={Boolean(fieldErrors.credential)} aria-describedby={fieldErrors.credential ? 'device-provider-credential-error' : undefined} onChange={(event) => { setDirty(true); setLocalSecret(event.target.value); clearFieldError('credential'); }} placeholder="Paste key; saved only to ~/.local/share/waggle/auth.json" className={cn('mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 font-mono text-xs text-wg-text-primary', fieldErrors.credential && invalidControlClass)} />
              </label>
            )}
            {fieldErrors.credential && <p id="device-provider-credential-error" className={fieldErrorClass}>{fieldErrors.credential}</p>}
          </div>
          <div className="rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-[11px] leading-relaxed text-wg-text-muted">
            Raw API keys are never written to project configuration or browser storage.
          </div>
        </div>
        {message && (
          <div
            role={messageKind === 'error' ? 'alert' : 'status'}
            aria-live={messageKind === 'error' ? 'assertive' : 'polite'}
            className={cn('mt-3 rounded border bg-wg-bg-surface px-3 py-2 text-xs', messageKind === 'error' ? 'border-wg-danger/35 text-wg-danger' : 'border-wg-border-subtle text-wg-text-secondary')}
          >
            {message}
          </div>
        )}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-wg-border-subtle px-5 py-4">
          <button type="button" onClick={() => { setMessageKind('status'); setMessage('The API key is attached only when a task starts and is not retained with run history or evidence.'); }} className="mr-auto rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">Credential security</button>
          <button type="button" data-cancel-device-provider onClick={requestClose} disabled={saving} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface disabled:cursor-not-allowed disabled:opacity-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">{saving ? 'Saving…' : editing ? 'Save changes' : 'Save provider'}</button>
        </div>
        </form>
      </div>
      <UnsavedChangesPrompt
        open={discardPromptOpen}
        context="device-model-provider"
        title="Discard provider changes?"
        description="Your unsaved provider, endpoint, model, and credential changes will be lost."
        onKeepEditing={() => setDiscardPromptOpen(false)}
        onDiscard={discardChanges}
      />
    </div>
  );
}
