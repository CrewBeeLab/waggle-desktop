import { app, safeStorage } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { maxComposerDraftLength, type ComposerDraftScope } from '../shared/desktop-api';
import {
  composerDraftScopeKey,
  emptyComposerDraftStore,
  maxStoredComposerDrafts,
  parseComposerDraftStore,
  type ComposerDraftStoreFile,
} from './composer-draft-storage';

export class ComposerDraftStore {
  readonly filePath: string;
  private mutationQueue: Promise<void> = Promise.resolve();

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'composer-drafts.json');
  }

  isAvailable() {
    return safeStorage.isEncryptionAvailable();
  }

  load(scope: ComposerDraftScope): Promise<string | undefined> {
    return this.enqueue(async () => {
      if (!this.isAvailable()) return undefined;
      const key = composerDraftScopeKey(scope);
      const entry = (await this.read()).drafts.find((draft) => draft.key === key);
      if (!entry?.encryptedText.startsWith('safe:')) return undefined;
      try {
        return safeStorage.decryptString(Buffer.from(entry.encryptedText.slice(5), 'base64'));
      } catch {
        return undefined;
      }
    });
  }

  save(scope: ComposerDraftScope, text: string): Promise<void> {
    return this.enqueue(async () => {
      if (typeof text !== 'string' || text.length > maxComposerDraftLength) throw new Error('composer_draft_too_large');
      const key = composerDraftScopeKey(scope);
      const store = await this.read();
      const remaining = store.drafts.filter((draft) => draft.key !== key);
      if (!text) {
        store.drafts = remaining;
        await this.write(store);
        return;
      }
      if (!this.isAvailable()) throw new Error('secure_draft_storage_unavailable');
      store.drafts = [{ key, encryptedText: `safe:${safeStorage.encryptString(text).toString('base64')}`, updatedAt: new Date().toISOString() }, ...remaining].slice(0, maxStoredComposerDrafts);
      await this.write(store);
    });
  }

  clear(scope: ComposerDraftScope): Promise<void> {
    return this.save(scope, '');
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutationQueue.then(operation, operation);
    this.mutationQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  private async read(): Promise<ComposerDraftStoreFile> {
    try {
      return parseComposerDraftStore(JSON.parse(await readFile(this.filePath, 'utf8')));
    } catch {
      return emptyComposerDraftStore();
    }
  }

  private async write(store: ComposerDraftStoreFile) {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(store, null, 2), 'utf8');
  }
}
