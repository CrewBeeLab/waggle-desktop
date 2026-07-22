import { useCallback, useEffect, useRef, useState } from 'react';
import { useUIStore } from '@/app/state/ui-store';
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

const zaiEndpointFromBaseURL = (baseURL: string): ZaiDeviceEndpoint => {
  const normalized = baseURL.trim().replace(/\/$/, '');
  if (normalized === zaiDeviceEndpoints.coding_plan.baseURL) return 'coding_plan';
  if (normalized === zaiDeviceEndpoints.standard.baseURL) return 'standard';
  return 'custom';
};

export function ConnectModelProviderDialog() {
  const open = useUIStore((state) => state.connectProviderOpen);
  const setOpen = useUIStore((state) => state.setConnectProviderOpen);
  const setSelectedModel = useUIStore((state) => state.setSelectedModel);
  const setDefaultModel = useUIStore((state) => state.setDefaultModel);
  const refreshModelProvidersFromWaggleConfig = useUIStore((state) => state.refreshModelProvidersFromWaggleConfig);
  const [providerId, setProviderId] = useState('zai');
  const [kind, setKind] = useState<ModelProviderKind>('openai-compatible');
  const [displayName, setDisplayName] = useState<string>(zaiDeviceEndpoints.coding_plan.displayName);
  const [baseURL, setBaseURL] = useState<string>(zaiDeviceEndpoints.coding_plan.baseURL);
  const [modelId, setModelId] = useState('glm-5.2');
  const [modelName, setModelName] = useState('GLM-5.2');
  const [credentialMode, setCredentialMode] = useState<'env' | 'local_api_key'>('local_api_key');
  const [envKey, setEnvKey] = useState('ZAI_API_KEY');
  const [localSecret, setLocalSecret] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<'status' | 'error'>('status');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false);
  const providerIdRef = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), [setOpen]);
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
  const { containerRef: dialogRef, onKeyDown: onDialogKeyDown } = useModalFocus<HTMLDivElement>({ open, onClose: requestClose, initialFocusRef: providerIdRef });
  const showZaiEndpointPreset = providerId.trim().toLowerCase() === 'zai' && kind === 'openai-compatible';
  const zaiEndpoint = zaiEndpointFromBaseURL(baseURL);

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    setDirty(false);
    setDiscardPromptOpen(false);
  }, [open]);

  if (!open) return null;

  const saveProvider = async () => {
    if (!window.waggleDesktop) {
      setMessage('Desktop model config requires Electron. Web preview cannot write ~/.config/waggle/config.json.');
      return;
    }

    setSaving(true);
    setMessage(null);
    setMessageKind('status');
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
          : { mode: 'local_api_key', secret: localSecret.trim() },
        setDefault: true,
      });
      await refreshModelProvidersFromWaggleConfig();
      const selection = { providerId: providerId.trim(), modelId: modelId.trim(), source: 'global' as const };
      setDefaultModel(selection);
      setSelectedModel(selection);
      setLocalSecret('');
      setDirty(false);
      setMessage(credentialMode === 'env'
        ? `Saved. New tasks will read the API key from ${envKey.trim()}; no key was stored by Waggle Desktop.`
        : 'Saved. The API key is kept in local Waggle credentials and is not written to project configuration.');
    } catch (error) {
      setMessageKind('error');
      setMessage(error instanceof Error ? error.message : 'Unable to save Waggle model config.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-hidden={discardPromptOpen || undefined} aria-labelledby="model-provider-dialog-title" tabIndex={-1} onKeyDown={onDialogKeyDown} className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl custom-scrollbar">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="model-provider-dialog-title" className="text-lg font-medium text-wg-text-primary">Model provider settings</h2>
            <p className="mt-1 text-sm text-wg-text-muted">Configure the model provider used for new tasks. Credentials stay on this device and are never added to project files.</p>
          </div>
          <button type="button" onClick={requestClose} disabled={saving} aria-label="Close model provider dialog" title="Close" className="min-h-7 min-w-7 rounded text-wg-text-muted hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50">×</button>
        </div>
        <div className="grid gap-3">
          <label className="text-xs text-wg-text-muted">Provider id
            <input ref={providerIdRef} value={providerId} onChange={(event) => { setDirty(true); setProviderId(event.target.value); }} placeholder="zai" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
          </label>
          <label className="text-xs text-wg-text-muted">Provider type
            <select value={kind} onChange={(event) => { setDirty(true); const next = event.target.value as ModelProviderKind; setKind(next); setDisplayName(modelProviderKindLabels[next]); setBaseURL(next === 'ollama' ? 'http://localhost:11434/v1' : next === 'openai-compatible' ? '' : baseURL); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary">
              {Object.entries(modelProviderKindLabels).filter(([id]) => id !== 'control-plane').map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="text-xs text-wg-text-muted">Display name
            <input aria-label="Device provider display name" value={displayName} onChange={(event) => { setDirty(true); setDisplayName(event.target.value); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
          </label>
          {showZaiEndpointPreset && (
            <label className="text-xs text-wg-text-muted">Z.ai endpoint
              <select
                aria-label="Z.ai endpoint"
                value={zaiEndpoint}
                onChange={(event) => {
                  setDirty(true);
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
            <input aria-label="Device provider Base URL" value={baseURL} onChange={(event) => { setDirty(true); setBaseURL(event.target.value); }} placeholder="https://api.openai.com/v1" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-xs text-wg-text-muted">Model id
              <input aria-label="Device provider model ID" value={modelId} onChange={(event) => { setDirty(true); setModelId(event.target.value); }} placeholder="glm-5.2" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
            </label>
            <label className="text-xs text-wg-text-muted">Model name
              <input aria-label="Device provider model name" value={modelName} onChange={(event) => { setDirty(true); setModelName(event.target.value); }} placeholder="GLM-5.2" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
            </label>
          </div>
          <div className="rounded-md border border-wg-border-subtle bg-wg-bg-surface p-3">
            <div className="mb-2 text-[11px] font-medium text-wg-text-secondary">Credential mode</div>
            <div className="mb-3 flex gap-2" role="group" aria-label="Credential mode">
              <button type="button" aria-pressed={credentialMode === 'local_api_key'} onClick={() => { setDirty(true); setCredentialMode('local_api_key'); }} className={credentialMode === 'local_api_key' ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-2 py-1 text-xs text-wg-honey' : 'rounded border border-wg-border-subtle px-2 py-1 text-xs text-wg-text-muted'}>Local API key</button>
              <button type="button" aria-pressed={credentialMode === 'env'} onClick={() => { setDirty(true); setCredentialMode('env'); }} className={credentialMode === 'env' ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-2 py-1 text-xs text-wg-honey' : 'rounded border border-wg-border-subtle px-2 py-1 text-xs text-wg-text-muted'}>Env ref</button>
            </div>
            {credentialMode === 'env' ? (
              <label className="text-xs text-wg-text-muted">Environment variable
                <input value={envKey} onChange={(event) => { setDirty(true); setEnvKey(event.target.value); }} placeholder="ZAI_API_KEY" aria-label="Environment variable" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 font-mono text-xs text-wg-text-primary" />
              </label>
            ) : (
              <label className="text-xs text-wg-text-muted">Local API key
                <input type="password" value={localSecret} onChange={(event) => { setDirty(true); setLocalSecret(event.target.value); }} placeholder="Paste key; saved only to ~/.local/share/waggle/auth.json" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 font-mono text-xs text-wg-text-primary" />
              </label>
            )}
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
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => { setMessageKind('status'); setMessage('The API key is attached only when a task starts and is not retained with run history or evidence.'); }} className="mr-auto rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">Credential security</button>
          <button type="button" data-cancel-device-provider onClick={requestClose} disabled={saving} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface disabled:cursor-not-allowed disabled:opacity-50">Cancel</button>
          <button type="button" onClick={() => void saveProvider()} disabled={saving} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">{saving ? 'Saving…' : 'Save provider'}</button>
        </div>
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
