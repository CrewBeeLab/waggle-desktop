import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import type { SaveWaggleModelProviderRequest, WaggleModelConfigProvider, WaggleModelConfigState } from '../shared/desktop-api';

type JsonRecord = Record<string, unknown>;

interface WaggleConfigFile {
  $schema?: string;
  model?: string;
  small_model?: string;
  provider?: Record<string, {
    name?: string;
    kind?: string;
    options?: { baseURL?: string; apiKey?: string };
    models?: Record<string, { name?: string }>;
  }>;
}

interface WaggleAuthFile {
  version?: number;
  providers?: Record<string, { apiKey?: string; updatedAt?: string }>;
}

const record = (value: unknown): JsonRecord | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : undefined);
const stringValue = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

const configRoot = () => process.env.WAGGLE_DESKTOP_CONFIG_HOME
  ?? process.env.XDG_CONFIG_HOME
  ?? path.join(app.getPath('home'), '.config');

const dataRoot = () => process.env.WAGGLE_DESKTOP_DATA_HOME
  ?? process.env.XDG_DATA_HOME
  ?? path.join(app.getPath('home'), '.local', 'share');

const maskSecret = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? `••••${trimmed.slice(-4)}` : undefined;
};

const credentialSourceFromRef = (credentialRef: string | undefined): WaggleModelConfigProvider['credentialSource'] => {
  if (!credentialRef) return 'none';
  if (/^\{env:[A-Za-z_][A-Za-z0-9_]*\}$/.test(credentialRef)) return 'env';
  if (/^\{waggle_auth:[^}]+\}$/.test(credentialRef)) return 'waggle_auth';
  return 'unknown';
};

const credentialTargetFromRef = (credentialRef: string | undefined) => {
  const envMatch = credentialRef?.match(/^\{env:([^}]+)\}$/);
  if (envMatch?.[1]) return envMatch[1];
  const authMatch = credentialRef?.match(/^\{waggle_auth:([^}]+)\}$/);
  if (authMatch?.[1]) return authMatch[1];
  return undefined;
};

export class WaggleModelConfigStore {
  readonly configPath: string;
  readonly authPath: string;

  constructor() {
    this.configPath = path.join(configRoot(), 'waggle', 'config.json');
    this.authPath = path.join(dataRoot(), 'waggle', 'auth.json');
  }

  async load(): Promise<WaggleModelConfigState> {
    const [config, auth] = await Promise.all([this.readConfig(), this.readAuth()]);
    return this.toState(config, auth);
  }

  async saveModelProvider(request: SaveWaggleModelProviderRequest): Promise<WaggleModelConfigState> {
    const providerId = request.providerId.trim();
    const modelId = request.modelId.trim();
    const envKey = request.credential.mode === 'env' ? request.credential.envKey.trim() : undefined;
    if (!providerId) throw new Error('Provider id is required.');
    if (!modelId) throw new Error('Model id is required.');
    if (request.credential.mode === 'env' && !envKey) throw new Error('Environment variable name is required.');
    if (envKey && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(envKey)) {
      throw new Error('Environment variable must start with a letter or underscore and contain only letters, numbers, and underscores.');
    }
    if (request.credential.mode === 'local_api_key' && !request.credential.secret.trim()) throw new Error('API key is required.');

    const config = await this.readConfig();
    const auth = await this.readAuth();
    const existingProvider = config.provider?.[providerId];
    const existingCredentialRef = stringValue(existingProvider?.options?.apiKey);
    if (request.credential.mode === 'preserve') {
      const preservedProviderId = request.credential.providerId.trim();
      if (preservedProviderId !== providerId) throw new Error('Stored credentials can only be preserved for the same provider id.');
      if (!existingProvider || credentialSourceFromRef(existingCredentialRef) !== 'waggle_auth') {
        throw new Error('No stored device credential is available to preserve for this provider.');
      }
      const authProviderId = credentialTargetFromRef(existingCredentialRef);
      if (authProviderId !== providerId || !stringValue(auth.providers?.[providerId]?.apiKey)) {
        throw new Error('The stored device credential is missing. Choose Replace key and enter it again.');
      }
    }
    config.$schema = 'https://waggle.dev/config.json';
    config.provider ??= {};

    const credentialRef = request.credential.mode === 'env'
      ? `{env:${envKey}}`
      : request.credential.mode === 'local_api_key'
        ? `{waggle_auth:${providerId}}`
        : request.credential.mode === 'preserve'
          ? existingCredentialRef
        : undefined;

    config.provider[providerId] = {
      name: request.name.trim() || providerId,
      kind: request.kind,
      options: {
        ...(request.baseURL?.trim() ? { baseURL: request.baseURL.trim() } : {}),
        ...(credentialRef ? { apiKey: credentialRef } : {}),
      },
      models: {
        ...(config.provider[providerId]?.models ?? {}),
        [modelId]: { name: request.modelName?.trim() || modelId },
      },
    };

    if (request.setDefault ?? true) {
      config.model = `${providerId}/${modelId}`;
      config.small_model = `${providerId}/${modelId}`;
    }

    if (request.credential.mode === 'local_api_key') {
      auth.version = 1;
      auth.providers ??= {};
      auth.providers[providerId] = { apiKey: request.credential.secret.trim(), updatedAt: new Date().toISOString() };
      await this.writeAuth(auth);
    } else if (request.credential.mode !== 'preserve' && auth.providers?.[providerId]) {
      delete auth.providers[providerId];
      await this.writeAuth(auth);
    }

    await this.writeConfig(config);
    return this.toState(config, auth);
  }

  async getAuthKey(providerId: string): Promise<string | undefined> {
    const auth = await this.readAuth();
    return auth.providers?.[providerId]?.apiKey;
  }

  private async readConfig(): Promise<WaggleConfigFile> {
    try {
      const parsed = JSON.parse(await readFile(this.configPath, 'utf8')) as unknown;
      const parsedRecord = record(parsed);
      return parsedRecord ? parsedRecord as WaggleConfigFile : {};
    } catch {
      return {};
    }
  }

  private async readAuth(): Promise<WaggleAuthFile> {
    try {
      const parsed = JSON.parse(await readFile(this.authPath, 'utf8')) as unknown;
      const parsedRecord = record(parsed);
      return parsedRecord ? parsedRecord as WaggleAuthFile : {};
    } catch {
      return {};
    }
  }

  private async writeConfig(config: WaggleConfigFile): Promise<void> {
    const serialized = JSON.stringify(config, null, 2);
    if (/"apiKey"\s*:\s*"(?!\{(?:env|waggle_auth):)[^"]+"/.test(serialized)) {
      throw new Error('Refusing to write raw API key into Waggle config.');
    }
    await mkdir(path.dirname(this.configPath), { recursive: true });
    await writeFile(this.configPath, serialized, 'utf8');
  }

  private async writeAuth(auth: WaggleAuthFile): Promise<void> {
    await mkdir(path.dirname(this.authPath), { recursive: true });
    await writeFile(this.authPath, JSON.stringify(auth, null, 2), 'utf8');
  }

  private toState(config: WaggleConfigFile, auth: WaggleAuthFile): WaggleModelConfigState {
    const providers = Object.entries(config.provider ?? {}).map(([id, provider]) => {
      const credentialRef = stringValue(provider.options?.apiKey);
      const credentialSource = credentialSourceFromRef(credentialRef);
      const authProviderId = credentialSource === 'waggle_auth' ? credentialTargetFromRef(credentialRef) ?? id : undefined;
      const keyFingerprint = credentialSource === 'waggle_auth'
        ? maskSecret(auth.providers?.[authProviderId ?? id]?.apiKey)
        : credentialSource === 'env'
          ? credentialTargetFromRef(credentialRef)
          : undefined;

      return {
        id,
        name: provider.name ?? id,
        kind: provider.kind ?? 'openai-compatible',
        baseURL: provider.options?.baseURL,
        credentialRef,
        credentialSource,
        keyFingerprint,
        models: Object.entries(provider.models ?? {}).map(([modelId, model]) => ({ modelId, name: model.name })),
      } satisfies WaggleModelConfigProvider;
    });

    return {
      model: config.model,
      smallModel: config.small_model,
      providers,
      configPath: this.configPath,
      authPath: this.authPath,
    };
  }
}
