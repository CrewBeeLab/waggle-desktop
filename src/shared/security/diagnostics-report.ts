export type SafeDiagnosticsValue =
  | null
  | boolean
  | number
  | string
  | SafeDiagnosticsValue[]
  | { [key: string]: SafeDiagnosticsValue };

const REDACTED = '[redacted]';
const MAX_DEPTH = 8;
const MAX_ARRAY_ITEMS = 100;
const MAX_OBJECT_ENTRIES = 100;
const MAX_STRING_LENGTH = 4_000;

const secretKeyNames = new Set([
  'apikey',
  'authtoken',
  'accesstoken',
  'refreshtoken',
  'token',
  'password',
  'secret',
  'clientsecret',
  'authorization',
  'cookie',
  'setcookie',
  'rawcredential',
  'credentialvalue',
]);

const normalizedKey = (key: string) => key.replace(/[^a-z0-9]/gi, '').toLowerCase();
const isSecretKey = (key: string) => secretKeyNames.has(normalizedKey(key));

export const redactDiagnosticsText = (value: string) => {
  const truncated = value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}...[truncated]` : value;
  return truncated
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, `$1${REDACTED}`)
    .replace(/((?:api[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|password|client[_-]?secret|authorization)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, `$1${REDACTED}`)
    .replace(/([?&](?:api[_-]?key|token|password|secret|authorization)=)[^&#\s]*/gi, `$1${REDACTED}`);
};

export const sanitizeDiagnosticsUrl = (value: string) => {
  try {
    const url = new URL(value);
    if (url.username) url.username = REDACTED;
    if (url.password) url.password = REDACTED;
    for (const key of [...url.searchParams.keys()]) {
      if (isSecretKey(key)) url.searchParams.set(key, REDACTED);
    }
    url.hash = '';
    return redactDiagnosticsText(url.toString());
  } catch {
    return redactDiagnosticsText(value);
  }
};

export const redactDiagnosticsValue = (value: unknown): SafeDiagnosticsValue => {
  const seen = new WeakSet<object>();

  const visit = (current: unknown, depth: number): SafeDiagnosticsValue => {
    if (current === null) return null;
    if (typeof current === 'boolean' || typeof current === 'number') return current;
    if (typeof current === 'string') return redactDiagnosticsText(current);
    if (typeof current === 'undefined') return null;
    if (typeof current !== 'object') return redactDiagnosticsText(String(current));
    if (depth >= MAX_DEPTH) return '[max depth]';
    if (seen.has(current)) return '[circular]';

    seen.add(current);
    if (Array.isArray(current)) {
      const values = current.slice(0, MAX_ARRAY_ITEMS).map((item) => visit(item, depth + 1));
      if (current.length > MAX_ARRAY_ITEMS) values.push(`[${current.length - MAX_ARRAY_ITEMS} more items]`);
      return values;
    }

    const entries = Object.entries(current).slice(0, MAX_OBJECT_ENTRIES);
    const result: Record<string, SafeDiagnosticsValue> = {};
    for (const [key, item] of entries) {
      result[key] = isSecretKey(key) ? REDACTED : visit(item, depth + 1);
    }
    if (Object.keys(current).length > MAX_OBJECT_ENTRIES) {
      result.__truncated__ = `${Object.keys(current).length - MAX_OBJECT_ENTRIES} more fields`;
    }
    return result;
  };

  return visit(value, 0);
};

export interface DiagnosticsReportInput {
  generatedAt?: string;
  serverUrl: string;
  server: unknown;
  selection?: unknown;
  activeRunTransport?: unknown;
  runTransports?: unknown;
  eventPreference?: unknown;
  capabilities?: unknown;
  bootstrap?: unknown;
  compatibility?: unknown;
  doctor?: unknown;
}

export const buildSafeDiagnosticsReport = (input: DiagnosticsReportInput): SafeDiagnosticsValue => redactDiagnosticsValue({
  schemaVersion: 'waggle.desktop.diagnostics.v1',
  generatedAt: input.generatedAt ?? new Date().toISOString(),
  selection: input.selection,
  connection: {
    ...(typeof input.server === 'object' && input.server !== null ? input.server : {}),
    url: sanitizeDiagnosticsUrl(input.serverUrl),
  },
  activeRunTransport: input.activeRunTransport,
  runTransports: input.runTransports,
  eventPreference: input.eventPreference,
  capabilities: input.capabilities,
  bootstrap: input.bootstrap,
  compatibility: input.compatibility,
  doctor: input.doctor,
});
