/**
 * Formats AI Markdown responses into:
 * 1) Clean, human-readable plain text (aligned tables, real bullets, no raw ### / ** / ``` clutter)
 * 2) Clean semantic HTML for rich editors (Gmail, Docs, Word, Slack, Notion, Sheets)
 */

type ColumnAlign = 'left' | 'center' | 'right';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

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

function isTableDelimiterLine(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitPipeCells(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c.replace(/\s+/g, '')));
}

function isPipeTableCandidate(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2;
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

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\\|/g, '|')
    .trim();
}

function inlineMarkdownToHtml(text: string): string {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens
    .map((part) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return `<strong>${escapeHtml(part.slice(2, -2))}</strong>`;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return `<code style="font-family:monospace;background:#f1f5f9;padding:1px 4px;border-radius:4px;">${escapeHtml(
          part.slice(1, -1)
        )}</code>`;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return `<em>${escapeHtml(part.slice(1, -1))}</em>`;
      }
      return escapeHtml(part);
    })
    .join('');
}

function formatPlainTable(
  headers: string[],
  bodyRows: string[][],
  alignments: ColumnAlign[]
): string {
  const cleanHeaders = headers.map(stripInlineMarkdown);
  const cleanRows = bodyRows.map((row) => row.map(stripInlineMarkdown));
  const allRows = [cleanHeaders, ...cleanRows];

  const colWidths = cleanHeaders.map((_, colIdx) =>
    Math.max(3, ...allRows.map((row) => (row[colIdx] ?? '').length))
  );

  const padCell = (val: string, width: number, align: ColumnAlign) => {
    const gap = Math.max(0, width - val.length);
    if (align === 'right') return `${' '.repeat(gap)}${val}`;
    if (align === 'center') {
      const left = Math.floor(gap / 2);
      return `${' '.repeat(left)}${val}${' '.repeat(gap - left)}`;
    }
    return `${val}${' '.repeat(gap)}`;
  };

  const formatRow = (row: string[]) =>
    row
      .map((cell, idx) => padCell(cell ?? '', colWidths[idx], alignments[idx] || 'left'))
      .join('  |  ')
      .trimEnd();

  const headerLine = formatRow(cleanHeaders);
  const dividerLine = colWidths.map((w) => '-'.repeat(w)).join('--+--');
  const dataLines = cleanRows.map(formatRow);

  return [headerLine, dividerLine, ...dataLines].join('\n');
}

export function markdownToReadableText(markdown: string): string {
  const segments = markdown.split(/(```[\s\S]*?```)/g);
  const outBlocks: string[] = [];

  for (const segment of segments) {
    if (segment.startsWith('```') && segment.endsWith('```')) {
      const inner = segment.slice(3, -3);
      const nl = inner.indexOf('\n');
      const body = nl > -1 ? inner.slice(nl + 1).trim() : inner.trim();
      if (body) outBlocks.push(body);
      continue;
    }

    const lines = segment.split('\n');
    const outLines: string[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i].trim();
      if (!line) {
        if (outLines.length > 0 && outLines[outLines.length - 1] !== '') {
          outLines.push('');
        }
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
        const alignments = hasGfmHeader
          ? parseTableAlignments(nextLine)
          : headers.map(() => 'left' as ColumnAlign);
        let rowCursor = hasGfmHeader ? i + 2 : i + 1;
        const bodyRows: string[][] = [];

        while (rowCursor < lines.length) {
          const candidate = lines[rowCursor].trim();
          if (!candidate || !candidate.includes('|') || isTableDelimiterLine(candidate)) {
            break;
          }
          const cells = splitPipeCells(candidate);
          if (cells.length === 0) break;
          bodyRows.push(headers.map((_, colIdx) => cells[colIdx] ?? ''));
          rowCursor++;
        }

        outLines.push(formatPlainTable(headers, bodyRows, alignments));
        outLines.push('');
        i = rowCursor;
        continue;
      }

      if (/^(-{3,}|\*{3,})$/.test(line)) {
        outLines.push('----------------------------------------');
        i++;
        continue;
      }

      if (line.startsWith('> ')) {
        outLines.push(stripInlineMarkdown(line.slice(2)));
        i++;
        continue;
      }

      const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
      if (headingMatch) {
        const title = stripInlineMarkdown(headingMatch[1]);
        if (outLines.length > 0 && outLines[outLines.length - 1] !== '') {
          outLines.push('');
        }
        outLines.push(title);
        i++;
        continue;
      }

      if (/^[-*]\s+/.test(line)) {
        outLines.push(`• ${stripInlineMarkdown(line.replace(/^[-*]\s+/, ''))}`);
        i++;
        continue;
      }

      const orderedMatch = line.match(/^(\d+\.)\s+(.*)$/);
      if (orderedMatch) {
        outLines.push(`${orderedMatch[1]} ${stripInlineMarkdown(orderedMatch[2])}`);
        i++;
        continue;
      }

      outLines.push(stripInlineMarkdown(line));
      i++;
    }

    const joined = outLines.join('\n').trim();
    if (joined) outBlocks.push(joined);
  }

  return outBlocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function markdownToRichHtml(markdown: string): string {
  const segments = markdown.split(/(```[\s\S]*?```)/g);
  const htmlParts: string[] = [];

  for (const segment of segments) {
    if (segment.startsWith('```') && segment.endsWith('```')) {
      const inner = segment.slice(3, -3);
      const nl = inner.indexOf('\n');
      const codeBody = nl > -1 ? inner.slice(nl + 1).trimEnd() : inner.trim();
      htmlParts.push(
        `<pre style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:10px 12px;font-family:monospace;white-space:pre-wrap;">${escapeHtml(
          codeBody
        )}</pre>`
      );
      continue;
    }

    const lines = segment.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i].trim();
      if (!line) {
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
        const alignments = hasGfmHeader
          ? parseTableAlignments(nextLine)
          : headers.map(() => 'left' as ColumnAlign);
        let rowCursor = hasGfmHeader ? i + 2 : i + 1;
        const bodyRows: string[][] = [];

        while (rowCursor < lines.length) {
          const candidate = lines[rowCursor].trim();
          if (!candidate || !candidate.includes('|') || isTableDelimiterLine(candidate)) {
            break;
          }
          const cells = splitPipeCells(candidate);
          if (cells.length === 0) break;
          bodyRows.push(headers.map((_, colIdx) => cells[colIdx] ?? ''));
          rowCursor++;
        }

        const ths = headers
          .map(
            (h, idx) =>
              `<th style="border:1px solid #cbd5e1;padding:6px 10px;background:#f1f5f9;text-align:${
                alignments[idx] || 'left'
              };font-weight:600;">${inlineMarkdownToHtml(h)}</th>`
          )
          .join('');
        const trs = bodyRows
          .map(
            (row) =>
              `<tr>${row
                .map(
                  (c, idx) =>
                    `<td style="border:1px solid #e2e8f0;padding:6px 10px;text-align:${
                      alignments[idx] || 'left'
                    };">${inlineMarkdownToHtml(c)}</td>`
                )
                .join('')}</tr>`
          )
          .join('');

        htmlParts.push(
          `<table style="border-collapse:collapse;width:100%;margin:8px 0;font-size:13px;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`
        );
        i = rowCursor;
        continue;
      }

      if (/^(-{3,}|\*{3,})$/.test(line)) {
        htmlParts.push('<hr style="border:none;border-top:1px solid #cbd5e1;margin:8px 0;" />');
        i++;
        continue;
      }

      if (line.startsWith('> ')) {
        htmlParts.push(
          `<blockquote style="border-left:3px solid #2563eb;padding-left:10px;margin:6px 0;color:#475569;">${inlineMarkdownToHtml(
            line.slice(2)
          )}</blockquote>`
        );
        i++;
        continue;
      }

      const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
      if (headingMatch) {
        const level = Math.min(4, Math.max(2, headingMatch[1].length));
        htmlParts.push(
          `<h${level} style="margin:10px 0 4px;font-weight:700;">${inlineMarkdownToHtml(
            headingMatch[2]
          )}</h${level}>`
        );
        i++;
        continue;
      }

      if (/^[-*]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(`<li>${inlineMarkdownToHtml(lines[i].trim().replace(/^[-*]\s+/, ''))}</li>`);
          i++;
        }
        htmlParts.push(`<ul style="margin:6px 0;padding-left:20px;">${items.join('')}</ul>`);
        continue;
      }

      if (/^\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          const m = lines[i].trim().match(/^\d+\.\s+(.*)$/);
          if (m) items.push(`<li>${inlineMarkdownToHtml(m[1])}</li>`);
          i++;
        }
        htmlParts.push(`<ol style="margin:6px 0;padding-left:20px;">${items.join('')}</ol>`);
        continue;
      }

      htmlParts.push(`<p style="margin:4px 0;">${inlineMarkdownToHtml(line)}</p>`);
      i++;
    }
  }

  return `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.5;color:#0f172a;">${htmlParts.join(
    ''
  )}</div>`;
}

export async function copyFormattedMarkdown(markdown: string): Promise<void> {
  const plainText = markdownToReadableText(markdown);
  const htmlText = markdownToRichHtml(markdown);

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator.clipboard.write === 'function'
  ) {
    try {
      const item = new ClipboardItem({
        'text/plain': new Blob([plainText], { type: 'text/plain' }),
        'text/html': new Blob([htmlText], { type: 'text/html' }),
      });
      await navigator.clipboard.write([item]);
      return;
    } catch {
      // Fallback to writeText below
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(plainText);
      return;
    } catch {
      // Fallback to textarea copy below
    }
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = plainText;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }
}
