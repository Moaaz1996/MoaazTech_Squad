import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { checkSignature, chunkText, cleanText, extractText, typeAllowed } from './extract';
import { decodeXml, MAX_UNZIPPED_BYTES } from './ooxml';

describe('RULE-011 file types and signatures', () => {
  it('US-019 TC-060 the extension must match an allowed type', () => {
    expect(typeAllowed('a.PDF', 'application/pdf')).toBe(true);
    expect(typeAllowed('photo.jpeg', 'image/jpeg')).toBe(true);
    expect(typeAllowed('setup.exe', 'application/pdf')).toBe(false);
    expect(typeAllowed('noext', 'text/plain')).toBe(false);
    expect(typeAllowed('a.gif', 'image/gif')).toBe(false);
  });

  it('US-019 TC-060 signatures are checked per type', () => {
    expect(checkSignature('jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0]))).toEqual({ ok: true });
    expect(checkSignature('png', new Uint8Array([0xff, 0xd8, 0xff, 0]))).toEqual({
      ok: false,
      reason: 'FILE_TYPE_NOT_ALLOWED',
    });
    expect(checkSignature('docx', strToU8('plain'))).toEqual({ ok: false, reason: 'FILE_TYPE_NOT_ALLOWED' });
    expect(checkSignature('text', new Uint8Array([0xc3, 0x28]))).toEqual({
      ok: false,
      reason: 'FILE_TYPE_NOT_ALLOWED',
    });
  });
});

describe('text extraction helpers', () => {
  it('decodes XML entities safely', () => {
    expect(decodeXml('a &amp; b &lt;c&gt; &#x41;&#66; &quot;&apos; &unknown; &#0;')).toBe(
      'a & b <c> AB "\' &unknown; &#0;',
    );
  });

  it('cleans control characters and blank lines', () => {
    expect(cleanText('a\r\nb\u0007\n\n\n\nc  \n')).toBe('a\nb\n\nc');
  });

  it('splits text into ~800-token chunks on paragraph boundaries', () => {
    const para = 'word '.repeat(300).trim();
    const chunks = chunkText([para, para, para].join('\n\n'), 2_000);
    expect(chunks).toHaveLength(3);
    expect(chunkText('x'.repeat(5_000), 2_000).map((c) => c.length)).toEqual([2_000, 2_000, 1_000]);
    expect(chunkText('a\n\nb')).toEqual(['a\n\nb']);
    expect(chunkText('   ')).toEqual([]);
  });

  it('US-019 EC-021 a ZIP that inflates past the cap is refused (ZIP bomb)', async () => {
    const big = new Uint8Array(MAX_UNZIPPED_BYTES + 1);
    const bomb = zipSync({ 'word/document.xml': big }, { level: 1 });
    expect(await extractText('docx', bomb)).toEqual({ kind: 'rejected', reason: 'FILE_TOO_LARGE' });
  });

  it('reads DOCX tabs, breaks and headers, and PPTX speaker notes', async () => {
    const docx = zipSync({
      'word/document.xml': strToU8(
        '<w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t><w:br/><w:t>C</w:t></w:r></w:p>',
      ),
      'word/header1.xml': strToU8('<w:p><w:r><w:t>Header</w:t></w:r></w:p>'),
    });
    const out = await extractText('docx', docx);
    expect(out).toEqual({ kind: 'text', text: 'A\tB\nC\n\nHeader', pageCount: null });
    const pptx = zipSync({
      'ppt/slides/slide1.xml': strToU8('<a:p><a:r><a:t>Title</a:t></a:r></a:p>'),
      'ppt/notesSlides/notesSlide1.xml': strToU8('<a:p><a:r><a:t>Speaker note</a:t></a:r></a:p>'),
    });
    expect(await extractText('pptx', pptx)).toEqual({
      kind: 'text',
      text: '[Slide 1]\nTitle\nSpeaker note',
      pageCount: 1,
    });
    expect(await extractText('pptx', zipSync({ 'x.xml': strToU8('<x/>') }))).toEqual({
      kind: 'rejected',
      reason: 'FILE_UNREADABLE',
    });
  });
});
