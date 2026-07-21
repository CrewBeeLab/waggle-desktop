import type {
  ModelCatalog,
  ModelConnection,
  ModelConnectionScope,
  ModelDefinition,
  ModelProviderKind as RuntimeModelProviderKind,
} from '@crewbeelab/waggle-sdk/contracts';

export type ModelProviderKind = 'control-plane' | 'openai' | 'anthropic' | 'google' | 'openrouter' | 'github-copilot' | 'ollama' | 'openai-compatible';
export type ModelProviderStatus = 'connected' | 'missing_key' | 'invalid_key' | 'local' | 'disabled' | 'error';
export type ModelProviderSource = 'control-plane-default' | 'server-catalog' | 'server-connection' | 'device';
export type ModelDiscoveryStatus = 'idle' | 'loading' | 'ready' | 'unsupported' | 'stale' | 'error';

export interface ModelViewModel {
  providerId: string;
  modelId: string;
  displayName: string;
  supportsReasoning?: boolean;
  supportsTools?: boolean;
  supportsVision?: boolean;
  contextWindow?: number;
  maxOutputTokens?: number;
  disabled?: boolean;
  disabledReason?: string;
}

export interface ModelProviderViewModel {
  id: string;
  providerId?: string;
  connectionId?: string;
  name: string;
  kind: ModelProviderKind;
  runtimeKind?: RuntimeModelProviderKind;
  source?: ModelProviderSource;
  catalogVersion?: string;
  scope?: ModelConnectionScope;
  status: ModelProviderStatus;
  stale?: boolean;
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
    name: 'Control Plane',
    kind: 'control-plane',
    source: 'control-plane-default',
    status: 'connected',
    models: [
      { providerId: 'control-plane-default', modelId: 'server-default', displayName: 'Server default', supportsReasoning: true, supportsTools: true },
    ],
  },
];

const runtimeKindToDisplayKind = (kind: RuntimeModelProviderKind): ModelProviderKind => {
  if (kind === 'anthropic-messages') return 'anthropic';
  if (kind === 'google-generative-ai' || kind === 'google-vertex') return 'google';
  if (kind === 'ollama') return 'ollama';
  if (kind === 'openai-responses') return 'openai';
  return 'openai-compatible';
};

export const runtimeKindFromDeviceKind = (kind: string): RuntimeModelProviderKind => {
  if (kind === 'openai') return 'openai-responses';
  if (kind === 'anthropic') return 'anthropic-messages';
  if (kind === 'google') return 'google-generative-ai';
  if (kind === 'ollama') return 'ollama';
  if (kind === 'openai-compatible' || kind === 'openrouter' || kind === 'github-copilot') return 'openai-compatible';
  if (kind === 'openai-responses' || kind === 'openai-chat-completions' || kind === 'anthropic-messages'
    || kind === 'google-generative-ai' || kind === 'google-vertex' || kind === 'bedrock-converse' || kind === 'custom') return kind;
  return 'openai-compatible';
};

const mapModelDefinition = (
  providerId: string,
  modelId: string,
  definition: ModelDefinition,
  disabled = false,
  disabledReason?: string,
): ModelViewModel => ({
  providerId,
  modelId,
  displayName: definition.name ?? modelId,
  supportsReasoning: definition.supportsReasoning,
  supportsTools: definition.supportsToolCalling,
  supportsVision: definition.supportsVision,
  contextWindow: definition.contextWindow,
  maxOutputTokens: definition.maxOutputTokens,
  ...(disabled ? { disabled: true, disabledReason } : {}),
});

export const mapServerModelConnection = (connection: ModelConnection): ModelProviderViewModel => {
  const disabled = connection.status !== 'active';
  const disabledReason = disabled ? 'This server connection is disabled.' : undefined;
  return {
    id: `connection:${connection.id}`,
    providerId: connection.providerId,
    connectionId: connection.id,
    name: connection.displayName,
    kind: runtimeKindToDisplayKind(connection.providerKind),
    runtimeKind: connection.providerKind,
    source: 'server-connection',
    catalogVersion: connection.catalogVersion,
    scope: connection.scope,
    status: disabled ? 'disabled' : 'connected',
    baseURL: connection.baseURL,
    credentialSource: 'control-plane',
    models: Object.entries(connection.models).map(([modelId, definition]) => (
      mapModelDefinition(connection.providerId, modelId, definition, disabled, disabledReason)
    )),
  };
};

export const mapServerModelCatalog = (catalog: ModelCatalog): ModelProviderViewModel[] => catalog.providers.map((provider) => ({
  id: `catalog:${provider.id}`,
  providerId: provider.id,
  name: provider.displayName,
  kind: runtimeKindToDisplayKind(provider.kind),
  runtimeKind: provider.kind,
  source: 'server-catalog',
  catalogVersion: catalog.version,
  status: 'disabled',
  baseURL: provider.defaultBaseURL,
  credentialSource: 'control-plane',
  models: Object.entries(provider.models).map(([modelId, definition]) => mapModelDefinition(
    provider.id,
    modelId,
    definition,
    true,
    'Available in the server catalog. Connect this provider before using it.',
  )),
}));

export const mergeModelProviderSources = (
  deviceProviders: readonly ModelProviderViewModel[],
  catalog?: ModelCatalog,
  connections: readonly ModelConnection[] = [],
): ModelProviderViewModel[] => [
  ...defaultModelProviders,
  ...deviceProviders,
  ...connections.map(mapServerModelConnection),
  ...(catalog ? mapServerModelCatalog(catalog) : []),
];

export const isModelProviderInScope = (provider: ModelProviderViewModel, projectId?: string, userId?: string) => {
  if (provider.scope?.type === 'project') return Boolean(projectId && provider.scope.projectId === projectId);
  if (provider.scope?.type === 'user') return Boolean(userId && provider.scope.userId === userId);
  return true;
};

export const maskCredentialFingerprint = (value: string) => {
  const trimmed = value.trim();
  return trimmed ? `••••${trimmed.slice(-4)}` : undefined;
};

export const formatSelectedModelLabel = (modelProviders: ModelProviderViewModel[], selectedModel: ComposerModelSelection) => {
  const provider = modelProviders.find((item) => item.id === selectedModel.providerId);
  const model = provider?.models.find((item) => item.modelId === selectedModel.modelId);
  if (!provider || !model) return 'No model configured';
  return `${provider.name} / ${model.displayName}`;
};
