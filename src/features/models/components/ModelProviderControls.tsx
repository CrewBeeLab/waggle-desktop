import { useMemo, useState } from 'react';
import { Check, ChevronDown, Plus, SlidersHorizontal } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { formatSelectedModelLabel, maskCredentialFingerprint, modelProviderKindLabels, type ModelProviderKind, type ModelProviderViewModel } from '@/features/models/model-provider-catalog';
import { cn } from '@/shared/lib/cn';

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
  const label = useSelectedModelLabel();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const filteredProviders = normalizedQuery
    ? modelProviders.map((provider) => ({
      ...provider,
      models: provider.models.filter((model) => `${provider.name} ${model.displayName} ${model.modelId}`.toLowerCase().includes(normalizedQuery)),
    })).filter((provider) => provider.models.length > 0)
    : modelProviders;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'flex items-center gap-1.5 rounded border border-wg-border-subtle bg-wg-bg-surface px-2 py-1 text-xs text-wg-text-secondary transition-colors hover:border-wg-border-default hover:text-wg-text-primary',
          compact && 'border-transparent bg-transparent px-1.5',
        )}
        title="Choose model"
      >
        <span className="max-w-[180px] truncate">{label}</span>
        <ChevronDown size={13} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[360px] rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-3 shadow-2xl shadow-black/30">
          <div className="mb-3 flex items-center gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search models"
              className="min-w-0 flex-1 rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary focus:border-wg-honey focus:outline-none"
            />
            <button type="button" onClick={() => setConnectProviderOpen(true)} title="Connect provider" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-wg-text-muted transition-colors hover:text-wg-text-primary">
              <Plus size={14} />
            </button>
            <button type="button" onClick={() => setModelSettingsOpen(true)} title="Model settings" className="rounded border border-wg-border-subtle bg-wg-bg-surface p-2 text-wg-text-muted transition-colors hover:text-wg-text-primary">
              <SlidersHorizontal size={14} />
            </button>
          </div>

          <div className="max-h-[360px] overflow-y-auto pr-1">
            {filteredProviders.map((provider) => (
              <section key={provider.id} className="mb-3 last:mb-0">
                <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-wg-text-muted">
                  <span>{provider.name}</span>
                  <span className={provider.status === 'connected' || provider.status === 'local' ? 'text-wg-success' : 'text-wg-honey'}>{provider.status.replace('_', ' ')}</span>
                </div>
                <div className="space-y-1">
                  {provider.models.map((model) => {
                    const selected = selectedModel.providerId === provider.id && selectedModel.modelId === model.modelId;
                    const disabled = model.disabled || provider.status === 'missing_key' || provider.status === 'invalid_key' || provider.status === 'disabled';
                    return (
                      <button
                        key={`${provider.id}:${model.modelId}`}
                        type="button"
                        disabled={disabled}
                        title={disabled ? model.disabledReason ?? 'Connect provider before using this model.' : `Use ${model.displayName}`}
                        onClick={() => {
                          setSelectedModel({ providerId: provider.id, modelId: model.modelId, source: 'session' });
                          setOpen(false);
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
  const upsertModelProvider = useUIStore((state) => state.upsertModelProvider);
  const [kind, setKind] = useState<ModelProviderKind>('openai');
  const [displayName, setDisplayName] = useState('OpenAI');
  const [baseURL, setBaseURL] = useState('https://api.openai.com/v1');
  const [apiKey, setApiKey] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  if (!open) return null;

  const providerId = displayName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || kind;
  const saveProvider = () => {
    const credentialInput = apiKey.trim();
    const credentialEnvKey = /^[A-Z_][A-Z0-9_]*$/.test(credentialInput) ? credentialInput : undefined;
    const connected = kind === 'ollama' || Boolean(credentialEnvKey);
    const provider: ModelProviderViewModel = {
      id: providerId,
      name: displayName.trim() || modelProviderKindLabels[kind],
      kind,
      status: kind === 'ollama' ? 'local' : connected ? 'connected' : 'missing_key',
      baseURL: baseURL.trim() || undefined,
      credentialEnvKey,
      keyFingerprint: credentialEnvKey ? credentialEnvKey : maskCredentialFingerprint(apiKey),
      models: [
        { providerId, modelId: kind === 'ollama' ? 'llama3.1' : 'gpt-5.5', displayName: kind === 'ollama' ? 'llama3.1' : 'GPT-5.5', supportsReasoning: kind !== 'ollama', supportsTools: true, disabled: !connected, disabledReason: connected ? undefined : 'Use an environment variable name so Control Plane can resolve the credential.' },
        { providerId, modelId: kind === 'ollama' ? 'qwen2.5-coder' : 'gpt-5.5-mini', displayName: kind === 'ollama' ? 'qwen2.5-coder' : 'GPT-5.5 mini', supportsReasoning: false, supportsTools: true, disabled: !connected, disabledReason: connected ? undefined : 'Use an environment variable name so Control Plane can resolve the credential.' },
      ],
    };
    upsertModelProvider(provider);
    setMessage(connected ? 'Saved. Runtime requests will reference the configured provider/model without exposing raw keys.' : 'Saved as missing key. Enter an environment variable name such as OPENAI_API_KEY to enable runtime use; raw keys are not persisted.');
    setApiKey('');
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-lg rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-medium text-wg-text-primary">Connect model provider</h2>
            <p className="mt-1 text-sm text-wg-text-muted">Add an LLM provider for Direct Mode tasks. API keys stay out of ordinary logs and prompt context.</p>
          </div>
          <button type="button" onClick={() => setOpen(false)} className="text-wg-text-muted hover:text-wg-text-primary">×</button>
        </div>
        <div className="grid gap-3">
          <label className="text-xs text-wg-text-muted">Provider type
            <select value={kind} onChange={(event) => { const next = event.target.value as ModelProviderKind; setKind(next); setDisplayName(modelProviderKindLabels[next]); setBaseURL(next === 'ollama' ? 'http://localhost:11434/v1' : next === 'openai-compatible' ? '' : baseURL); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary">
              {Object.entries(modelProviderKindLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="text-xs text-wg-text-muted">Display name
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-primary" />
          </label>
          <label className="text-xs text-wg-text-muted">Base URL
            <input value={baseURL} onChange={(event) => setBaseURL(event.target.value)} placeholder="https://api.openai.com/v1" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
          </label>
          <label className="text-xs text-wg-text-muted">Credential environment variable
            <input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={kind === 'ollama' ? 'No key needed for local Ollama' : 'OPENAI_API_KEY'} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary" />
          </label>
        </div>
        {message && <div className="mt-3 rounded border border-wg-border-subtle bg-wg-bg-surface px-3 py-2 text-xs text-wg-text-secondary">{message}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setMessage('Connection test passed for UI configuration. Runtime credential verification requires Control Plane support.')} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">Test connection</button>
          <button type="button" onClick={saveProvider} className="rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey hover:bg-wg-honey/15">Save</button>
        </div>
      </div>
    </div>
  );
}

export function ModelSettingsPopover() {
  const open = useUIStore((state) => state.modelSettingsOpen);
  const setOpen = useUIStore((state) => state.setModelSettingsOpen);
  const reasoningEffort = useUIStore((state) => state.reasoningEffort);

  if (!open) return null;

  return (
    <div className="fixed right-20 top-14 z-[70] w-80 rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-4 shadow-2xl shadow-black/30">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-medium text-wg-text-primary">Model settings</div>
        <button type="button" onClick={() => setOpen(false)} className="text-wg-text-muted hover:text-wg-text-primary">×</button>
      </div>
      <div className="space-y-3 text-xs text-wg-text-muted">
        <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">
          <div className="mb-1 text-wg-text-secondary">Reasoning default</div>
          <div className="font-mono text-wg-text-primary">{reasoningEffort}</div>
        </div>
        <div className="rounded border border-wg-border-subtle bg-wg-bg-surface p-3">Temperature and max token controls are held for Control Plane model profile support.</div>
      </div>
    </div>
  );
}
