import { isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components as MarkdownComponents } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { writeClipboardText } from '@/shared/lib/clipboard';
import { normalizeAllowedExternalUrl } from '@/shared/security/external-url';

const nodeText = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (isValidElement(node)) return nodeText((node.props as { children?: ReactNode }).children);
  return '';
};

function MarkdownCodeBlock({ children }: { children: ReactNode }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const resetTimerRef = useRef<number | null>(null);
  const content = nodeText(children).replace(/\n$/, '');

  useEffect(() => () => {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
  }, []);

  const copyCode = async () => {
    try {
      await writeClipboardText(content);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = window.setTimeout(() => setCopyState('idle'), 1_600);
  };

  const label = copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy code';
  return (
    <div className="group/code relative my-3 max-w-full">
      <pre className="max-w-full overflow-x-auto rounded-md border border-wg-border-subtle bg-wg-bg-app p-3 pr-10 font-mono text-[12px] leading-relaxed text-wg-text-secondary custom-scrollbar">{children}</pre>
      <button
        type="button"
        data-code-block-copy
        onClick={() => void copyCode()}
        aria-label={label}
        title={label}
        className={cn(
          'absolute right-2 top-2 rounded border border-wg-border-subtle bg-wg-bg-panel/95 p-1.5 text-wg-text-muted opacity-0 shadow-sm transition hover:text-wg-text-primary focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-wg-honey/70 group-hover/code:opacity-100',
          copyState === 'copied' && 'text-wg-success opacity-100',
          copyState === 'failed' && 'text-wg-danger opacity-100',
        )}
      >
        {copyState === 'copied' ? <Check size={13} /> : copyState === 'failed' ? <X size={13} /> : <Copy size={13} />}
      </button>
    </div>
  );
}

function MarkdownTable({ children }: { children: ReactNode }) {
  const regionRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    const region = regionRef.current;
    if (!region) return;
    const updateScrollable = () => setScrollable(region.scrollWidth > region.clientWidth + 1);
    updateScrollable();

    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updateScrollable);
    observer?.observe(region);
    if (region.firstElementChild instanceof HTMLElement) observer?.observe(region.firstElementChild);
    window.addEventListener('resize', updateScrollable);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollable);
    };
  }, []);

  return (
    <div
      ref={regionRef}
      data-markdown-table-scroll
      data-scrollable={scrollable || undefined}
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? 'Scrollable table' : undefined}
      tabIndex={scrollable ? 0 : undefined}
      className="my-3 max-w-full overflow-x-auto overscroll-x-contain rounded-md border border-wg-border-subtle outline-none custom-scrollbar focus-visible:ring-2 focus-visible:ring-wg-honey/70"
    >
      <table className="w-full min-w-max border-collapse text-left text-[12px]">{children}</table>
    </div>
  );
}

const markdownComponents: MarkdownComponents = {
  h1: ({ children }) => <h1 className="mb-3 mt-5 text-xl font-semibold text-wg-text-primary first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mb-2 mt-5 text-lg font-semibold text-wg-text-primary first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mb-2 mt-4 text-[15px] font-semibold text-wg-text-primary first:mt-0">{children}</h3>,
  h4: ({ children }) => <h4 className="mb-1.5 mt-3 text-sm font-semibold text-wg-text-primary first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  a: ({ children, href }) => {
    const externalUrl = normalizeAllowedExternalUrl(href);
    return externalUrl
      ? <a href={externalUrl} target="_blank" rel="noreferrer noopener" title="Open link in default browser" className="text-wg-honey underline decoration-wg-honey/40 underline-offset-2 hover:decoration-wg-honey">{children}</a>
      : <span title="Unsupported external link" className="text-wg-text-secondary underline decoration-dotted decoration-wg-border-strong underline-offset-2">{children}</span>;
  },
  strong: ({ children }) => <strong className="font-semibold text-wg-text-primary">{children}</strong>,
  em: ({ children }) => <em className="italic text-wg-text-secondary">{children}</em>,
  del: ({ children }) => <del className="text-wg-text-muted">{children}</del>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5 marker:text-wg-text-faint">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 marker:text-wg-text-muted">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5 leading-relaxed">{children}</li>,
  blockquote: ({ children }) => <blockquote className="my-3 border-l-2 border-wg-honey/50 bg-wg-bg-surface/40 px-3 py-1 text-wg-text-muted">{children}</blockquote>,
  hr: () => <hr className="my-4 border-0 border-t border-wg-border-subtle" />,
  pre: ({ children }) => <MarkdownCodeBlock>{children}</MarkdownCodeBlock>,
  code: ({ children, className }) => <code className={cn('font-mono', className)}>{children}</code>,
  table: ({ children }) => <MarkdownTable>{children}</MarkdownTable>,
  thead: ({ children }) => <thead className="bg-wg-bg-elevated text-wg-text-primary">{children}</thead>,
  tbody: ({ children }) => <tbody className="divide-y divide-wg-border-subtle">{children}</tbody>,
  tr: ({ children }) => <tr className="transition-colors hover:bg-wg-bg-surface/60">{children}</tr>,
  th: ({ children }) => <th className="whitespace-nowrap border-r border-wg-border-subtle px-3 py-2 font-semibold last:border-r-0">{children}</th>,
  td: ({ children }) => <td className="max-w-[32rem] border-r border-wg-border-subtle px-3 py-2 align-top leading-relaxed last:border-r-0">{children}</td>,
};

export function StableMarkdown({ text }: { text: string }) {
  return (
    <div className="wg-markdown min-w-0 max-w-full overflow-hidden break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

export default StableMarkdown;
