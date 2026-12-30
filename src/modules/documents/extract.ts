import { docxText, pptxText, xlsxText, ZipTooLargeError } from './ooxml';

/**
 * File checks and text extraction (RULE-011, EC-021, EC-022). The declared type must match the file's own
 * signature ("magic bytes"); files are never executed or rendered. Images are not handled here: their text is
 * read by a vision-capable model only (RULE-073, see service).
 */
export const DOCUMENT_TYPES = {
  'application/pdf': { ext: ['pdf'], kind: 'pdf' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: ['docx'], kind: 'docx' },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { ext: ['xlsx'], kind: 'xlsx' },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': {
    ext: ['pptx'],
    kind: 'pptx',
  },
  'text/plain': { ext: ['txt'], kind: 'text' },
  'text/markdown': { ext: ['md', 'markdown'], kind: 'text' },
  'text/csv': { ext: ['csv'], kind: 'text' },
  'image/png': { ext: ['png'], kind: 'png' },
  'image/jpeg': { ext: ['jpg', 'jpeg'], kind: 'jpeg' },
} as const;

export type DocumentMime = keyof typeof DOCUMENT_TYPES;
export type FileKind = (typeof DOCUMENT_TYPES)[DocumentMime]['kind'];

/** RULE-011: 25 MB per file. */
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

export type RejectionReason =
  'FILE_TYPE_NOT_ALLOWED' | 'FILE_TOO_LARGE' | 'FILE_UNREADABLE' | 'FILE_PASSWORD_PROTECTED';

export function isDocumentMime(value: string): value is DocumentMime {
  return Object.hasOwn(DOCUMENT_TYPES, value);
}

/** Type allowed and the file name's extension matches it (an ".exe" is refused whatever its declared type). */
export function typeAllowed(filename: string, mimeType: string): mimeType is DocumentMime {
  if (!isDocumentMime(mimeType)) return false;
  const ext = /\.([^.]+)$/u.exec(filename.trim())?.[1]?.toLowerCase();
  return ext !== undefined && (DOCUMENT_TYPES[mimeType].ext as readonly string[]).includes(ext);
}

/** The allowed type that fits the ending of a file name. */
export function mimeOf(filename: string): DocumentMime | null {
  const types = Object.keys(DOCUMENT_TYPES) as DocumentMime[];
  return types.find((mime) => typeAllowed(filename, mime)) ?? null;
}

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((b, i) => bytes[i] === b);
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const CFB = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // OLE container: encrypted Office files
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];

export type SignatureCheck = { ok: true } | { ok: false; reason: RejectionReason };

/** The file's signature must match the declared type (EC-021). */
export function checkSignature(kind: FileKind, bytes: Uint8Array): SignatureCheck {
  switch (kind) {
    case 'pdf':
      return startsWith(bytes, PDF) ? { ok: true } : { ok: false, reason: 'FILE_TYPE_NOT_ALLOWED' };
    case 'docx':
    case 'xlsx':
    case 'pptx':
      if (startsWith(bytes, CFB)) return { ok: false, reason: 'FILE_PASSWORD_PROTECTED' };
      return startsWith(bytes, ZIP) ? { ok: true } : { ok: false, reason: 'FILE_TYPE_NOT_ALLOWED' };
    case 'png':
      return startsWith(bytes, PNG) ? { ok: true } : { ok: false, reason: 'FILE_TYPE_NOT_ALLOWED' };
    case 'jpeg':
      return startsWith(bytes, JPEG) ? { ok: true } : { ok: false, reason: 'FILE_TYPE_NOT_ALLOWED' };
    case 'text':
      return looksLikeText(bytes) ? { ok: true } : { ok: false, reason: 'FILE_TYPE_NOT_ALLOWED' };
  }
}

/** Text files: valid UTF-8 (BOM allowed) without NUL bytes. */
function looksLikeText(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

export type Extraction =
  | { kind: 'text'; text: string; pageCount: number | null }
  | { kind: 'no_text'; pageCount: number | null }
  | { kind: 'rejected'; reason: RejectionReason };

/** Normalises extracted text: no control characters, at most one blank line in a row. */
export function cleanText(text: string): string {
  return text
    .replace(/\r\n?/gu, '\n')
    .replace(/\p{Cc}/gu, (c) => (c === '\n' || c === '\t' ? c : ''))
    .replace(/[ \t]+\n/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

function result(text: string, pageCount: number | null): Extraction {
  const cleaned = cleanText(text);
  // EC-022: nothing readable (a scanned PDF, an empty sheet): the owner is told before the file is used.
  return /[\p{L}\p{N}]/u.test(cleaned)
    ? { kind: 'text', text: cleaned, pageCount }
    : { kind: 'no_text', pageCount };
}

async function pdfText(bytes: Uint8Array): Promise<Extraction> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    // A copy: PDF.js may transfer (detach) the buffer it is given.
    pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
  } catch (error) {
    const name = (error as { name?: string }).name;
    return {
      kind: 'rejected',
      reason: name === 'PasswordException' ? 'FILE_PASSWORD_PROTECTED' : 'FILE_UNREADABLE',
    };
  }
  try {
    const { text, totalPages } = await extractText(pdf, { mergePages: true });
    return result(text, totalPages);
  } catch {
    return { kind: 'rejected', reason: 'FILE_UNREADABLE' };
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
}

function office(fn: () => { text: string; pages: number | null }): Extraction {
  try {
    const { text, pages } = fn();
    return result(text, pages);
  } catch (error) {
    return {
      kind: 'rejected',
      reason: error instanceof ZipTooLargeError ? 'FILE_TOO_LARGE' : 'FILE_UNREADABLE',
    };
  }
}

/** Extracts the text of a non-image file whose signature was already checked. */
export async function extractText(
  kind: Exclude<FileKind, 'png' | 'jpeg'>,
  bytes: Uint8Array,
): Promise<Extraction> {
  switch (kind) {
    case 'pdf':
      return pdfText(bytes);
    case 'docx':
      return office(() => docxText(bytes));
    case 'xlsx':
      return office(() => xlsxText(bytes));
    case 'pptx':
      return office(() => pptxText(bytes));
    case 'text':
      return result(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/u, ''), null);
  }
}

/** ~800 tokens per chunk (data-model.md / sequence diagram), split on paragraph and line boundaries. */
export const CHUNK_CHARS = 2_800;

export function chunkText(text: string, size = CHUNK_CHARS): string[] {
  const chunks: string[] = [];
  let current = '';
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };
  for (const paragraph of text.split(/\n{2,}/u)) {
    const pieces =
      paragraph.length <= size
        ? [paragraph]
        : (paragraph.match(new RegExp(`[\\s\\S]{1,${size}}`, 'gu')) ?? []);
    for (const piece of pieces) {
      if (current && current.length + piece.length + 2 > size) push();
      current = current ? `${current}\n\n${piece}` : piece;
    }
  }
  push();
  return chunks;
}
