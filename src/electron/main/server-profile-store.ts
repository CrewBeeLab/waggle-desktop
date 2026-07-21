import { app, safeStorage } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ServerProfile } from '../shared/desktop-api';

interface ServerProfileStoreFile {
  activeProfileId?: string;
  profiles: ServerProfile[];
  tokens: Record<string, string>;
}

const emptyStore = (): ServerProfileStoreFile => ({ profiles: [], tokens: {} });

export class ServerProfileStore {
  readonly filePath: string;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'server-profiles.json');
  }

  async list(): Promise<ServerProfile[]> {
    const store = await this.read();
    return store.profiles;
  }

  async save(profile: Omit<ServerProfile, 'createdAt' | 'updatedAt'> & Partial<Pick<ServerProfile, 'createdAt' | 'updatedAt'>>): Promise<ServerProfile> {
    const store = await this.read();
    const now = new Date().toISOString();
    const existing = store.profiles.find((item) => item.id === profile.id);
    const nextProfile: ServerProfile = {
      id: profile.id,
      label: profile.label,
      baseUrl: profile.baseUrl,
      createdAt: existing?.createdAt ?? profile.createdAt ?? now,
      updatedAt: now,
    };

    store.profiles = existing
      ? store.profiles.map((item) => (item.id === profile.id ? nextProfile : item))
      : [...store.profiles, nextProfile];

    store.activeProfileId ??= nextProfile.id;
    await this.write(store);
    return nextProfile;
  }

  async remove(profileId: string): Promise<void> {
    const store = await this.read();
    store.profiles = store.profiles.filter((profile) => profile.id !== profileId);
    delete store.tokens[profileId];
    if (store.activeProfileId === profileId) {
      store.activeProfileId = store.profiles[0]?.id;
    }
    await this.write(store);
  }

  async getActive(): Promise<ServerProfile | undefined> {
    const store = await this.read();
    return store.profiles.find((profile) => profile.id === store.activeProfileId) ?? store.profiles[0];
  }

  async setActive(profileId: string): Promise<void> {
    const store = await this.read();
    if (!store.profiles.some((profile) => profile.id === profileId)) return;
    store.activeProfileId = profileId;
    await this.write(store);
  }

  async setToken(profileId: string, token: string): Promise<void> {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Electron safeStorage encryption is unavailable on this system.');
    }

    const store = await this.read();
    store.tokens[profileId] = `safe:${safeStorage.encryptString(token).toString('base64')}`;
    await this.write(store);
  }

  async getToken(profileId: string): Promise<string | undefined> {
    const store = await this.read();
    const encrypted = store.tokens[profileId];
    if (!encrypted) return undefined;
    if (!encrypted.startsWith('safe:')) return undefined;
    if (!safeStorage.isEncryptionAvailable()) return undefined;

    return safeStorage.decryptString(Buffer.from(encrypted.slice('safe:'.length), 'base64'));
  }

  async hasToken(profileId: string): Promise<boolean> {
    const store = await this.read();
    return Boolean(store.tokens[profileId]?.startsWith('safe:'));
  }

  async clearToken(profileId: string): Promise<void> {
    const store = await this.read();
    delete store.tokens[profileId];
    await this.write(store);
  }

  private async read(): Promise<ServerProfileStoreFile> {
    try {
      const content = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(content) as Partial<ServerProfileStoreFile>;
      return {
        activeProfileId: typeof parsed.activeProfileId === 'string' ? parsed.activeProfileId : undefined,
        profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
        tokens: parsed.tokens && typeof parsed.tokens === 'object' ? parsed.tokens : {},
      };
    } catch {
      return emptyStore();
    }
  }

  private async write(store: ServerProfileStoreFile): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(store, null, 2), 'utf8');
  }
}
