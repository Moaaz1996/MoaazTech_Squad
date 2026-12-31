/**
 * The small part of Markdown that the agents write: headings, lists, tables, code, bold and italic (DEF-054). Everything else stays
 * text. Links are shown with their full address and are never clickable: an answer can repeat text from a file, a mail or a page.
 */
export type Block =
  | { kind: 'text' | 'heading' | 'code'; text: string }
  | { kind: 'list'; items: { marker: string | null; level: number; text: string }[] }
  | { kind: 'table'; head: string[]; rows: string[][] };
export interface Inline {
  kind: 'text' | 'bold' | 'italic' | 'code';
  text: string;
}

const FENCE = /^\s*```/u;
const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/u;
const ITEM = /^(\s*)(?:[-*•]|(\d{1,3}[.)]))\s+(\S.*)$/u;
const ROW = /^\s*\|.*\|\s*$/u;
const DIVIDER = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/u;
const cells = (line: string) =>
  line
    .trim()
    .slice(1, -1)
    .split(/(?<!\\)\|/u)
    .map((c) =>
      c
        .replace(/\\\|/gu, '|')
        .replace(/<br\s*\/?>/giu, '\n')
        .trim(),
    );

export function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n?/gu, '\n').split('\n');
  const out: Block[] = [];
  let open = false; // the last block is a text that the next line continues
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const last = out.at(-1);
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line);
    if (FENCE.test(line)) {
      const code: string[] = [];
      while (++i < lines.length && !FENCE.test(lines[i] ?? '')) code.push(lines[i] ?? '');
      out.push({ kind: 'code', text: code.join('\n') });
      open = false;
    } else if (!line.trim()) {
      open = false;
    } else if (heading) {
      out.push({ kind: 'heading', text: (heading[1] ?? '').replace(/\*\*/gu, '') });
      open = false;
    } else if (ROW.test(line) && DIVIDER.test(lines[i + 1] ?? '')) {
      const rows: string[][] = [];
      i += 1;
      while (ROW.test(lines[i + 1] ?? '')) rows.push(cells(lines[++i] ?? ''));
      out.push({ kind: 'table', head: cells(line), rows });
      open = false;
    } else if (item) {
      const level = Math.min(3, Math.floor((item[1] ?? '').replace(/\t/gu, '    ').length / 2));
      const entry = { marker: item[2] ?? null, level, text: item[3] ?? '' };
      if (last?.kind === 'list') last.items.push(entry);
      else out.push({ kind: 'list', items: [entry] });
      open = false;
    } else if (last?.kind === 'list' && /^\s{2,}\S/u.test(line)) {
      const entry = last.items.at(-1);
      if (entry) entry.text += `\n${line.trim()}`;
    } else if (open && last?.kind === 'text') {
      last.text += `\n${line}`;
    } else {
      out.push({ kind: 'text', text: line });
      open = true;
    }
  }
  return out;
}

const INLINE =
  /`([^`\n]+)`|\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*|(?<![\p{L}\p{N}*])\*(?![\s*])([^*\n]+?)(?<!\s)\*(?![\p{L}\p{N}*])/gu;

export function parseInline(text: string): Inline[] {
  const source = text.replace(
    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gu,
    (_all, label: string, url: string) => (label === url ? url : `${label} (${url})`),
  );
  const out: Inline[] = [];
  let last = 0;
  for (const match of source.matchAll(INLINE)) {
    if (match.index > last) out.push({ kind: 'text', text: source.slice(last, match.index) });
    const [all, code, bold, italic] = match;
    out.push(
      code !== undefined
        ? { kind: 'code', text: code }
        : bold !== undefined
          ? { kind: 'bold', text: bold }
          : { kind: 'italic', text: italic ?? '' },
    );
    last = match.index + all.length;
  }
  if (last < source.length) out.push({ kind: 'text', text: source.slice(last) });
  return out;
}
