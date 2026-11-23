import { describe, expect, it } from 'vitest';

import { isEmptyTranscript, speechError } from './service';

describe('US-018 speech errors and empty transcripts (RULE-010, EC-024)', () => {
  it('maps every speech-provider failure to a stable API error', () => {
    expect(speechError({ ok: false, code: 'AI_BUSY', retryAfterSeconds: 12 })).toMatchObject({
      code: 'AI_RATE_LIMITED',
      retryAfterSeconds: 12,
    });
    expect(speechError({ ok: false, code: 'AI_BUSY' }).retryAfterSeconds).toBe(30);
    expect(speechError({ ok: false, code: 'AI_KEY_INVALID' }).detail).toMatch(/rejected/);
    expect(speechError({ ok: false, code: 'AI_OUT_OF_CREDIT' }).detail).toMatch(/credit/);
    expect(speechError({ ok: false, code: 'SPEECH_NOT_SUPPORTED' }).detail).toMatch(/Groq or OpenAI/);
    expect(speechError({ ok: false, code: 'AI_REJECTED' }).code).toBe('VALIDATION_FAILED');
    expect(speechError({ ok: false, code: 'NO_SPEECH_CONNECTION' }).code).toBe('NO_SPEECH_CONNECTION');
  });

  it('EC-024 punctuation or silence markers are not speech', () => {
    expect(isEmptyTranscript('')).toBe(true);
    expect(isEmptyTranscript(' ... ')).toBe(true);
    expect(isEmptyTranscript('مرحبا')).toBe(false);
    expect(isEmptyTranscript('42')).toBe(false);
  });
});
