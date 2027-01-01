import path from 'node:path';

/** The subset of the PDF writer's text style used here. */
interface Style {
  fontFamily: string[];
  direction: 'ltr' | 'rtl';
  textAlign: 'left' | 'right';
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: number;
  marginTop?: number;
  marginBottom?: number;
  color?: string;
}

/**
 * PDF copies for the data export (CR-016, ENH-004, RULE-087, US-095). One small document model, one renderer.
 *
 * Library: `@react-pdf/renderer` (MIT), chosen after the Arabic proof of CR-016 §3.4 (Q-10): its text engine shapes
 * Arabic (letters join, lam-alef ligatures) and reorders mixed Arabic and English with a bidirectional engine, and the
 * font is embedded. Font: IBM Plex Sans Arabic, SIL Open Font License 1.1 (embedding in documents is allowed; the
 * licence travels with the `@fontsource` package). The `arabic` and `latin` subsets are registered as one family
 * with a fallback, because each subset holds only its own script. WOFF (not WOFF2) is used: the PDF writer cannot
 * subset the WOFF2 files of this package (it fails at render time), the WOFF files work.
 *
 * Known limits (proof, TC-311): an unshaped result is not possible with this font, but characters the font does not
 * have (emoji, other scripts such as Chinese) show as an empty box; the JSON files hold the text unchanged.
 */
export interface PdfBlock {
  /** `title` is the large line above a part; `heading` is bold; `meta` is small grey text (author, date); `text` is a paragraph. */
  kind: 'title' | 'heading' | 'meta' | 'text';
  text: string;
  /** Starts on a new page. */
  newPage?: boolean;
}

export interface PdfDocument {
  title: string;
  /** Interface language of the owner: decides the direction of the title and of the page. */
  language: 'ar' | 'en';
  blocks: PdfBlock[];
  /** CR-044: the blocks have their own titles, so the title is only the name of the document. */
  titleInBlocks?: boolean;
}

export type PdfRenderer = (doc: PdfDocument) => Promise<Uint8Array>;

const FONT_DIR = path.join(process.cwd(), 'node_modules', '@fontsource', 'ibm-plex-sans-arabic', 'files');
export const PDF_FONT_FILES = [
  'ibm-plex-sans-arabic-arabic-400-normal.woff',
  'ibm-plex-sans-arabic-arabic-700-normal.woff',
  'ibm-plex-sans-arabic-latin-400-normal.woff',
  'ibm-plex-sans-arabic-latin-700-normal.woff',
] as const;

const ARABIC = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LATIN_OR_ARABIC = /[A-Za-z\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LRM = '\u200E';

/** The first letter decides the direction of a paragraph (Arabic: right to left). Digits only: the page language. */
export function directionOf(text: string, fallback: 'ltr' | 'rtl'): 'ltr' | 'rtl' {
  const first = LATIN_OR_ARABIC.exec(text)?.[0];
  if (!first) return fallback;
  return ARABIC.test(first) ? 'rtl' : 'ltr';
}

/**
 * Numbers joined by `-`, `/`, `:` or `.` (dates, times, ranges) are wrapped in left-to-right marks: without them the
 * PDF writer shows `2026-12-14` as `14-12-2026` inside a right-to-left line (found in the proof). Control characters
 * the font cannot draw are removed (a stray one would show as a box).
 */
export function prepareText(text: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n?/g, '\n');
  return cleaned.replace(/\d+(?:[-/:.]\d+)+/g, (m) => `${LRM}${m}${LRM}`);
}

let fontsReady = false;

/** The renderer used by the export (loads the library and the fonts on first use only). */
export const renderPdf: PdfRenderer = async (doc) => {
  const lib = await import('@react-pdf/renderer');
  const { Document, Page, Text, Font, renderToBuffer } = lib;
  const { createElement: h } = await import('react');
  if (!fontsReady) {
    const file = (name: string) => path.join(FONT_DIR, name);
    Font.register({
      family: 'PlexArabic',
      fonts: [
        { src: file(PDF_FONT_FILES[0]), fontWeight: 400 },
        { src: file(PDF_FONT_FILES[1]), fontWeight: 700 },
      ],
    });
    Font.register({
      family: 'PlexLatin',
      fonts: [
        { src: file(PDF_FONT_FILES[2]), fontWeight: 400 },
        { src: file(PDF_FONT_FILES[3]), fontWeight: 700 },
      ],
    });
    // No automatic hyphenation: it would split Arabic words and long identifiers.
    Font.registerHyphenationCallback((word) => [word]);
    fontsReady = true;
  }
  const pageDir = doc.language === 'ar' ? 'rtl' : 'ltr';
  const paragraph = (block: PdfBlock, index: number) => {
    const body = prepareText(block.text);
    const dir = directionOf(block.text, pageDir);
    const base: Style = {
      fontFamily: ['PlexArabic', 'PlexLatin'],
      direction: dir,
      textAlign: dir === 'rtl' ? 'right' : 'left',
    };
    const style: Style =
      block.kind === 'title'
        ? { ...base, fontSize: 18, fontWeight: 700, marginBottom: 10 }
        : block.kind === 'heading'
          ? { ...base, fontSize: 13, fontWeight: 700, marginTop: 12, marginBottom: 4 }
          : block.kind === 'meta'
            ? { ...base, fontSize: 9, color: '#555555', marginBottom: 4 }
            : { ...base, fontSize: 11, lineHeight: 1.5, marginBottom: 6 };
    return h(Text, { key: index, style: style as never, break: block.newPage }, body);
  };
  const titleDir = directionOf(doc.title, pageDir);
  const element = h(
    Document,
    { title: doc.title, language: doc.language },
    h(
      Page,
      { size: 'A4', style: { padding: 48, fontFamily: ['PlexArabic', 'PlexLatin'] } },
      // Direct children of the page: `break` is ignored inside a View.
      doc.titleInBlocks
        ? null
        : h(
            Text,
            {
              style: {
                fontFamily: ['PlexArabic', 'PlexLatin'],
                fontSize: 18,
                fontWeight: 700,
                marginBottom: 10,
                direction: titleDir,
                textAlign: titleDir === 'rtl' ? 'right' : 'left',
              },
            },
            prepareText(doc.title),
          ),
      ...doc.blocks.map(paragraph),
    ),
  );
  return new Uint8Array(await renderToBuffer(element));
};
