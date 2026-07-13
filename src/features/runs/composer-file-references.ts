const fileReferencePattern = /@"([^"]+)"|(?:^|\s)@([A-Za-z0-9_./\\-]+)/g;

const normalizeReferencePath = (path: string) => path.replace(/\\/g, '/').trim();

export interface ComposerMentionQuery {
  start: number;
  end: number;
  query: string;
}

export interface ComposerReferenceInsertion {
  value: string;
  cursor: number;
}

export const formatComposerFileReference = (path: string) => {
  const normalized = normalizeReferencePath(path).replace(/"/g, '');
  return /\s/.test(normalized) ? `@"${normalized}"` : `@${normalized}`;
};

export const extractComposerFileReferences = (text: string) => {
  const references = Array.from(text.matchAll(fileReferencePattern), (match) => match[1] ?? match[2]);
  return Array.from(new Set(references.map(normalizeReferencePath).filter(Boolean)));
};

export const composerMentionQuery = (value: string, cursor: number): ComposerMentionQuery | null => {
  const boundedCursor = Math.max(0, Math.min(cursor, value.length));
  const beforeCursor = value.slice(0, boundedCursor);
  const match = beforeCursor.match(/(?:^|\s)@([^\s@"]*)$/);
  if (!match || match.index === undefined) return null;
  const atOffset = match[0].lastIndexOf('@');
  return {
    start: match.index + atOffset,
    end: boundedCursor,
    query: match[1].toLowerCase(),
  };
};

export const insertComposerFileReference = (
  value: string,
  mention: ComposerMentionQuery,
  path: string,
): ComposerReferenceInsertion => {
  const suffix = value.slice(mention.end);
  const reference = `${formatComposerFileReference(path)}${suffix && /^\s/.test(suffix) ? '' : ' '}`;
  const nextValue = `${value.slice(0, mention.start)}${reference}${suffix}`;
  return { value: nextValue, cursor: mention.start + reference.length };
};
