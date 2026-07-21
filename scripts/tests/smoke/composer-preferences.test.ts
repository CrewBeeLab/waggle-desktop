import assert from 'node:assert/strict';
import {
  activateComposerPreference,
  composerPreferenceScopeKey,
  defaultComposerPreference,
  maxStoredSessionComposerPreferences,
  parseStoredComposerPreferences,
  updateComposerPreference,
  type ComposerPreferenceScope,
} from '../../../src/app/state/composer-preferences.ts';

const scope = (authority: string, sessionId: string): ComposerPreferenceScope => ({
  authority,
  projectId: 'project_preferences',
  sessionId,
});

export const verifyComposerPreferences = () => {
  const defaults = defaultComposerPreference();
  let stored = parseStoredComposerPreferences(undefined, defaults);

  const sessionA = activateComposerPreference(stored, scope('https://control.example.test/', 'session_a'));
  stored = sessionA.stored;
  assert.deepEqual(sessionA.preference, defaults, 'a Session must inherit the current defaults exactly once');

  stored = updateComposerPreference(stored, scope('https://control.example.test', 'session_a'), {
    selectedAgent: { agentPackageId: 'package_review' },
    selectedModel: { providerId: 'connection:review', modelId: 'review-model', source: 'session' },
    reasoningEffort: 'high',
  });
  const sessionB = activateComposerPreference(stored, scope('https://control.example.test', 'session_b'));
  stored = sessionB.stored;
  assert.deepEqual(sessionB.preference, defaults, 'a second Session must not inherit the first Session choices');

  stored = updateComposerPreference(stored, undefined, {
    selectedModel: { providerId: 'connection:fast', modelId: 'fast-model', source: 'global' },
    reasoningEffort: 'low',
  });
  const restoredA = activateComposerPreference(stored, scope('https://control.example.test', 'session_a'));
  assert.deepEqual(restoredA.preference, {
    selectedAgent: { agentPackageId: 'package_review' },
    selectedModel: { providerId: 'connection:review', modelId: 'review-model', source: 'session' },
    reasoningEffort: 'high',
  }, 'returning to a Session must restore its independent Agent, Model, and reasoning choices');

  const otherAuthority = activateComposerPreference(restoredA.stored, scope('https://other.example.test', 'session_a'));
  assert.equal(otherAuthority.preference.selectedModel.providerId, 'connection:fast', 'the same entity IDs on another Control Plane must not reuse a Session preference');
  assert.notEqual(
    composerPreferenceScopeKey(scope('https://control.example.test', 'session_a')),
    composerPreferenceScopeKey(scope('https://other.example.test', 'session_a')),
  );

  stored = otherAuthority.stored;
  for (let index = 0; index < maxStoredSessionComposerPreferences + 8; index += 1) {
    stored = activateComposerPreference(stored, scope('https://control.example.test', `bounded_${index}`)).stored;
  }
  assert.equal(stored.sessions.length, maxStoredSessionComposerPreferences, 'Session preferences must stay bounded');

  const parsed = parseStoredComposerPreferences({
    version: 99,
    defaults: { selectedAgent: { agentPackageId: 42 }, selectedModel: { providerId: '', modelId: '' }, reasoningEffort: 'impossible' },
    sessions: [{ key: '', preference: {} }, { key: 'safe', preference: { selectedAgent: {}, selectedModel: defaults.selectedModel, reasoningEffort: 'medium' } }],
  }, defaults);
  assert.deepEqual(parsed.defaults, defaults, 'invalid stored values must fail back to safe defaults');
  assert.equal(parsed.sessions.length, 1);
};
