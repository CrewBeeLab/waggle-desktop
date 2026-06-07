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
  secureTokenStore: 'electron-safe-storage' | 'unavailable';
  sidecar: {
    supported: false;
    status: 'not_implemented_p0';
  };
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
    clear(profileId: string): Promise<void>;
  };
  dialog: {
    openDirectory(): Promise<string | undefined>;
    saveFile(options: { defaultPath?: string; content: string }): Promise<string | undefined>;
  };
  shell: {
    openExternal(url: string): Promise<void>;
    openPath(path: string): Promise<void>;
  };
  notification: {
    show(title: string, body?: string): Promise<void>;
  };
}
