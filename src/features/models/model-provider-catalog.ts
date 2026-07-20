export type ModelProviderKind = 'control-plane' | 'openai' | 'anthropic' | 'google' | 'openrouter' | 'github-copilot' | 'ollama' | 'openai-compatible';
export type ModelProviderStatus = 'connected' | 'missing_key' | 'invalid_key' | 'local' | 'disabled' | 'error';
export type ModelRuntimeKind = 'openai-responses' | 'openai-chat-completions' | 'anthropic-messages' | 'google-generative-ai' | 'google-vertex' | 'bedrock-converse' | 'openai-compatible' | 'ollama' | 'custom';

export interface ModelViewModel {
  providerId: string;
  modelId: string;
  displayName: string;
  supportsReasoning?: boolean;
  supportsTools?: boolean;
  disabled?: boolean;
  disabledReason?: string;
}

export interface ModelProviderViewModel {
  id: string;
  providerId?: string;
  connectionId?: string;
  name: string;
  kind: ModelProviderKind;
  runtimeKind?: ModelRuntimeKind;
  source?: 'control-plane-default' | 'server-catalog' | 'server-connection' | 'device';
  catalogVersion?: string;
  status: ModelProviderStatus;
  baseURL?: string;
  credentialEnvKey?: string;
  credentialSource?: 'control-plane' | 'env' | 'waggle_auth' | 'none' | 'unknown';
  credentialRef?: string;
  keyFingerprint?: string;
  models: ModelViewModel[];
}

export interface ComposerModelSelection {
  providerId: string;
  modelId: string;
  source: 'session' | 'project' | 'global';
}

export const modelProviderKindLabels: Record<ModelProviderKind, string> = {
  'control-plane': 'Control Plane default',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  openrouter: 'OpenRouter',
  'github-copilot': 'GitHub Copilot',
  ollama: 'Ollama',
  'openai-compatible': 'Custom OpenAI-compatible',
};

export const defaultModelProviders: ModelProviderViewModel[] = [
  {
    id: 'control-plane-default',
    providerId: 'control-plane-default',
    name: 'Control Plane',
    kind: 'control-plane',
    status: 'connected',
    source: 'control-plane-default',
    models: [
      { providerId: 'control-plane-default', modelId: 'server-default', displayName: 'Server default', supportsReasoning: true, supportsTools: true },
    ],
  },
];

export const maskCredentialFingerprint = (value: string) => {
  const trimmed = value.trim();
  return trimmed ? `••••${trimmed.slice(-4)}` : undefined;
};

export const formatSelectedModelLabel = (modelProviders: ModelProviderViewModel[], selectedModel: ComposerModelSelection) => {
  const provider = modelProviders.find((item) => item.id === selectedModel.providerId);
  const model = provider?.models.find((item) => item.modelId === selectedModel.modelId);
  if (!provider || !model) return 'No model configured';
  return `${provider.name} · ${model.displayName}`;
};
