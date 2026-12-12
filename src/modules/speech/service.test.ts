import { describe, expect, it, vi } from 'vitest';

import { logger } from '@/lib/logger';
import type { SpeechGateway, SpeechOutcome } from '@/modules/ai';
import type { TransferNoticeService } from '@/modules/privacy';

import { wavBytes } from '../../../tests/support/audio';
import { SpeechService, isEmptyTranscript, speechError } from './service';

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

describe('US-018 TC-297 TC-298 TC-301 RULE-083 RULE-084 EC-094 voice service with a recording fake provider', () => {
  const agents = [
    { nameEn: 'Business Analyst', nameAr: 'محلل الأعمال', roleAr: 'محلل أعمال أول: x', aliases: ['BA'] },
  ];
  function setup(reply: (prompt: string | null) => string, ownerVocabulary = 'ساما، API') {
    const requests: { language?: string | null; prompt?: string | null }[] = [];
    const speech = {
      provider: async () => 'groq',
      transcribe: async (request: {
        language?: string | null;
        prompt?: string | null;
      }): Promise<SpeechOutcome> => {
        requests.push(request);
        return { ok: true, text: reply(request.prompt ?? null), language: null, durationSeconds: 3 };
      },
    } as unknown as SpeechGateway;
    const notices = { assertAcknowledged: async () => undefined } as unknown as TransferNoticeService;
    const service = new SpeechService({
      speech,
      notices,
      agents: { list: async () => agents },
      ownerVocabulary,
    });
    return { service, requests };
  }
  const clip = wavBytes(2);

  it('TC-297 sends ar or en; auto sends no language', async () => {
    const { service, requests } = setup(() => 'نص');
    for (const hint of ['ar', 'en', 'auto'] as const) {
      await service.transcribeVoice('a', { audio: clip, mimeType: 'audio/wav', languageHint: hint });
    }
    expect(requests.map((r) => r.language)).toEqual(['ar', 'en', null]);
  });

  it('TC-298 Arabic gets the hint with the owner words; English and auto get none', async () => {
    const { service, requests } = setup(() => 'نص');
    for (const hint of ['ar', 'en', 'auto'] as const) {
      await service.transcribeVoice('a', { audio: clip, mimeType: 'audio/wav', languageHint: hint });
    }
    expect(requests[0]?.prompt).toBe(
      'فريق معاذ، MoaazTech Squad، ساما، API، محلل الأعمال، محلل أعمال أول، Business Analyst، BA',
    );
    expect(requests[1]?.prompt).toBeNull();
    expect(requests[2]?.prompt).toBeNull();
  });

  it('TC-298 an empty owner word list is fine', async () => {
    const { service, requests } = setup(() => 'نص', '');
    await service.transcribeVoice('a', { audio: clip, mimeType: 'audio/wav', languageHint: 'ar' });
    expect(requests[0]?.prompt?.startsWith('فريق معاذ، MoaazTech Squad، محلل الأعمال')).toBe(true);
  });

  it('TC-298 logs counts only, never the words or the transcript', async () => {
    const info = vi.spyOn(logger, 'info');
    const { service } = setup(() => 'سر النص المنقول');
    await service.transcribeVoice('a', { audio: clip, mimeType: 'audio/wav', languageHint: 'ar' });
    const logged = JSON.stringify(info.mock.calls);
    expect(logged).toContain('speech.vocabulary_hint');
    expect(logged).not.toContain('ساما');
    expect(logged).not.toContain('MoaazTech');
    expect(logged).not.toContain('سر النص');
    info.mockRestore();
  });

  it('TC-301 a transcript that is only the echoed hint is "not recognised"; real speech is kept', async () => {
    const echo = setup((prompt) => prompt ?? '');
    await expect(
      echo.service.transcribeVoice('a', { audio: clip, mimeType: 'audio/wav', languageHint: 'ar' }),
    ).rejects.toMatchObject({ code: 'SPEECH_NOT_RECOGNISED' });
    const real = setup(() => 'ناقشنا الميزانية مع ساما');
    await expect(
      real.service.transcribeVoice('a', { audio: clip, mimeType: 'audio/wav', languageHint: 'ar' }),
    ).resolves.toMatchObject({ text: 'ناقشنا الميزانية مع ساما' });
  });
});
