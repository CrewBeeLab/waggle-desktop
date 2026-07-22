export interface ClipboardWriteBoundary {
  desktop?: { writeText(text: string): Promise<void> };
  browser?: { writeText(text: string): Promise<void> };
}

export const writeClipboardText = async (text: string, boundary?: ClipboardWriteBoundary) => {
  const desktop = boundary?.desktop ?? (typeof window !== 'undefined' ? window.waggleDesktop?.clipboard : undefined);
  if (desktop) {
    await desktop.writeText(text);
    return;
  }

  const browser = boundary?.browser ?? (typeof navigator !== 'undefined' ? navigator.clipboard : undefined);
  if (!browser?.writeText) throw new Error('clipboard_write_unavailable');
  await browser.writeText(text);
};
