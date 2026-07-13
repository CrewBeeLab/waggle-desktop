const allowedExternalProtocols = new Set(['http:', 'https:', 'mailto:']);

export const normalizeAllowedExternalUrl = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    return allowedExternalProtocols.has(url.protocol) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
};

export const isAllowedExternalUrl = (value: unknown) => Boolean(normalizeAllowedExternalUrl(value));
