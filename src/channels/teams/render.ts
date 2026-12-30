/**
 * Microsoft Teams rendering (ADR-050). A Teams message knows bold, italics and links in Markdown, and a few HTML tags such as
 * `<br>`; headings, lists and single line breaks are not part of it. So headings become bold, bullets a "•", and each line
 * break a `<br>`. `<`, `>` and `&` of the text are escaped, so nobody's text can become a tag or a mention. Arabic lines that
 * start with a Latin word or a number get a right-to-left mark, as on Telegram.
 */
const RLM = '\u200F';
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;
const STRONG_LTR = /[A-Za-z\u00C0-\u024F]/u;

function startsLeftToRight(line: string): boolean {
  for (const ch of line) {
    if (ARABIC.test(ch)) return false;
    if (STRONG_LTR.test(ch)) return true;
  }
  return /\S/u.test(line);
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function toTeamsText(text: string, language: 'ar' | 'en'): string {
  return text
    .trim()
    .split('\n')
    .map((raw) => {
      const line = escape(raw.trimEnd())
        .replace(/^#{1,6}\s+(.+)$/u, (_m, title: string) => `**${title.replace(/\*\*/g, '')}**`)
        .replace(/^(\s*)[-*]\s+/u, '$1• ')
        .replace(/`([^`\n]+)`/g, '$1');
      return language === 'ar' && startsLeftToRight(line) ? `${RLM}${line}` : line;
    })
    .join('<br>');
}

/** What a person typed: the text without the marks that Teams adds. */
export function fromTeamsText(text: string): string {
  return text
    .replace(/<at>[^<]*<\/at>/gu, ' ')
    .replace(/&nbsp;|\u00A0/gu, ' ')
    .trim();
}
