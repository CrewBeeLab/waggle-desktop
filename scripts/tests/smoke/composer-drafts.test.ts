import assert from 'node:assert/strict';
import {
  composerDraftScopeKey,
  maxStoredComposerDrafts,
  parseComposerDraftStore,
} from '../../../src/electron/main/composer-draft-storage.ts';

export function verifyComposerDraftStorage() {
  const scope = { authority: 'https://control.example.test/', projectId: 'project-sensitive', sessionId: 'session-sensitive' };
  const key = composerDraftScopeKey(scope);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(key, /control|project|session/);
  assert.equal(key, composerDraftScopeKey({ ...scope, authority: 'https://control.example.test' }));
  assert.notEqual(key, composerDraftScopeKey({ ...scope, sessionId: 'another-session' }));
  assert.throws(() => composerDraftScopeKey({ ...scope, sessionId: '\u0000bad' }), /composer_draft_scope_invalid/);

  const drafts = Array.from({ length: maxStoredComposerDrafts + 20 }, (_, index) => ({
    key: index.toString(16).padStart(64, '0'),
    encryptedText: `safe:ciphertext-${index}`,
    updatedAt: new Date(index).toISOString(),
  }));
  const parsed = parseComposerDraftStore({ version: 999, drafts: [...drafts, { key: 'raw-id', encryptedText: 'plaintext', updatedAt: 'now' }] });
  assert.equal(parsed.version, 1);
  assert.equal(parsed.drafts.length, maxStoredComposerDrafts);
  assert.ok(parsed.drafts.every((entry) => entry.encryptedText.startsWith('safe:')));
  assert.deepEqual(parseComposerDraftStore(undefined), { version: 1, drafts: [] });
}
