import { unzipSync } from 'fflate';

/**
 * Text from Office Open XML files (DOCX, XLSX, PPTX): each is a ZIP of XML parts. Only the parts that hold
 * text are inflated, with a size cap against ZIP bombs. Formatting, images and macros are ignored.
 */
export const MAX_UNZIPPED_BYTES = 80 * 1024 * 1024;

export class ZipTooLargeError extends Error {
  constructor() {
    super('ZIP_TOO_LARGE');
    this.name = 'ZipTooLargeError';
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (whole, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X')) return safeChar(parseInt(name.slice(2), 16), whole);
    if (name.startsWith('#')) return safeChar(parseInt(name.slice(1), 10), whole);
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function safeChar(code: number, fallback: string): string {
  return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : fallback;
}

/** Inflates the entries `wanted` selects; throws ZipTooLargeError past the cap, other errors if corrupt. */
export function unzipParts(bytes: Uint8Array, wanted: (name: string) => boolean): Map<string, string> {
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      if (!wanted(file.name)) return false;
      total += file.originalSize;
      if (total > MAX_UNZIPPED_BYTES) throw new ZipTooLargeError();
      return true;
    },
  });
  const decoder = new TextDecoder('utf-8');
  return new Map(Object.entries(files).map(([name, data]) => [name, decoder.decode(data)]));
}

/** Text runs of `tag` (e.g. w:t, a:t), with paragraph ends (`para`) as new lines. */
function runs(xml: string, tag: string, para: string, extraBreaks: RegExp | null = null): string {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>|</${para}>|<${tag}\\s*/>`, 'gu');
  let out = '';
  let source = xml;
  if (extraBreaks) source = source.replace(extraBreaks, `</${para}>`);
  for (const m of source.matchAll(pattern)) {
    if (m[1] !== undefined) out += decodeXml(m[1]);
    else if (m[0] === `</${para}>`) out += '\n';
  }
  return out;
}

const byNumber = (prefix: string) => (a: string, b: string) =>
  Number(a.slice(prefix.length).replace(/\D/gu, '')) - Number(b.slice(prefix.length).replace(/\D/gu, ''));

export function docxText(bytes: Uint8Array): { text: string; pages: number | null } {
  const parts = unzipParts(bytes, (n) => /^word\/(document|header\d*|footer\d*|footnotes)\.xml$/u.test(n));
  const main = parts.get('word/document.xml');
  if (main === undefined) throw new Error('NOT_A_DOCX');
  const order = ['word/document.xml', ...[...parts.keys()].filter((k) => k !== 'word/document.xml').sort()];
  const text = order
    .map((name) =>
      runs((parts.get(name) ?? '').replace(/<w:tab\s*\/>/gu, '<w:t>\t</w:t>'), 'w:t', 'w:p', /<w:br\s*\/>/gu),
    )
    .join('\n');
  return { text, pages: null };
}

export function pptxText(bytes: Uint8Array): { text: string; pages: number } {
  const parts = unzipParts(bytes, (n) =>
    /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/u.test(n),
  );
  const slides = [...parts.keys()]
    .filter((k) => k.startsWith('ppt/slides/'))
    .sort(byNumber('ppt/slides/slide'));
  if (slides.length === 0 && !parts.size) throw new Error('NOT_A_PPTX');
  const text = slides
    .map((name, i) => {
      const notes = parts.get(`ppt/notesSlides/notesSlide${i + 1}.xml`);
      const body = runs(parts.get(name) ?? '', 'a:t', 'a:p').trim();
      const extra = notes ? runs(notes, 'a:t', 'a:p').trim() : '';
      return [`[Slide ${i + 1}]`, body, extra].filter(Boolean).join('\n');
    })
    .join('\n\n');
  return { text, pages: slides.length };
}

function cellColumn(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+/gu, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function xlsxText(bytes: Uint8Array): { text: string; pages: number } {
  const parts = unzipParts(
    bytes,
    (n) =>
      n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || /^xl\/worksheets\/sheet\d+\.xml$/u.test(n),
  );
  const workbook = parts.get('xl/workbook.xml');
  if (workbook === undefined) throw new Error('NOT_AN_XLSX');
  const shared = [...(parts.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/gu)].map((m) =>
    [...(m[1] ?? '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gu)].map((t) => decodeXml(t[1] ?? '')).join(''),
  );
  const names = [...workbook.matchAll(/<sheet\s[^>]*name="([^"]*)"/gu)].map((m) => decodeXml(m[1] ?? ''));
  const sheets = [...parts.keys()]
    .filter((k) => k.startsWith('xl/worksheets/'))
    .sort(byNumber('xl/worksheets/sheet'));
  const text = sheets
    .map((name, i) => {
      const rows = [...(parts.get(name) ?? '').matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gu)].map((row) => {
        const cells: string[] = [];
        for (const c of (row[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gu)) {
          const attrs = c[1] ?? '';
          const inner = c[2] ?? '';
          const ref = /\br="([A-Z]+)\d+"/u.exec(attrs)?.[1];
          const type = /\bt="(\w+)"/u.exec(attrs)?.[1];
          const v = /<v>([\s\S]*?)<\/v>/u.exec(inner)?.[1];
          let value = '';
          if (type === 's' && v !== undefined) value = shared[Number(v)] ?? '';
          else if (type === 'inlineStr')
            value = [...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gu)]
              .map((t) => decodeXml(t[1] ?? ''))
              .join('');
          else if (v !== undefined) value = decodeXml(v);
          const col = ref ? cellColumn(ref) - 1 : cells.length;
          while (cells.length < col) cells.push('');
          cells[col] = value;
        }
        return cells.join('\t').trimEnd();
      });
      return [`[Sheet ${names[i] ?? i + 1}]`, ...rows.filter((r) => r.length > 0)].join('\n');
    })
    .join('\n\n');
  return { text, pages: sheets.length };
}
