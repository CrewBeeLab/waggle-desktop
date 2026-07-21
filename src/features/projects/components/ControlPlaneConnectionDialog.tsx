import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useUIStore } from '@/app/state/ui-store';
import { useModalFocus } from '@/shared/hooks/use-modal-focus';
import { useWaggleRuntimeStore } from '@/shared/waggle/runtime-store';

export function ControlPlaneConnectionDialog() {
  const open = useUIStore((state) => state.connectControlPlaneOpen);
  const setOpen = useUIStore((state) => state.setConnectControlPlaneOpen);
  const setDiagnosticsOpen = useUIStore((state) => state.setDiagnosticsOpen);
  const server = useWaggleRuntimeStore((state) => state.server);
  const setControlPlaneUrl = useWaggleRuntimeStore((state) => state.setControlPlaneUrl);
  const [serverUrl, setServerUrl] = useState(server.url || 'http://127.0.0.1:8787');
  const [authToken, setAuthToken] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const serverUrlRef = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const { containerRef: dialogRef, onKeyDown: onDialogKeyDown } = useModalFocus<HTMLDivElement>({ open, onClose: close, initialFocusRef: serverUrlRef });

  useEffect(() => {
    if (open) {
      setServerUrl(server.url || 'http://127.0.0.1:8787');
      setMessage(server.lastError ?? null);
    }
  }, [open, server.lastError, server.url]);

  useEffect(() => {
    if (!open) setAuthToken('');
  }, [open]);

  if (!open) return null;

  const connect = async () => {
    const nextUrl = serverUrl.trim();
    if (!nextUrl) {
      setMessage('Server URL is required. The default local Control Plane URL is http://127.0.0.1:8787.');
      return;
    }

    setConnecting(true);
    setMessage(null);
    try {
      const replacementToken = authToken.trim();
      await setControlPlaneUrl(nextUrl, replacementToken ? { authToken: replacementToken } : undefined);
      setAuthToken('');
      setOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not connect to Waggle Control Plane.');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="control-plane-dialog-title" tabIndex={-1} onKeyDown={onDialogKeyDown} className="w-full max-w-lg rounded-xl border border-wg-border-subtle bg-wg-bg-panel p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="control-plane-dialog-title" className="text-lg font-medium text-wg-text-primary">Connect to Waggle Control Plane</h2>
            <p className="mt-1 text-sm text-wg-text-muted">Connect before sending tasks. Local default: <span className="font-mono text-wg-text-secondary">http://127.0.0.1:8787</span>.</p>
          </div>
          <button type="button" onClick={close} aria-label="Close connection dialog" title="Close" className="text-wg-text-muted hover:text-wg-text-primary">×</button>
        </div>

        <div className="grid gap-3">
          <label className="text-xs text-wg-text-muted">Server URL
            <input ref={serverUrlRef} value={serverUrl} onChange={(event) => setServerUrl(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void connect(); }} className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary focus:border-wg-honey focus:outline-none" />
          </label>
          <label className="text-xs text-wg-text-muted">New auth token, optional
            <input type="password" value={authToken} onChange={(event) => setAuthToken(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void connect(); }} placeholder="Leave blank to keep the saved token" autoComplete="off" className="mt-1 w-full rounded-md border border-wg-border-default bg-wg-bg-surface px-3 py-2 font-mono text-xs text-wg-text-primary focus:border-wg-honey focus:outline-none" />
          </label>
        </div>

        {message && <div role="alert" className="mt-3 rounded border border-wg-danger/30 bg-wg-danger/10 px-3 py-2 text-xs leading-relaxed text-wg-danger">{message}</div>}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => { setOpen(false); setDiagnosticsOpen(true); }} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">Diagnostics</button>
          <button type="button" onClick={() => setServerUrl('http://127.0.0.1:8787')} className="rounded border border-wg-border-subtle px-3 py-1.5 text-xs text-wg-text-secondary hover:bg-wg-bg-surface">Use local default</button>
          <button type="button" onClick={() => void connect()} disabled={connecting} className="flex items-center gap-1 rounded border border-wg-honey/40 bg-wg-honey/10 px-3 py-1.5 text-xs font-medium text-wg-honey hover:bg-wg-honey/15 disabled:cursor-wait disabled:opacity-60">
            <RotateCcw size={13} /> {connecting ? 'Connecting…' : 'Save and Connect'}
          </button>
        </div>
      </div>
    </div>
  );
}
