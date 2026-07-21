import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { formatSelectedModelLabel, isModelProviderInScope, modelProviderKindLabels, type ModelProviderKind } from '@/features/models/model-provider-catalog';
import { cn } from '@/shared/lib/cn';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function useSelectedModelLabel() {
  const modelProviders = useUIStore((state) => state.modelProviders);
  const selectedModel = useUIStore((state) => state.selectedModel);

  return useMemo(() => {
    return formatSelectedModelLabel(modelProviders, selectedModel);
  }, [modelProviders, selectedModel.modelId, selectedModel.providerId]);
}

export function ModelSelectorPopover({ compact = false }: { compact?: boolean }) {
  const modelProviders = useUIStore((state) => state.modelProviders);
  const selectedModel = useUIStore((state) => state.selectedModel);
  const setSelectedModel = useUIStore((state) => state.setSelectedModel);
  const setConnectProviderOpen = useUIStore((state) => state.setConnectProviderOpen);
  const setModelSettingsOpen = useUIStore((state) => state.setModelSettingsOpen);
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const selectedSessionId = useUIStore((state) => state.selectedSessionId);
  const modelDiscoveryStatus = useUIStore((state) => state.modelDiscoveryStatus);
  const modelDiscoveryMessage = useUIStore((state) => state.modelDiscoveryMessage);
  const refreshModelProvidersFromControlPlane = useUIStore((state) => state.refreshModelProvidersFromControlPlane);
  const runtimeClient = useWaggleRuntimeStore((state) => state.client);
  const server = useWaggleRuntimeStore((state) => state.server);
  const sessions = useWaggleRuntimeStore((state) => state.sessions);
  const label = useSelectedModelLabel();
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(compact);
  const [query, setQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const normalizedQuery = query.trim().toLowerCase();
  const actorRef = sessions.find((session) => session.id === selectedSessionId)?.actorRef ?? 'desktop:user';
  const filteredProviders = normalizedQuery
    ? modelProviders.map((provider) => ({
      ...provider,
      models: provider.models.filter((model) => `${provider.name} ${model.displayName} ${model.modelId}`.toLowerCase().includes(normalizedQuery)),
    })).filter((provider) => provider.models.length > 0)
    : modelProviders;
  const filteredModelCount = filteredProviders.reduce((count, provider) => count + provider.models.length, 0);

  const closePopover = useCallback((restoreFocus = false) => {
    setOpen(false);
    setQuery('');
    if (restoreFocus) {
      const restoreTriggerFocus = () => triggerRef.current?.focus({ preventScroll: true });
      const focusNeedsRestoration = () => !document.activeElement || document.activeElement === document.body || document.activeElement === document.documentElement;
      restoreTriggerFocus();
      window.queueMicrotask(() => {
        if (focusNeedsRestoration()) restoreTriggerFocus();
      });
      window.requestAnimationFrame(() => {
        if (focusNeedsRestoration()) restoreTriggerFocus();
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    if (!compact && !openAbove) {
      const triggerBounds = triggerRef.current?.getBoundingClientRect();
      const popoverBounds = popoverRef.current?.getBoundingClientRect();
      if (
        triggerBounds
        && popoverBounds
        && popoverBounds.bottom > window.innerHeight - 8
        && triggerBounds.top - popoverBounds.height >= 8
      ) {
        setOpenAbove(true);
      }
    }
    searchRef.current?.focus({ preventScroll: true });
    const focusFrame = requestAnimationFrame(() => {
      if (!popoverRef.current?.contains(document.activeElement)) {
        searchRef.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(focusFrame);
  }, [compact, open, openAbove]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      closePopover(false);
    };
    window.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
    };
  }, [closePopover, open]);

  const onPopoverKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePopover(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const options = Array.from(popoverRef.current?.querySelectorAll<HTMLButtonElement>('button[data-model-option]:not([disabled])') ?? []);
    if (options.length === 0) return;
    event.preventDefault();
    const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : event.key === 'ArrowDown'
          ? (currentIndex + 1 + options.length) % options.length
          : currentIndex < 0 ? options.length - 1 : (currentIndex - 1 + options.length) % options.length;
    options[nextIndex]?.focus();
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) closePopover(false);
          else {
            setOpenAbove(compact);
            setOpen(true);
          }
        }}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            setOpenAbove(compact);
            setOpen(true);
          } else if (open && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closePopover(true);
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'flex h-7 items-center gap-1.5 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 text-xs text-wg-text-secondary transition-colors hover:border-wg-border-default hover:text-wg-text-primary',
          compact && 'border-transparent bg-transparent px-1.5',
        )}
        aria-label="Choose model"
        title="Choose model"
      >
        <span className="max-w-[180px] truncate">{label}</span>
        <ChevronDown size={13} className={cn('transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div ref={popoverRef} role="dialog" aria-label="Choose model" onKeyDown={onPopoverKeyDown} className={cn(
          'absolute right-0 z-50 w-[360px] rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-3 shadow-2xl shadow-black/30',
          openAbove ? 'bottom-full mb-2' : 'top-full mt-2',
        )}>
          <div className="mb-3 flex items-center gap-2">
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search models"
              aria-label="Search models"
              className="min-w-0 flex-1 rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary focus:border-wg-honey focus:outline-none"
            />
            <button type="button" onClick={() => { closePopover(false); triggerRef.current?.focus(); setConnectProviderOpen(true); }} title="Connect provider" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-wg-text-muted transition-colors hover:text-wg-text-primary">
              <Plus size={14} />
            </button>
            <button type="button" onClick={() => { closePopover(false); triggerRef.current?.focus(); setModelSettingsOpen(true); }} title="Model settings" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-wg-text-muted transition-colors hover:text-wg-text-primary">
              <SlidersHorizontal size={14} />
            </button>
          </div>

          {modelDiscoveryStatus === 'loading' && (
            <div role="status" aria-live="polite" className="mb-2 flex min-h-8 items-center gap-2 rounded-md border border-wg-border-subtle bg-wg-bg-surface px-2.5 text-[11px] text-wg-text-muted">
              <RefreshCw size={12} className="animate-spin" /> Loading server models…
            </div>
          )}
          {(modelDiscoveryStatus === 'stale' || modelDiscoveryStatus === 'error') && (
            <div className="mb-2 flex min-h-8 items-center justify-between gap-2 rounded-md border border-wg-honey/30 bg-wg-honey/5 px-2.5 py-1.5 text-[11px] text-wg-text-secondary">
              <span className="min-w-0 truncate" title={modelDiscoveryMessage}>{modelDiscoveryStatus === 'stale' ? 'Server models may be out of date.' : 'Server models are unavailable.'}</span>
              <button
                type="button"
                disabled={server.mode !== 'live' || server.status !== 'connected'}
                onClick={() => void refreshModelProvidersFromControlPlane(runtimeClient.sdk.models)}
                className="shrink-0 rounded border border-wg-border-default px-2 py-1 text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          )}

          <div className="max-h-[360px] overflow-y-auto pr-1">
            {filteredModelCount === 0 && (
              <div className="rounded-md border border-wg-border-subtle bg-wg-bg-surface px-3 py-4 text-center">
                <p className="text-xs text-wg-text-muted">No models match &quot;{query.trim()}&quot;.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    requestAnimationFrame(() => searchRef.current?.focus());
                  }}
                  className="mt-3 rounded border border-wg-border-default px-2.5 py-1 text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-panel hover:text-wg-text-primary"
                >
                  Clear search
                </button>
              </div>
            )}
            {filteredProviders.map((provider) => (
              <section key={provider.id} data-model-provider-source={provider.source} className="mb-3 last:mb-0">
                <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">
                  <span>{provider.name}</span>
                  <span className={provider.status === 'connected' || provider.status === 'local' ? 'text-wg-success' : 'text-wg-honey'}>{provider.stale ? 'stale' : provider.source === 'server-catalog' ? 'discovery only' : provider.status.replace('_', ' ')}</span>
                </div>
                <div className="space-y-1">
                  {provider.models.map((model) => {
                    const selected = selectedModel.providerId === provider.id && selectedModel.modelId === model.modelId;
                    const outsideScope = !isModelProviderInScope(provider, selectedProjectId, actorRef);
                    const disabled = model.disabled || outsideScope || provider.status === 'missing_key' || provider.status === 'invalid_key' || provider.status === 'disabled';
                    return (
                      <button
                        key={`${provider.id}:${model.modelId}`}
                        type="button"
                        data-model-option
                        disabled={disabled}
                        title={disabled ? outsideScope
                          ? provider.scope?.type === 'user' ? 'This connection belongs to another user.' : 'This connection belongs to another project.'
                          : model.disabledReason ?? 'Connect provider before using this model.' : `Use ${model.displayName}`}
                        onClick={() => {
                          setSelectedModel({ providerId: provider.id, modelId: model.modelId, source: 'session' });
                          closePopover(true);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-xs text-wg-text-secondary transition-colors hover:bg-wg-bg-surface hover:text-wg-text-primary disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{model.displayName}</span>
                          {!model.supportsReasoning && <span className="block text-[10px] text-wg-text-faint">Reasoning: Auto only</span>}
                        </span>
                        {selected && <Check size={14} className="text-wg-honey" />}
                      </button>
                    );
                  })}
                </div>
                {provider.source === 'server-catalog' && (
                  <button
                    type="button"
                    onClick={() => { closePopover(false); setConnectProviderOpen(true); }}
                    className="mt-1 w-full rounded-md border border-dashed border-wg-border-default px-2 py-1.5 text-left text-[11px] text-wg-honey transition-colors hover:bg-wg-bg-surface"
                  >
                    Connect on this device
                  </button>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ConnectModelProviderDialog() {
  const open = useUIStore((state) => state.connectProviderOpen);
  const setOpen = useUIStore((state) => state.setConnectProviderOpen);
  const setSelectedModel = useUIStore((state) => state.setSelectedModel);
  const refreshModelProvidersFromWaggleConfig = useUIStore((state) => state.refreshModelProvidersFromWaggleConfig);
  const [providerId, setProviderId] = useState('zai');
  const [kind, setKind] = useState<ModelProviderKind>('openai-compatible');
  const [displayName, setDisplayName] = useState('Z.ai');
  const [baseURL, setBaseURL] = useState('https://open.bigmodel.cn/api/coding/paas/v4');
  const [modelId, setModelId] = useState('glm-5.1');
  const [modelName, setModelName] = useState('GLM 5.1');
  const [credentialMode, setCredentialMode] = useState<'env' | 'local_api_key'>('local_api_key');
  const [envKey, setEnvKey] = useState('ZAI_API_KEY');
  const [localSecret, setLocalSecret] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<'status' | 'error'>('status');
  const providerIdRef = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const { containerRef: dialogRef, onKeyDown: onDialogKeyDown } = useModalFocus<HTMLDivElement>({ open, onClose: close, initialFocusRef: providerIdRef });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setMessage(null);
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
      setSelectedModel({ providerId: providerId.trim(), modelId: modelId.trim(), source: 'global' });
      setLocalSecret('');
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
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="model-provider-dialog-title" tabIndex={-1} onKeyDown={onDialogKeyDown} className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl custom-scrollbar">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="model-provider-dialog-title" className="text-lg font-medium text-wg-text-primary">Model provider settings</h2>
            <p className="mt-1 text-sm text-wg-text-muted">Configure the model provider used for new tasks. Credentials stay on this device and are never added to project files.</p>
          </div>
          <button type="button" onClick={close} aria-label="Close model provider dialog" title="Close" className="text-wg-text-muted hover:text-wg-text-primary">×</button>
        </div>
        <div className="grid gap-3">
          <label className="text-xs text-wg-text-muted">Provider id
            <input ref={providerIdRef} value={providerId} onChange={(event) => setProviderId(event.target.value)} placeholder="zai" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
          </label>
          <label className="text-xs text-wg-text-muted">Provider type
            <select value={kind} onChange={(event) => { const next = event.target.value as ModelProviderKind; setKind(next); setDisplayName(modelProviderKindLabels[next]); setBaseURL(next === 'ollama' ? 'http://localhost:11434/v1' : next === 'openai-compatible' ? '' : baseURL); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary">
              {Object.entries(modelProviderKindLabels).filter(([id]) => id !== 'control-plane').map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="text-xs text-wg-text-muted">Display name
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
          </label>
          <label className="text-xs text-wg-text-muted">Base URL
            <input value={baseURL} onChange={(event) => setBaseURL(event.target.value)} placeholder="https://api.openai.com/v1" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-xs text-wg-text-muted">Model id
              <input value={modelId} onChange={(event) => setModelId(event.target.value)} placeholder="glm-5.1" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
            </label>
            <label className="text-xs text-wg-text-muted">Model name
              <input value={modelName} onChange={(event) => setModelName(event.target.value)} placeholder="GLM 5.1" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
            </label>
          </div>
          <div className="rounded-md border border-wg-border-subtle bg-wg-bg-surface p-3">
            <div className="mb-2 text-[11px] font-medium text-wg-text-secondary">Credential mode</div>
            <div className="mb-3 flex gap-2" role="group" aria-label="Credential mode">
              <button type="button" aria-pressed={credentialMode === 'local_api_key'} onClick={() => setCredentialMode('local_api_key')} className={credentialMode === 'local_api_key' ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-2 py-1 text-xs text-wg-honey' : 'rounded border border-wg-border-subtle px-2 py-1 text-xs text-wg-text-muted'}>Local API key</button>
              <button type="button" aria-pressed={credentialMode === 'env'} onClick={() => setCredentialMode('env')} className={credentialMode === 'env' ? 'rounded border border-wg-honey/40 bg-wg-honey/10 px-2 py-1 text-xs text-wg-honey' : 'rounded border border-wg-border-subtle px-2 py-1 text-xs text-wg-text-muted'}>Env ref</button>
            </div>
            {credentialMode === 'env' ? (
              <label className="text-xs text-wg-text-muted">Environment variable
                <input value={envKey} onChange={(event) => setEnvKey(event.target.value)} placeholder="ZAI_API_KEY" aria-label="Environment variable" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 font-mono text-xs text-wg-text-primary" />
              </label>
            ) : (
              <label className="text-xs text-wg-text-muted">Local API key
                <input type="password" value={localSecret} onChange={(event) => setLocalSecret(event.target.value)} placeholder="Paste key; saved only to ~/.local/share/waggle/auth.json" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-panel px-3 py-2 font-mono text-xs text-wg-text-primary" />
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
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => { setMessageKind('status'); setMessage('The API key is attached only when a task starts and is not retained with run history or evidence.'); }} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">Credential security</button>
          <button type="button" onClick={() => void saveProvider()} disabled={saving} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey hover:bg-wg-honey/15 disabled:cursor-not-allowed disabled:opacity-60">{saving ? 'Saving…' : 'Save provider'}</button>
        </div>
      </div>
    </div>
  );
}

export function ModelSettingsPopover() {
  const open = useUIStore((state) => state.modelSettingsOpen);
  const setOpen = useUIStore((state) => state.setModelSettingsOpen);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const { containerRef: dialogRef, onKeyDown: onDialogKeyDown } = useModalFocus<HTMLDivElement>({
    open,
    onClose: close,
    initialFocusRef: closeButtonRef,
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-settings-dialog-title"
        tabIndex={-1}
        onKeyDown={onDialogKeyDown}
        className="w-full max-w-sm rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4 shadow-2xl shadow-black/30"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="model-settings-dialog-title" className="text-sm font-medium text-wg-text-primary">Model settings</h2>
          <button ref={closeButtonRef} type="button" onClick={close} aria-label="Close model settings" title="Close" className="text-wg-text-muted hover:text-wg-text-primary">×</button>
        </div>
        <div className="space-y-3 text-xs text-wg-text-muted">
          <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
            <div className="mb-1 text-wg-text-secondary">Reasoning default</div>
            <div className="font-mono text-wg-text-primary">{reasoningEffort}</div>
          </div>
          <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">Temperature and max token controls are held for Control Plane model profile support.</div>
        </div>
      </div>
    </div>
  );
}
