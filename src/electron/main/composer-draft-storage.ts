import { createHash } from 'node:crypto';
import type { ComposerDraftScope } from '../shared/desktop-api';

export interface StoredComposerDraft {
  key: string;
  encryptedText: string;
  updatedAt: string;
}

export interface ComposerDraftStoreFile {
  version: 1;
  drafts: StoredComposerDraft[];
}

export const maxStoredComposerDrafts = 100;

const boundedScopePart = (value: unknown, maxLength: number) => {
  if (typeof value !== 'string') throw new Error('composer_draft_scope_invalid');
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new Error('composer_draft_scope_invalid');
  }
  return normalized;
};

export const composerDraftScopeKey = (scope: ComposerDraftScope) => createHash('sha256').update(JSON.stringify([
  boundedScopePart(scope.authority, 2_048).replace(/\/$/, ''),
  boundedScopePart(scope.projectId, 256),
  boundedScopePart(scope.sessionId, 256),
])).digest('hex');

export const emptyComposerDraftStore = (): ComposerDraftStoreFile => ({ version: 1, drafts: [] });

export const parseComposerDraftStore = (value: unknown): ComposerDraftStoreFile => {
  if (!value || typeof value !== 'object') return emptyComposerDraftStore();
  const record = value as Record<string, unknown>;
  const drafts = Array.isArray(record.drafts) ? record.drafts.filter((entry): entry is StoredComposerDraft => (
    Boolean(entry)
    && typeof entry.key === 'string'
    && /^[a-f0-9]{64}$/.test(entry.key)
    && typeof entry.encryptedText === 'string'
    && entry.encryptedText.startsWith('safe:')
    && typeof entry.updatedAt === 'string'
  )).slice(0, maxStoredComposerDrafts) : [];
  return { version: 1, drafts };
};
