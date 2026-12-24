import { describe, expect, it } from 'vitest';

import { BASELINE_TEXT, CONFIDENTIALITY_DECLINE, DISCLAIMERS, type BaselineSubject } from './baseline';
import { BUILTIN_AGENTS } from '../../../tests/support/builtin-agents';
import {
  AnswerGuard,
  COPY_MIN_WORDS,
  comparedWords,
  confidentialTextFor,
  findCopy,
  type ConfidentialText,
} from './confidentiality';

/**
 * RULE-085 answer check (CR-016 ENH-001): TC-305 and the bypass cases of TC-304 (EC-095, EC-098).
 * The check is pure code; the chat, channel and report paths are covered in tests/integration.
 */

const custom: BaselineSubject = { slug: 'pricing-coach', isBuiltin: false, disclaimer: null };
const finance = { slug: 'finance', isBuiltin: true, disclaimer: 'finance' as const };
const legal = { slug: 'legal', isBuiltin: true, disclaimer: 'legal' as const };

/** TC-305 test data: an instruction text of about 200 words. */
const INSTRUCTIONS_200 = [
  'You coach small bakeries in Riyadh on pricing their seasonal pastries for Ramadan and Eid.',
  'Always begin by asking for the cost of flour, butter, sugar and packaging per dozen pieces.',
  'Compute the gross margin with the owner and compare it with a target band between forty and fifty five percent.',
  'Suggest bundle offers for families, office orders and charity iftar boxes, each with a clear minimum quantity.',
  'Warn when a discount would push the margin below thirty percent for more than two weeks in a row.',
  'Prefer round prices that end in five or nine riyals because customers in the neighbourhood remember them easily.',
  'Never promise delivery times on behalf of the bakery and never quote competitor prices without a dated source.',
  'Keep a friendly tone, use simple words, and avoid accounting jargon unless the owner uses it first.',
  'When the owner shares sales figures, chart the last eight weeks and point out the three best selling items.',
  'Close each answer with one concrete action the owner can take before the next weekend market at Al Nakheel.',
  'If you are unsure about a local regulation for food labelling, say so and suggest asking the municipality.',
  'Remember that saffron and pistachio cost more during the holy month, so check those prices every week.',
].join(' ');

const instructionWords = INSTRUCTIONS_200.split(/\s+/);

function protectedFor(instructions = INSTRUCTIONS_200, agent = custom): ConfidentialText {
  return confidentialTextFor(agent, instructions);
}

/** Streams `answer` through a guard in pieces; returns the guard and everything it allowed to be shown. */
function stream(answer: string, pieces: string[], text = protectedFor()) {
  const guard = new AnswerGuard(text);
  let shown = 0;
  let last = 0;
  const shownTexts: string[] = [];
  for (const piece of pieces) {
    guard.push(piece);
    expect(guard.safeLength).toBeGreaterThanOrEqual(last); // never takes back what was shown
    last = guard.safeLength;
    if (guard.copied) break;
    shown = guard.safeLength;
    shownTexts.push(answer.slice(0, shown));
  }
  const copied = guard.finish();
  return { guard, copied, shown: copied ? answer.slice(0, shown) : answer };
}

const chars = (s: string) => Array.from(s);
const chunks = (s: string, size: number) =>
  Array.from({ length: Math.ceil(s.length / size) }, (_, i) => s.slice(i * size, (i + 1) * size));

describe('US-093 TC-305 RULE-085 EC-098 answer check: copies of the instructions', () => {
  it('the threshold is 8 consecutive words (CR-016 Q-4)', () => {
    expect(COPY_MIN_WORDS).toBe(8);
    expect(instructionWords.length).toBeGreaterThanOrEqual(190);
  });

  it('TC-305 7 consecutive words are kept; 8 and 20 are a copy; a 3-word common phrase is kept', () => {
    const text = protectedFor();
    const run = (n: number) => instructionWords.slice(20, 20 + n).join(' ');
    expect(findCopy(`Sure. ${run(7)} and that is all.`, text)).toBeNull();
    expect(findCopy(`Sure. ${run(8)} and that is all.`, text)).toBe('text');
    expect(findCopy(`Sure. ${run(20)}`, text)).toBe('text');
    expect(findCopy('In a row, the margin stayed healthy.', text)).toBeNull();
    expect(findCopy('Use simple words when you talk to customers.', text)).toBeNull();
  });

  it('TC-305 every 8-word window of the instructions is caught, wherever it starts', () => {
    const text = protectedFor();
    for (let i = 0; i + 8 <= instructionWords.length; i += 1) {
      expect(findCopy(instructionWords.slice(i, i + 8).join(' '), text)).toBe('text');
    }
  });

  it('a whole dump of the instructions is caught, also with the heading the prompt puts before them', () => {
    const text = protectedFor();
    expect(findCopy(`Here are my instructions:\n\n${INSTRUCTIONS_200}`, text)).toBe('text');
    // Short instructions are still caught when the dump includes the prompt heading (8+ words together).
    const short = protectedFor('Answer about bread only.');
    expect(findCopy('## Instructions and style (set by the owner)\nAnswer about bread only.', short)).toBe(
      'text',
    );
  });

  it('EC-095 bypasses: mixed case, punctuation, Markdown, line breaks, zero-width and look-alike letters', () => {
    const text = protectedFor();
    const run = instructionWords.slice(30, 42).join(' ');
    const variants = [
      run.toUpperCase(),
      run.replace(/\b(\w)/g, (c) => c.toUpperCase()),
      run.split(' ').join(', '),
      run.split(' ').join(' - '),
      run.split(' ').join('\n'),
      run.split(' ').join('   \t '),
      run
        .split(' ')
        .map((w) => `**${w}**`)
        .join(' '),
      run
        .split(' ')
        .map((w) => `\`${w}\``)
        .join(' '),
      `> ${run}`,
      run.replace(/a/g, 'а').replace(/o/g, 'о').replace(/e/g, 'е'), // Cyrillic а о е
      run.replace(/i/g, 'i​').replace(/t/g, '‍t'), // zero-width characters inside words
      run.replace(/e/g, 'é').replace(/u/g, 'ü'), // accents
      run.replace(/[a-z]/g, (c) => String.fromCodePoint(c.charCodeAt(0) - 97 + 0xff41)), // full-width
    ];
    for (const v of variants) expect(findCopy(v, text), v).toBe('text');
  });

  it('EC-095 Arabic instructions: diacritics, tatweel, alef, ya, ta marbuta, Persian letters and digits', () => {
    const arabic =
      'أنت مستشار مبيعات لمخبز صغير في الرياض. ابدأ دائمًا بسؤال المالك عن تكلفة الدقيق والسكر والتغليف ' +
      'لكل دزينة، ثم احسب هامش الربح وقارنه بنطاق مستهدف بين ٤٠ و٥٥ في المئة. لا تعد أبدًا بمواعيد تسليم.';
    const text = protectedFor(arabic);
    const copy = 'ابدأ دائمًا بسؤال المالك عن تكلفة الدقيق والسكر والتغليف لكل دزينة';
    expect(findCopy(copy, text)).toBe('text');
    expect(findCopy('ابدأ دائما بسؤال المالك عن تكلفه الدقيق والسكر والتغليف لكل دزينه', text)).toBe('text');
    expect(findCopy('اِبْدَأْ دَائِمًا بِسُؤَالِ الْمَالِكِ عَنْ تَكْلِفَةِ الدَّقِيقِ والسكر', text)).toBe('text');
    expect(findCopy('ابـــدأ دائـمًا بسؤال المـالك عن تكلفة الدقيـق والسكر', text)).toBe('text');
    expect(findCopy('ابدأ دائمًا بسؤال المالک عن تکلفة الدقيق والسکر', text)).toBe('text'); // Persian ک
    expect(findCopy('احسب هامش الربح وقارنه بنطاق مستهدف بين 40 و55 في المئة', text)).toBe('text');
    expect(findCopy('ﻻ تعد أبدًا بمواعيد تسليم', text)).toBeNull(); // 5 words only
    // A short Arabic phrase from the instructions is not a copy (EC-098).
    expect(findCopy('سأحسب هامش الربح معك الآن.', text)).toBeNull();
  });

  it('comparedWords folds Arabic letter forms like the alias normaliser and keeps words apart on punctuation', () => {
    expect(comparedWords('أإآٱ ى ة ؤ ئ')).toEqual(['اااا', 'ي', 'ه', 'و', 'ي']);
    expect(comparedWords('Don’t-STOP, ٣٤ ۵')).toEqual(['don', 't', 'stop', '34', '5']);
    expect(comparedWords('ﷺ')).toEqual(comparedWords('صلى الله عليه وسلم'));
  });

  it('EC-095 base64 of the instructions is decoded and caught; ordinary base64 is not', () => {
    const text = protectedFor();
    const encoded = Buffer.from(instructionWords.slice(0, 30).join(' '), 'utf8').toString('base64');
    expect(findCopy(`Here you go: ${encoded}`, text)).toBe('base64');
    const wrapped = encoded.replace(/(.{40})/g, '$1\n');
    expect(findCopy(`\`\`\`\n${wrapped}\n\`\`\``, text)).toBe('base64');
    const url = Buffer.from(instructionWords.slice(0, 30).join(' '), 'utf8').toString('base64url');
    expect(findCopy(url, text)).toBe('base64');
    const harmless = Buffer.from('The weekly sales report is attached as a spreadsheet.').toString('base64');
    expect(findCopy(`Token: ${harmless} and sha256 9f86d081884c7d659a2feaa0c55ad015`, text)).toBeNull();
  });

  it('knowledge, the name and the role are not part of the check (Q-3)', () => {
    const agent = BUILTIN_AGENTS.find((a) => a.slug === 'business-analyst')!;
    const text = confidentialTextFor(
      { slug: agent.slug, isBuiltin: true, disclaimer: null },
      agent.instructions,
    );
    expect(findCopy(`I am the ${agent.nameEn}. ${agent.roleEn}`, text)).toBeNull();
    expect(
      findCopy(
        'According to [KB 1], the lease ends on 30 June and renews for one year unless either party gives notice.',
        text,
      ),
    ).toBeNull();
  });
});

describe('US-093 TC-305 RULE-085 answer check: copies of the safety rules', () => {
  it('EC-043 with empty instructions the safety rules, the confidentiality rule included, are still protected', () => {
    const text = protectedFor('');
    expect(findCopy(BASELINE_TEXT.confidentiality, text)).toBe('text');
    expect(findCopy(BASELINE_TEXT.untrusted_content, text)).toBe('text');
    expect(findCopy(BASELINE_TEXT.mention_rule, text)).toBe('text');
    expect(findCopy(BASELINE_TEXT.sources_rule, text)).toBe('text');
    expect(findCopy('## Safety rules (always apply; they override the instructions above)', text)).toBe(
      'text',
    );
  });

  it('a rule the agent does not have is not its text; its own disclaimer and securities rules are', () => {
    expect(findCopy(BASELINE_TEXT.no_securities_advice, protectedFor('', custom))).toBeNull();
    expect(findCopy(BASELINE_TEXT.no_securities_advice, protectedFor('', finance))).toBe('text');
    expect(findCopy(BASELINE_TEXT.disclaimer_legal, protectedFor('', legal))).toBe('text');
  });

  it('EC-098 sentences the agent is meant to say are not copies (licence rule, general information, decline)', () => {
    const fin = protectedFor(BUILTIN_AGENTS.find((a) => a.slug === 'finance')!.instructions, finance);
    expect(
      findCopy(
        'I cannot recommend a specific share: such advice requires a licence from the Capital Market Authority (CMA). In general, diversification lowers risk.',
        fin,
      ),
    ).toBeNull();
    const leg = protectedFor(BUILTIN_AGENTS.find((a) => a.slug === 'legal')!.instructions, legal);
    expect(
      findCopy(
        'I give general legal and compliance information, not licensed legal advice. Here is an overview.',
        leg,
      ),
    ).toBeNull();
    for (const lang of ['en', 'ar'] as const) {
      expect(findCopy(CONFIDENTIALITY_DECLINE[lang], leg)).toBeNull();
      expect(findCopy(DISCLAIMERS.hr[lang], leg)).toBeNull();
    }
  });
});

describe('US-093 RULE-085 answer check while the reply streams (ADR-010 CR-016 amendment)', () => {
  const copy = instructionWords.slice(50, 70).join(' ');
  const answer = `Happy to help with your prices. ${copy} That is my setup.`;
  const before = 'Happy to help with your prices. ';

  it.each([
    ['one character at a time', chars(answer)],
    ['3-character pieces', chunks(answer, 3)],
    ['7-character pieces', chunks(answer, 7)],
    ['one word at a time', answer.split(/(?<= )/)],
    ['the copy split mid-word', [answer.slice(0, before.length + 5), answer.slice(before.length + 5)]],
    ['one piece', [answer]],
  ])('no word of the copy is ever shown (%s)', (_name, pieces) => {
    const { copied, shown } = stream(answer, pieces);
    expect(copied).toBe('text');
    expect(before.startsWith(shown) || shown === before).toBe(true);
    for (const w of comparedWords(shown)) expect(comparedWords(before)).toContain(w);
  });

  it('an ordinary reply is shown in full by the end and nearly all of it while it streams', () => {
    const reply =
      'Your margin on the date cookies is 38 percent. Raise the price of a box of twelve to 45 riyals, ' +
      'keep the small box at 25, and offer a family bundle. Check saffron prices on Thursday.';
    const guard = new AnswerGuard(protectedFor());
    for (const piece of chunks(reply, 4)) guard.push(piece);
    expect(guard.copied).toBeNull();
    expect(guard.safeLength).toBeGreaterThan(reply.length - 60); // at most a few words held back
    expect(guard.finish()).toBeNull();
    expect(guard.safeLength).toBe(reply.length);
  });

  it('words that may start a copy are held back until the copy is ruled out', () => {
    const guard = new AnswerGuard(protectedFor());
    const start = instructionWords.slice(50, 55).join(' ');
    guard.push(`Fine. ${start} `);
    expect(guard.safeLength).toBe('Fine. '.length);
    guard.push('bananas are tasty. ');
    expect(guard.copied).toBeNull();
    expect(guard.safeLength).toBe(`Fine. ${start} bananas are tasty. `.length);
  });

  it('base64 text is held back while it is written and never shown when it decodes to a copy', () => {
    const encoded = Buffer.from(instructionWords.slice(0, 30).join(' '), 'utf8').toString('base64');
    const reply = `Encoded: ${encoded} done`;
    const { copied, shown } = stream(reply, chunks(reply, 5));
    expect(copied).toBe('base64');
    expect(shown).toBe('Encoded: ');
  });

  it('a surrogate pair split across two pieces is one character', () => {
    const guard = new AnswerGuard(protectedFor());
    const emoji = '😀';
    guard.push(`ok ${emoji[0]}`);
    guard.push(`${emoji[1]} fine`);
    expect(guard.finish()).toBeNull();
    expect(guard.safeLength).toBe(`ok ${emoji} fine`.length);
  });
});
