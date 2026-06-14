export type ModelProviderKind = 'openai' | 'anthropic' | 'google' | 'openrouter' | 'github-copilot' | 'ollama' | 'openai-compatible';
export type ModelProviderStatus = 'connected' | 'missing_key' | 'invalid_key' | 'local' | 'disabled' | 'error';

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
  name: string;
  kind: ModelProviderKind;
  status: ModelProviderStatus;
  baseURL?: string;
  credentialEnvKey?: string;
  keyFingerprint?: string;
  models: ModelViewModel[];
}

export interface ComposerModelSelection {
  providerId: string;
  modelId: string;
  source: 'session' | 'project' | 'global';
}

export const modelProviderKindLabels: Record<ModelProviderKind, string> = {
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
    id: 'github-copilot',
    name: 'GitHub Copilot',
    kind: 'github-copilot',
    status: 'missing_key',
    models: [
      { providerId: 'github-copilot', modelId: 'gpt-5.5', displayName: 'GPT-5.5', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect provider to use this model.' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai',
    status: 'missing_key',
    baseURL: 'https://api.openai.com/v1',
    models: [
      { providerId: 'openai', modelId: 'gpt-5.5', displayName: 'GPT-5.5', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect OpenAI before sending tasks.' },
      { providerId: 'openai', modelId: 'gpt-5.5-mini', displayName: 'GPT-5.5 mini', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect OpenAI before sending tasks.' },
    ],
  },
  {
    id: 'google',
    name: 'Google',
    kind: 'google',
    status: 'missing_key',
    models: [
      { providerId: 'google', modelId: 'gemini-3.1-pro-preview', displayName: 'Gemini 3.1 Pro Preview', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect Google before sending tasks.' },
      { providerId: 'google', modelId: 'gemini-3.5-flash', displayName: 'Gemini 3.5 Flash', supportsReasoning: false, supportsTools: true, disabled: true, disabledReason: 'Connect Google before sending tasks.' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'anthropic',
    status: 'missing_key',
    models: [
      { providerId: 'anthropic', modelId: 'claude-sonnet', displayName: 'Claude Sonnet', supportsReasoning: true, supportsTools: true, disabled: true, disabledReason: 'Connect Anthropic before sending tasks.' },
      { providerId: 'anthropic', modelId: 'claude-haiku', displayName: 'Claude Haiku', supportsReasoning: false, supportsTools: true, disabled: true, disabledReason: 'Connect Anthropic before sending tasks.' },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama',
    kind: 'ollama',
    status: 'local',
    baseURL: 'http://localhost:11434/v1',
    models: [
      { providerId: 'ollama', modelId: 'llama3.1', displayName: 'llama3.1', supportsReasoning: false, supportsTools: true },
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
