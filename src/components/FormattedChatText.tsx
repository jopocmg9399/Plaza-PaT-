import React from 'react';

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${keyCounter++}`} className="font-bold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyCounter++}`}
          className="px-1 py-0.5 rounded bg-muted/80 font-mono text-[0.92em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={`a-${keyCounter++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-semibold text-primary hover:opacity-80"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

export default function FormattedChatText({ text }: { text: string }) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');

  return (
    <div className="space-y-1.5 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={`sp-${idx}`} className="h-1" />;
        }

        const headingMatch = line.match(/^\s*#{1,4}\s+(.+)$/);
        if (headingMatch) {
          return (
            <div key={`h-${idx}`} className="font-black text-xs sm:text-sm pt-1">
              {renderInlineMarkdown(headingMatch[1].trim())}
            </div>
          );
        }

        const bulletMatch = line.match(/^\s*(?:[-*]|\u2022)\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={`li-${idx}`} className="flex items-start gap-1.5 pl-1">
              <span className="shrink-0 font-bold opacity-75">•</span>
              <span className="min-w-0 flex-1">{renderInlineMarkdown(bulletMatch[1])}</span>
            </div>
          );
        }

        const orderedMatch = line.match(/^\s*(\d+[.)])\s+(.+)$/);
        if (orderedMatch) {
          return (
            <div key={`ol-${idx}`} className="flex items-start gap-1.5 pl-1">
              <span className="shrink-0 font-bold opacity-85">{orderedMatch[1]}</span>
              <span className="min-w-0 flex-1">{renderInlineMarkdown(orderedMatch[2])}</span>
            </div>
          );
        }

        return (
          <p key={`p-${idx}`} className="leading-relaxed">
            {renderInlineMarkdown(line)}
          </p>
        );
      })}
    </div>
  );
}
