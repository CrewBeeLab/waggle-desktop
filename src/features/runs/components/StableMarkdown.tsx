import ReactMarkdown, { type Components as MarkdownComponents } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/shared/lib/cn';

const markdownComponents: MarkdownComponents = {
  h1: ({ children }) => <h1 className="mb-3 mt-5 text-xl font-semibold text-wg-text-primary first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mb-2 mt-5 text-lg font-semibold text-wg-text-primary first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mb-2 mt-4 text-[15px] font-semibold text-wg-text-primary first:mt-0">{children}</h3>,
  h4: ({ children }) => <h4 className="mb-1.5 mt-3 text-sm font-semibold text-wg-text-primary first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  a: ({ children, href }) => <a href={href} className="text-wg-honey underline decoration-wg-honey/40 underline-offset-2 hover:decoration-wg-honey">{children}</a>,
  strong: ({ children }) => <strong className="font-semibold text-wg-text-primary">{children}</strong>,
  em: ({ children }) => <em className="italic text-wg-text-secondary">{children}</em>,
  del: ({ children }) => <del className="text-wg-text-muted">{children}</del>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5 marker:text-wg-text-faint">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 marker:text-wg-text-muted">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5 leading-relaxed">{children}</li>,
  blockquote: ({ children }) => <blockquote className="my-3 border-l-2 border-wg-honey/50 bg-wg-bg-surface/40 px-3 py-1 text-wg-text-muted">{children}</blockquote>,
  hr: () => <hr className="my-4 border-0 border-t border-wg-border-subtle" />,
  pre: ({ children }) => <pre className="my-3 max-w-full overflow-x-auto rounded-md border border-wg-border-subtle bg-wg-bg-app p-3 font-mono text-[12px] leading-relaxed text-wg-text-secondary custom-scrollbar">{children}</pre>,
  code: ({ children, className }) => <code className={cn('font-mono', className)}>{children}</code>,
  table: ({ children }) => (
    <div className="my-3 max-w-full overflow-x-auto rounded-md border border-wg-border-subtle custom-scrollbar">
      <table className="w-full min-w-max border-collapse text-left text-[12px]">{children}</table>
    </div>
  ),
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
