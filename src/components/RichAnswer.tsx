import React from "react";
import type { SearchSource } from "../types";

interface RichAnswerProps {
  markdown: string;
  sources: SearchSource[];
  onHighlightSource?: (sourceId: number) => void;
}

function renderInline(
  text: string,
  sources: SearchSource[],
  onHighlightSource?: (sourceId: number) => void
): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  // Matches: [label](url), [1] or [1, 8], **bold**, *italic*, `code`
  const pattern =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\])|(\*\*([^*]+)\*\*)|(\*([^*\n]+)\*)|(`([^`]+)`)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }

    if (match[1]) {
      const label = match[2];
      const url = match[3];
      tokens.push(
        <a
          key={`link-${keyIdx++}`}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent underline decoration-current/35 underline-offset-3 hover:decoration-current transition-colors"
        >
          {label}
        </a>
      );
    } else if (match[4]) {
      const nums = match[5]
        .split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => !Number.isNaN(n));
      const matchedSources = nums
        .map((num) => ({ num, source: sources.find((s) => s.id === num) }))
        .filter((item): item is { num: number; source: SearchSource } => Boolean(item.source));

      if (matchedSources.length > 0) {
        for (const item of matchedSources) {
          tokens.push(
            <a
              key={`cite-${keyIdx++}`}
              href={item.source.url}
              target="_blank"
              rel="noopener noreferrer"
              onMouseEnter={() => onHighlightSource?.(item.source.id)}
              onMouseLeave={() => onHighlightSource?.(0)}
              title={item.source.title}
              className="inline-flex items-center justify-center align-super ml-0.5 mr-0.5 px-1 text-[10px] leading-none font-mono tabular-nums text-accent bg-accent-soft hover:bg-accent hover:text-accent-ink rounded transition-colors h-4 min-w-4"
            >
              {item.num}
            </a>
          );
        }
      } else {
        tokens.push(match[4]);
      }
    } else if (match[6]) {
      tokens.push(
        <strong key={`bold-${keyIdx++}`} className="font-semibold text-ink">
          {match[7]}
        </strong>
      );
    } else if (match[8]) {
      tokens.push(
        <em key={`em-${keyIdx++}`} className="italic">
          {match[9]}
        </em>
      );
    } else if (match[10]) {
      tokens.push(
        <code
          key={`code-${keyIdx++}`}
          className="font-mono text-[0.875em] px-1.5 py-0.5 rounded bg-surface/80 backdrop-blur-xs text-ink border border-line"
        >
          {match[11]}
        </code>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

export const RichAnswer: React.FC<RichAnswerProps> = ({
  markdown,
  sources,
  onHighlightSource,
}) => {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${blockKey++}`} className="border-line my-5" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2].replace(/\*\*/g, "").trim();
      if (level <= 2) {
        blocks.push(
          <h3
            key={`h-${blockKey++}`}
            className="font-serif-editorial text-xl font-semibold tracking-tight text-ink mt-6 mb-2.5 first:mt-0"
          >
            {renderInline(content, sources, onHighlightSource)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={`h-${blockKey++}`}
            className="text-base font-semibold text-ink mt-5 mb-2 first:mt-0"
          >
            {renderInline(content, sources, onHighlightSource)}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="space-y-2.5 my-3.5 pl-5 list-disc marker:text-accent/70">
          {items.map((item, idx) => (
            <li key={idx} className="text-[15.5px] leading-[1.68] text-ink/90 pl-1">
              {renderInline(item, sources, onHighlightSource)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${blockKey++}`}
          className="space-y-2.5 my-3.5 pl-5 list-decimal marker:text-accent marker:font-mono marker:text-sm"
        >
          {items.map((item, idx) => (
            <li key={idx} className="text-[15.5px] leading-[1.68] text-ink/90 pl-1">
              {renderInline(item, sources, onHighlightSource)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Blockquote (styled with quiet top/bottom spacing and surface tone, no thick left bar)
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${blockKey++}`}
          className="my-5 py-3.5 px-5 rounded-2xl glass-panel text-[15.5px] italic text-ink-muted font-serif-editorial"
        >
          {renderInline(quoteLines.join(" "), sources, onHighlightSource)}
        </blockquote>
      );
      continue;
    }

    // Paragraph (gather consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+[.)]\s+|>|---+$)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push(
        <p key={`p-${blockKey++}`} className="text-[15.5px] leading-[1.7] text-ink/92 my-3 first:mt-0">
          {renderInline(paraLines.join(" "), sources, onHighlightSource)}
        </p>
      );
    }
  }

  return <div className="max-w-[68ch]">{blocks}</div>;
};
