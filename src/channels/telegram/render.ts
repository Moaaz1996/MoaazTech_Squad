/**
 * Telegram rendering (ADR-012, RULE-045): the app's small Markdown subset (headings, **bold**, `code`, [links](…),
 * "- " bullets) becomes Telegram HTML (parse_mode "HTML": only &, < and > need escaping, which is safer to get
 * right than MarkdownV2's 18 reserved characters). Messages are cut into parts of at most 4,096 characters on
 * paragraph, then line, then character boundaries. Arabic messages are kept right-to-left: Telegram picks each
 * paragraph's direction from its first strong character, so a line that starts with "@Finance", a number or a
 * link gets a right-to-left mark first.
 */
export const TELEGRAM_MAX_CHARS = 4_096;

const RLM = '\u200F';
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;
const STRONG_LTR = /[A-Za-z\u00C0-\u024F]/u;

export function escapeHtml(text: string): string {
  return text.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
}

function escapeAttribute(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}

/** First strong character of a line: 'ar', 'en' or null (digits, symbols only). */
function firstStrong(line: string): 'ar' | 'en' | null {
  for (const ch of line) {
    if (ARABIC.test(ch)) return 'ar';
    if (STRONG_LTR.test(ch)) return 'en';
  }
  return null;
}

/** Inline Markdown of one (already escaped) line → Telegram HTML. */
function inline(escaped: string): string {
  return escaped
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, url: string) => {
      // The URL was escaped with the line; attributes also need quotes escaped.
      return `<a href="${escapeAttribute(url.replace(/&amp;/g, '&'))}">${label}</a>`;
    })
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/__([^_\n]+)__/g, '<b>$1</b>');
}

/** Markdown subset → Telegram HTML, right-to-left safe for Arabic (`language` = the message language). */
export function toTelegramHtml(text: string, language: 'ar' | 'en'): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((raw) => {
      const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(raw);
      const bullet = /^(\s*)[-*]\s+(.*)$/.exec(raw);
      let line = heading
        ? `<b>${inline(escapeHtml((heading[1] ?? '').replace(/\*\*/g, '')))}</b>`
        : bullet
          ? `${bullet[1] ?? ''}• ${inline(escapeHtml(bullet[2] ?? ''))}`
          : inline(escapeHtml(raw));
      if (language === 'ar' && raw.trim() !== '' && firstStrong(raw) !== 'ar') line = `${RLM}${line}`;
      return line;
    })
    .join('\n');
}

/** Plain text (no tags) of a rendered part, for the parse-error fallback. */
export function htmlToPlain(html: string): string {
  return html
    .replace(/<a href="([^"]*)">([^<]*)<\/a>/g, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

function hardCut(text: string, max: number): string[] {
  const chars = Array.from(text);
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += max) out.push(chars.slice(i, i + max).join(''));
  return out;
}

/**
 * Renders and splits a message into Telegram parts of at most `max` characters each (rendered length, which is
 * never shorter than what Telegram counts after parsing the tags).
 */
export function renderParts(text: string, language: 'ar' | 'en', max = TELEGRAM_MAX_CHARS): string[] {
  const render = (t: string) => toTelegramHtml(t, language);
  const whole = render(text);
  if (whole.length <= max) return [whole];
  // Units: paragraphs, then lines of a paragraph that is too long, then a hard cut of a line that is too long.
  // The hard cut uses a quarter of the limit so escaping (&amp; is 5 characters for 1) can never overflow.
  const units: string[] = [];
  for (const paragraph of text.split(/\n{2,}/)) {
    if (render(paragraph).length <= max) {
      units.push(paragraph);
      continue;
    }
    for (const line of paragraph.split('\n')) {
      if (render(line).length <= max) units.push(line);
      else units.push(...hardCut(line, Math.floor(max / 6)));
    }
  }
  const parts: string[] = [];
  let current = '';
  for (const unit of units) {
    const candidate = current ? `${current}\n\n${unit}` : unit;
    if (render(candidate).length <= max) {
      current = candidate;
    } else {
      if (current) parts.push(render(current));
      current = unit;
    }
  }
  if (current) parts.push(render(current));
  return parts;
}
