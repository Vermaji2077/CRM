import React, { useState } from 'react';
import { Copy, Check, Mail } from 'lucide-react';

interface AiMarkdownRendererProps {
  text?: string;
}

function renderInlineFormatting(line: string): React.ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 font-mono text-[11px] text-blue-700 dark:text-blue-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic opacity-90">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const AiMarkdownRenderer: React.FC<AiMarkdownRendererProps> = ({ text = '' }) => {
  const [copiedBlockIndex, setCopiedBlockIndex] = useState<number | null>(null);

  const segments = (text || '').split(/(```[\s\S]*?```)/g);

  const handleCopyBlock = async (idx: number, content: string) => {
    const clean = content.trim();
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(clean).catch(() => {});
    }
    setCopiedBlockIndex(idx);
    setTimeout(() => setCopiedBlockIndex(null), 2000);
  };

  return (
    <div className="space-y-2.5 text-xs leading-relaxed">
      {segments.map((segment, segIdx) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const lang =
            firstNewline > -1 ? inner.slice(0, firstNewline).trim().toLowerCase() : 'text';
          const codeBody =
            firstNewline > -1 ? inner.slice(firstNewline + 1).trimEnd() : inner.trim();

          return (
            <div
              key={segIdx}
              className="rounded-xl overflow-hidden border border-slate-300/80 dark:border-slate-700 bg-slate-950 text-slate-100 shadow-sm my-2"
            >
              <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[10px]">
                <span className="font-mono uppercase tracking-wider text-blue-400 flex items-center gap-1.5 font-semibold">
                  {lang === 'email' && <Mail className="w-3 h-3" />}
                  {lang === 'email' ? 'Executive Email Template' : lang || 'Snippet'}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyBlock(segIdx, codeBody)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors font-medium"
                >
                  {copiedBlockIndex === segIdx ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-300">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Template</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3 overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-100/95 whitespace-pre-wrap">
                {codeBody}
              </pre>
            </div>
          );
        }

        return (
          <div key={segIdx} className="space-y-1.5">
            {renderMarkdownBlocks(segment)}
          </div>
        );
      })}
    </div>
  );
};

type ColumnAlign = 'left' | 'center' | 'right';

function splitPipeCells(rawLine: string): string[] {
  let trimmed = rawLine.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) {
    trimmed = trimmed.slice(0, -1);
  }

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function isMarkdownDelimiterCell(cell: string): boolean {
  return /^:?-{3,}:?$/.test(cell.replace(/\s+/g, ''));
}

function isTableDelimiterLine(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitPipeCells(trimmed);
  return cells.length >= 2 && cells.every(isMarkdownDelimiterCell);
}

function parseTableAlignments(rawLine: string): ColumnAlign[] {
  return splitPipeCells(rawLine).map((cell) => {
    const clean = cell.replace(/\s+/g, '');
    const left = clean.startsWith(':');
    const right = clean.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function isPipeTableCandidate(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2;
}

function getAlignmentClass(align?: ColumnAlign): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right tabular-nums';
  return 'text-left';
}

function renderMarkdownBlocks(segment: string): React.ReactNode[] {
  const lines = segment.split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      nodes.push(<div key={`sp-${i}`} className="h-1" />);
      i++;
      continue;
    }

    const nextLine = lines[i + 1]?.trim() ?? '';
    const hasGfmHeader = line.includes('|') && isTableDelimiterLine(nextLine);
    const hasHeaderlessPipeTable =
      !hasGfmHeader &&
      isPipeTableCandidate(line) &&
      isPipeTableCandidate(nextLine) &&
      splitPipeCells(line).length >= 2 &&
      splitPipeCells(line).length === splitPipeCells(nextLine).length;

    if (hasGfmHeader || hasHeaderlessPipeTable) {
      const headers = splitPipeCells(line);
      const alignments: ColumnAlign[] = hasGfmHeader
        ? parseTableAlignments(nextLine)
        : headers.map(() => 'left');
      let rowCursor = hasGfmHeader ? i + 2 : i + 1;
      const bodyRows: string[][] = [];

      while (rowCursor < lines.length) {
        const candidate = lines[rowCursor].trim();
        if (!candidate || !candidate.includes('|') || isTableDelimiterLine(candidate)) {
          break;
        }
        const cells = splitPipeCells(candidate);
        if (cells.length === 0) break;
        const normalized = headers.map((_, colIdx) => cells[colIdx] ?? '');
        bodyRows.push(normalized);
        rowCursor++;
      }

      nodes.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 shadow-xs"
        >
          <table className="w-full border-collapse text-xs">
            <thead className="bg-slate-100/90 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700">
              <tr>
                {headers.map((header, colIdx) => (
                  <th
                    key={colIdx}
                    className={`px-3 py-2 font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap ${getAlignmentClass(alignments[colIdx])}`}
                  >
                    {renderInlineFormatting(header)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bodyRows.map((row, rowIdx) => (
                <tr
                  key={rowIdx}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  {row.map((cell, colIdx) => (
                    <td
                      key={colIdx}
                      className={`px-3 py-2 text-slate-700 dark:text-slate-300 align-top ${getAlignmentClass(alignments[colIdx])}`}
                    >
                      {renderInlineFormatting(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

      i = rowCursor;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(line)) {
      nodes.push(<hr key={`hr-${i}`} className="my-2 border-slate-200 dark:border-slate-700" />);
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      nodes.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-2 border-blue-500 pl-3 py-1 text-slate-600 dark:text-slate-300 italic bg-blue-50/40 dark:bg-blue-950/20 rounded-r-md"
        >
          {renderInlineFormatting(line.slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }

    if (line.startsWith('#### ')) {
      nodes.push(
        <h4 key={`h4-${i}`} className="text-xs font-bold text-slate-900 dark:text-white pt-1">
          {renderInlineFormatting(line.slice(5))}
        </h4>
      );
      i++;
      continue;
    }

    if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
      const offset = line.startsWith('### ') ? 4 : line.startsWith('## ') ? 3 : 2;
      nodes.push(
        <h3 key={`h3-${i}`} className="text-sm font-bold text-slate-900 dark:text-white pt-1">
          {renderInlineFormatting(line.slice(offset))}
        </h3>
      );
      i++;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      nodes.push(
        <ul key={`ul-${startIdx}`} className="list-disc pl-5 space-y-1 marker:text-blue-500">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const match = lines[i].trim().match(/^\d+\.\s+(.*)$/);
        if (match) items.push(match[1]);
        i++;
      }
      nodes.push(
        <ol
          key={`ol-${startIdx}`}
          className="list-decimal pl-5 space-y-1 marker:font-mono marker:font-semibold marker:text-blue-600 dark:marker:text-blue-400"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    nodes.push(<p key={`p-${i}`}>{renderInlineFormatting(line)}</p>);
    i++;
  }

  return nodes;
}
