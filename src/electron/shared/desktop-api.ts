export interface DesktopAppInfo {
  name: string;
  version: string;
  platform: string;
  mode: 'electron';
}

export interface ServerProfile {
  id: string;
  label: string;
  baseUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface DesktopDiagnostics {
  app: DesktopAppInfo;
  serverProfilesPath: string;
  waggleConfigPath: string;
  waggleAuthPath: string;
  secureTokenStore: 'electron-safe-storage' | 'unavailable';
  sidecar: {
    supported: false;
    status: 'not_implemented_p0';
  };
}

export interface WaggleModelConfigProvider {
  id: string;
  name: string;
  kind: 'openai-compatible' | 'openai' | 'anthropic' | 'google' | 'openrouter' | 'ollama' | string;
  baseURL?: string;
  credentialRef?: string;
  credentialSource: 'env' | 'waggle_auth' | 'none' | 'unknown';
  keyFingerprint?: string;
  models: Array<{ modelId: string; name?: string }>;
}

export interface WaggleModelConfigState {
  model?: string;
  smallModel?: string;
  providers: WaggleModelConfigProvider[];
  configPath: string;
  authPath: string;
}

export interface SaveWaggleModelProviderRequest {
  providerId: string;
  name: string;
  kind: 'openai-compatible' | 'openai' | 'anthropic' | 'google' | 'openrouter' | 'ollama' | string;
  baseURL?: string;
  modelId: string;
  modelName?: string;
  credential:
    | { mode: 'env'; envKey: string }
    | { mode: 'local_api_key'; secret: string }
    | { mode: 'preserve'; providerId: string }
    | { mode: 'none' };
  setDefault?: boolean;
}

export interface DesktopNotificationRequest {
  id: string;
  title: string;
  body: string;
  suppressWhenFocused: boolean;
}

export interface DesktopNotificationResult {
  status: 'shown' | 'suppressed_focused' | 'unsupported';
}

export interface DesktopExitRequest {
  activeTaskCount: number;
}

export interface ComposerDraftScope {
  authority: string;
  projectId: string;
  sessionId: string;
}

export const maxComposerDraftLength = 100_000;

export interface ComposerDraftLoadResult {
  status: 'encrypted_device' | 'unavailable';
  text?: string;
}

export interface WaggleDesktopAPI {
  app: {
    getInfo(): Promise<DesktopAppInfo>;
    getDiagnostics(): Promise<DesktopDiagnostics>;
  };
  serverProfiles: {
    list(): Promise<ServerProfile[]>;
    save(profile: Omit<ServerProfile, 'createdAt' | 'updatedAt'> & Partial<Pick<ServerProfile, 'createdAt' | 'updatedAt'>>): Promise<ServerProfile>;
    remove(profileId: string): Promise<void>;
    getActive(): Promise<ServerProfile | undefined>;
    setActive(profileId: string): Promise<void>;
  };
  secureToken: {
    set(profileId: string, token: string): Promise<void>;
    get(profileId: string): Promise<string | undefined>;
    has(profileId: string): Promise<boolean>;
    clear(profileId: string): Promise<void>;
  };
  composerDrafts: {
    load(scope: ComposerDraftScope): Promise<ComposerDraftLoadResult>;
    save(scope: ComposerDraftScope, text: string): Promise<'encrypted_device' | 'unavailable'>;
    clear(scope: ComposerDraftScope): Promise<'encrypted_device' | 'unavailable'>;
  };
  waggleConfig: {
    load(): Promise<WaggleModelConfigState>;
    saveModelProvider(request: SaveWaggleModelProviderRequest): Promise<WaggleModelConfigState>;
    getAuthKey(providerId: string): Promise<string | undefined>;
  };
  dialog: {
    openDirectory(): Promise<string | undefined>;
    saveFile(options: { defaultPath?: string; content: string }): Promise<string | undefined>;
  };
  artifactDownload: {
    begin(options: { suggestedName: string }): Promise<{ downloadId: string } | undefined>;
    append(downloadId: string, base64: string): Promise<{ bytesWritten: number }>;
    finish(downloadId: string): Promise<{ fileName: string; bytesWritten: number }>;
    cancel(downloadId: string): Promise<void>;
  };
  clipboard: {
    writeText(text: string): Promise<void>;
  };
  shell: {
    openExternal(url: string): Promise<void>;
    openPath(path: string): Promise<void>;
  };
  notification: {
    isSupported(): Promise<boolean>;
    show(request: DesktopNotificationRequest): Promise<DesktopNotificationResult>;
    onActivate(listener: (notificationId: string) => void): () => void;
  };
  lifecycle: {
    setActiveTaskCount(count: number): Promise<number>;
    requestWindowClose(): Promise<void>;
    onExitRequested(listener: (request: DesktopExitRequest) => void): () => void;
    respondToExitRequest(shouldExit: boolean): Promise<'close' | 'stay' | 'ignored'>;
  };
}
