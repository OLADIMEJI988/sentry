import { memo, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { tidyAiText } from "../analysis/aiText";

/**
 * Renders the assistant's answer, after tidyAiText has turned stray LaTeX, loose units and mixed heading styles into plain engineering text. Raw HTML is never rendered (react-markdown's default), links open in a new tab
 * and only http(s) addresses are linked, and wide tables scroll inside their own box instead of widening the page.
 */
const components: Components = {
  a: ({ href, children }) =>
    href && /^https?:\/\//i.test(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  table: ({ children }) => (
    <div className="ai-table">
      <table>{children}</table>
    </div>
  ),
};

function AiMarkdown({ text }: { text: string }) {
  const tidy = useMemo(() => tidyAiText(text), [text]);
  return (
    <div className="ai-prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {tidy}
      </ReactMarkdown>
    </div>
  );
}
export default memo(AiMarkdown);
