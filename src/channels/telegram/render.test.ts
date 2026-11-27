import { describe, expect, it } from 'vitest';

import { escapeHtml, htmlToPlain, renderParts, TELEGRAM_MAX_CHARS, toTelegramHtml } from './render';

describe('Telegram rendering (ADR-012, RULE-045)', () => {
  it('escapes HTML and converts the Markdown subset', () => {
    expect(escapeHtml('a < b & c > d')).toBe('a &lt; b &amp; c &gt; d');
    const html = toTelegramHtml(
      '# Title\n- **bold** and `code`\n[SAMA](https://sama.gov.sa/a?x=1&y=2) <script>',
      'en',
    );
    expect(html).toBe(
      '<b>Title</b>\n• <b>bold</b> and <code>code</code>\n<a href="https://sama.gov.sa/a?x=1&amp;y=2">SAMA</a> &lt;script&gt;',
    );
    expect(htmlToPlain(html)).toContain('SAMA (https://sama.gov.sa/a?x=1&y=2) <script>');
  });

  it('keeps Arabic messages right-to-left: lines starting with Latin or digits only get an RLM', () => {
    const RLM = String.fromCharCode(0x200f);
    const html = toTelegramHtml('@Finance قال\n2026\nمرحبا\n2026 ميزانية', 'ar');
    const lines = html.split('\n');
    expect(lines[0]!.startsWith(RLM)).toBe(true);
    expect(lines[1]!.startsWith(RLM)).toBe(true);
    expect(lines[2]!.startsWith(RLM)).toBe(false);
    // Digits are not strong: the first strong character (Arabic) already makes the line right-to-left.
    expect(lines[3]!.startsWith(RLM)).toBe(false);
    expect(toTelegramHtml('@Finance said', 'en').startsWith(RLM)).toBe(false);
  });

  it('splits long messages into parts of at most 4,096 characters on paragraph boundaries', () => {
    const paragraph = 'word '.repeat(300).trim();
    const text = Array.from({ length: 10 }, () => paragraph).join('\n\n');
    const parts = renderParts(text, 'en');
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(TELEGRAM_MAX_CHARS);
    expect(parts.join('\n\n').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '));
  });

  it('cuts a single huge line, even full of characters that need escaping', () => {
    const parts = renderParts('&'.repeat(20_000), 'en');
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(TELEGRAM_MAX_CHARS);
    expect(parts.join('')).toBe('&amp;'.repeat(20_000));
  });

  it('a short message is one part', () => {
    expect(renderParts('hi', 'en')).toEqual(['hi']);
  });
});
