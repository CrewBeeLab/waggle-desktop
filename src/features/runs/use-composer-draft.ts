import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { maxComposerDraftLength, type ComposerDraftScope } from '@/electron/shared/desktop-api';

export type ComposerDraftPersistence = 'loading' | 'encrypted_device' | 'session_only' | 'unavailable';

const webDraftPrefix = 'waggle.desktop.sessionDraft.v1.';
const webDraftKey = (scope: ComposerDraftScope) => `${webDraftPrefix}${encodeURIComponent(JSON.stringify([
  scope.authority.trim().replace(/\/$/, ''),
  scope.projectId,
  scope.sessionId,
]))}`;

const loadDraft = async (scope: ComposerDraftScope): Promise<{ text: string; persistence: ComposerDraftPersistence }> => {
  const desktopDrafts = window.waggleDesktop?.composerDrafts;
  if (desktopDrafts) {
    try {
      const result = await desktopDrafts.load(scope);
      return { text: result.text ?? '', persistence: result.status };
    } catch {
      return { text: '', persistence: 'unavailable' };
    }
  }
  try {
    return { text: window.sessionStorage.getItem(webDraftKey(scope)) ?? '', persistence: 'session_only' };
  } catch {
    return { text: '', persistence: 'unavailable' };
  }
};

const persistDraft = async (scope: ComposerDraftScope, text: string): Promise<ComposerDraftPersistence> => {
  const desktopDrafts = window.waggleDesktop?.composerDrafts;
  if (desktopDrafts) {
    try {
      return await desktopDrafts.save(scope, text);
    } catch {
      return 'unavailable';
    }
  }
  try {
    if (text) window.sessionStorage.setItem(webDraftKey(scope), text);
    else window.sessionStorage.removeItem(webDraftKey(scope));
    return 'session_only';
  } catch {
    return 'unavailable';
  }
};

export function useComposerDraft(scope: ComposerDraftScope | undefined) {
  const scopeIdentity = useMemo(() => scope ? JSON.stringify([scope.authority, scope.projectId, scope.sessionId]) : '', [scope]);
  const [text, setTextState] = useState('');
  const [persistence, setPersistence] = useState<ComposerDraftPersistence>('loading');
  const textRef = useRef('');
  const dirtyRef = useRef(false);
  const revisionRef = useRef(0);
  const activeScopeRef = useRef(scopeIdentity);

  useEffect(() => {
    activeScopeRef.current = scopeIdentity;
    textRef.current = '';
    dirtyRef.current = false;
    revisionRef.current += 1;
    setTextState('');
    if (!scope) {
      setPersistence('unavailable');
      return undefined;
    }

    let disposed = false;
    setPersistence('loading');
    void loadDraft(scope).then((loaded) => {
      if (disposed || activeScopeRef.current !== scopeIdentity) return;
      if (!dirtyRef.current) {
        textRef.current = loaded.text.slice(0, maxComposerDraftLength);
        setTextState(textRef.current);
      }
      setPersistence(loaded.persistence);
    });

    return () => {
      disposed = true;
      if (dirtyRef.current) void persistDraft(scope, textRef.current);
    };
  }, [scopeIdentity]);

  useEffect(() => {
    if (!scope || !dirtyRef.current || persistence === 'loading') return undefined;
    const revision = revisionRef.current;
    const timer = window.setTimeout(() => {
      void persistDraft(scope, textRef.current).then((nextPersistence) => {
        if (activeScopeRef.current !== scopeIdentity) return;
        setPersistence(nextPersistence);
        if (revisionRef.current === revision && nextPersistence !== 'unavailable') dirtyRef.current = false;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [persistence, scope, scopeIdentity, text]);

  const setText = useCallback((value: string) => {
    const bounded = value.slice(0, maxComposerDraftLength);
    textRef.current = bounded;
    dirtyRef.current = true;
    revisionRef.current += 1;
    setTextState(bounded);
  }, []);

  const clear = useCallback(() => {
    textRef.current = '';
    dirtyRef.current = false;
    revisionRef.current += 1;
    setTextState('');
    if (!scope) return Promise.resolve();
    const desktopDrafts = window.waggleDesktop?.composerDrafts;
    if (desktopDrafts) {
      return desktopDrafts.clear(scope).then((status) => setPersistence(status), () => setPersistence('unavailable'));
    }
    return persistDraft(scope, '').then(setPersistence);
  }, [scopeIdentity]);

  const scopeIsCurrent = activeScopeRef.current === scopeIdentity;
  return {
    text: scopeIsCurrent ? text : '',
    setText,
    clear,
    persistence: scopeIsCurrent ? persistence : 'loading',
    maxLength: maxComposerDraftLength,
  };
}
