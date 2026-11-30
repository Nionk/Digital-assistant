import * as React from "react";
import { cn } from "@/lib/utils";

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Безопасный разбор inline-разметки Markdown (**жирный**, *курсив*, `код`, [ссылка](url))
 * без dangerouslySetInnerHTML.
 */
function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong
          key={`b-${keyIdx++}`}
          className="font-semibold"
          style={{ color: "var(--ink-primary)" }}
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded px-1 py-0.5 font-mono text-[11px]"
          style={{
            backgroundColor: "var(--bg-well)",
            color: "var(--ink-primary)",
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={`a-${keyIdx++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
            style={{ color: "var(--accent)" }}
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

interface SimpleMarkdownProps {
  content: string;
  className?: string;
}

/**
 * Лёгкий безопасный рендерер Markdown для регламентов и программ мероприятий.
 * Поддерживает заголовки (#–####), списки, цитаты, разделители и inline-форматирование.
 */
export function SimpleMarkdown({ content, className }: SimpleMarkdownProps) {
  const blocks = React.useMemo(() => {
    const lines = content.replace(/\r\n/g, "\n").split("\n");
    const result: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Горизонтальный разделитель
      if (/^([-*_])\1{2,}$/.test(trimmed)) {
        result.push(
          <hr
            key={`hr-${key++}`}
            className="my-2 border-t"
            style={{ borderColor: "var(--border-hairline)" }}
          />
        );
        i += 1;
        continue;
      }

      // Заголовки # .. ####
      const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2].trim();
        const headingClass =
          level === 1
            ? "text-sm font-semibold pt-1"
            : level === 2
              ? "text-[13px] font-semibold pt-2"
              : "text-xs font-semibold pt-1.5";
        result.push(
          <div
            key={`h-${key++}`}
            className={headingClass}
            style={{ color: "var(--ink-primary)" }}
          >
            {renderInline(text)}
          </div>
        );
        i += 1;
        continue;
      }

      // Цитаты >
      if (trimmed.startsWith("> ")) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith("> ")) {
          quoteLines.push(lines[i].trim().slice(2));
          i += 1;
        }
        result.push(
          <blockquote
            key={`q-${key++}`}
            className="border-l-2 pl-3 py-0.5 text-xs leading-relaxed"
            style={{
              borderColor: "var(--border-strong)",
              color: "var(--ink-secondary)",
            }}
          >
            {renderInline(quoteLines.join(" "))}
          </blockquote>
        );
        continue;
      }

      // Маркированный список (-, *, •)
      if (/^[-*•]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
          i += 1;
        }
        result.push(
          <ul key={`ul-${key++}`} className="list-disc space-y-1 pl-4">
            {items.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {renderInline(item)}
              </li>
            ))}
          </ul>
        );
        continue;
      }

      // Нумерованный список (1. ...)
      if (/^\d+\.\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
          i += 1;
        }
        result.push(
          <ol key={`ol-${key++}`} className="list-decimal space-y-1 pl-4">
            {items.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {renderInline(item)}
              </li>
            ))}
          </ol>
        );
        continue;
      }

      // Обычный абзац (объединяем соседние строки текста)
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !/^(#{1,4})\s+/.test(lines[i].trim()) &&
        !/^[-*•]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith("> ") &&
        !/^([-*_])\1{2,}$/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i += 1;
      }
      result.push(
        <p key={`p-${key++}`} className="leading-relaxed">
          {renderInline(paraLines.join(" "))}
        </p>
      );
    }

    return result;
  }, [content]);

  return (
    <div
      className={cn("space-y-2 text-xs", className)}
      style={{ color: "var(--ink-secondary)" }}
    >
      {blocks}
    </div>
  );
}
