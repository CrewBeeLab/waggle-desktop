import assert from 'node:assert/strict';
import { writeClipboardText } from '../../../src/shared/lib/clipboard.ts';

export const verifyClipboardBoundary = async () => {
  const desktopWrites: string[] = [];
  let browserWrites = 0;
  await writeClipboardText('src/exact-path.ts', {
    desktop: { writeText: async (text) => { desktopWrites.push(text); } },
    browser: { writeText: async () => { browserWrites += 1; } },
  });
  assert.deepEqual(desktopWrites, ['src/exact-path.ts']);
  assert.equal(browserWrites, 0);

  await assert.rejects(() => writeClipboardText('do-not-fallback', {
    desktop: { writeText: async () => { throw new Error('desktop_clipboard_failed'); } },
    browser: { writeText: async () => { browserWrites += 1; } },
  }), /desktop_clipboard_failed/);
  assert.equal(browserWrites, 0);

  const webWrites: string[] = [];
  await writeClipboardText('web-copy', { browser: { writeText: async (text) => { webWrites.push(text); } } });
  assert.deepEqual(webWrites, ['web-copy']);
};
