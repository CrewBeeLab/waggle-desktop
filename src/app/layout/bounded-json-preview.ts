export interface BoundedJsonPreviewOptions {
  maxDepth?: number;
  maxNodes?: number;
  maxArrayItems?: number;
  maxObjectKeys?: number;
  maxStringChars?: number;
  maxOutputChars?: number;
}

export interface BoundedJsonPreview {
  text: string;
  truncated: boolean;
  visitedNodes: number;
}

const truncationMarker = '[preview truncated]';

export function createBoundedJsonPreview(value: unknown, options: BoundedJsonPreviewOptions = {}): BoundedJsonPreview {
  const maxDepth = options.maxDepth ?? 8;
  const maxNodes = options.maxNodes ?? 1_500;
  const maxArrayItems = options.maxArrayItems ?? 100;
  const maxObjectKeys = options.maxObjectKeys ?? 60;
  const maxStringChars = options.maxStringChars ?? 4_000;
  const maxOutputChars = options.maxOutputChars ?? 120_000;
  const seen = new WeakSet<object>();
  let visitedNodes = 0;
  let truncated = false;

  const visit = (candidate: unknown, depth: number): unknown => {
    if (candidate === null || typeof candidate === 'boolean' || typeof candidate === 'number') return candidate;
    if (typeof candidate === 'string') {
      if (candidate.length <= maxStringChars) return candidate;
      truncated = true;
      return `${candidate.slice(0, maxStringChars)}… [${candidate.length - maxStringChars} chars omitted]`;
    }
    if (typeof candidate === 'bigint') return candidate.toString();
    if (typeof candidate === 'undefined') return '[undefined]';
    if (typeof candidate === 'function') return `[function ${candidate.name || 'anonymous'}]`;
    if (typeof candidate === 'symbol') return String(candidate);
    if (depth >= maxDepth) {
      truncated = true;
      return '[maximum preview depth reached]';
    }
    if (visitedNodes >= maxNodes) {
      truncated = true;
      return truncationMarker;
    }
    visitedNodes += 1;
    const objectCandidate = candidate as object;
    if (seen.has(objectCandidate)) return '[circular reference]';
    seen.add(objectCandidate);

    if (Array.isArray(candidate)) {
      const visible = candidate.slice(0, maxArrayItems).map((item) => visit(item, depth + 1));
      if (candidate.length > maxArrayItems) {
        truncated = true;
        visible.push(`[${candidate.length - maxArrayItems} items omitted]`);
      }
      return visible;
    }

    const source = candidate as Record<string, unknown>;
    const keys = Object.keys(source);
    const output: Record<string, unknown> = {};
    for (const key of keys.slice(0, maxObjectKeys)) output[key] = visit(source[key], depth + 1);
    if (keys.length > maxObjectKeys) {
      truncated = true;
      output['[omitted keys]'] = keys.length - maxObjectKeys;
    }
    return output;
  };

  const snapshot = visit(value, 0);
  let text = JSON.stringify(snapshot, null, 2);
  if (text.length > maxOutputChars) {
    truncated = true;
    text = `${text.slice(0, maxOutputChars)}\n${truncationMarker}`;
  }
  return { text, truncated, visitedNodes };
}
