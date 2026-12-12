import { AudioUnreadableError, probeAudio } from '@/lib/audio/media';
import { AppError } from '@/lib/errors';
import type { SpeechGateway, SpeechOutcome } from '@/modules/ai';
import { logger } from '@/lib/logger';
import type { TransferNoticeService } from '@/modules/privacy';

import { buildArabicHint, isEchoOfHint, parseOwnerWords, type VocabularyAgent } from './vocabulary';

/**
 * Voice input (API-093; US-018, US-032; RULE-010, EC-024, EC-025): one clip of at most 5 minutes and 4 MB is
 * transcribed with the owner's speech connection and returned for editing. Nothing is stored and nothing is
 * sent anywhere: the owner confirms the text first (RULE-010).
 */
export const MAX_VOICE_SECONDS = 300;
export const MAX_VOICE_BYTES = 4 * 1024 * 1024;
/** Container rounding: a clip stopped at exactly 5:00 may read a fraction of a second longer. */
const DURATION_TOLERANCE_SECONDS = 2;

export interface TranscriptionApi {
  text: string;
  language: string | null;
  empty: boolean;
  durationSeconds: number;
}

/** Maps a speech-provider failure to the API error (shared with meeting transcription). */
export function speechError(outcome: Extract<SpeechOutcome, { ok: false }>): AppError {
  switch (outcome.code) {
    case 'AI_BUSY':
      return new AppError('AI_RATE_LIMITED', { retryAfterSeconds: outcome.retryAfterSeconds ?? 30 });
    case 'AI_KEY_INVALID':
      return new AppError('NO_SPEECH_CONNECTION', {
        detail: 'The speech connection key was rejected. Update it in AI settings.',
      });
    case 'AI_OUT_OF_CREDIT':
      return new AppError('NO_SPEECH_CONNECTION', {
        detail: 'The speech provider is out of credit. Add credit, then test the connection in AI settings.',
      });
    case 'SPEECH_NOT_SUPPORTED':
      return new AppError('NO_SPEECH_CONNECTION', {
        detail:
          'This provider does not offer speech-to-text. Add a Groq or OpenAI speech connection in AI settings.',
      });
    case 'AI_REJECTED':
      return new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'audio', message: 'The speech service could not read this audio.' }],
      });
    default:
      return new AppError('NO_SPEECH_CONNECTION');
  }
}

/** True when a transcript has no words (silence or noise, EC-024). */
export function isEmptyTranscript(text: string): boolean {
  return !/[\p{L}\p{N}]/u.test(text);
}

export class SpeechService {
  constructor(
    private readonly deps: {
      speech: SpeechGateway;
      notices: TransferNoticeService;
      /** CR-015 (RULE-084): the enabled agents, for the Arabic vocabulary hint. */
      agents?: { list(accountId: string, filter: { enabled: boolean }): Promise<VocabularyAgent[]> };
      /** CR-015: SPEECH_VOCABULARY_AR, the owner's recurring words (may be empty or unset). */
      ownerVocabulary?: string;
    },
  ) {}

  /** RULE-084: the Arabic hint, or null for any other language. Logs counts only, never the words. */
  private async hintFor(accountId: string, language: 'ar' | 'en' | null): Promise<string | null> {
    if (language !== 'ar') return null;
    let agents: VocabularyAgent[] = [];
    try {
      agents = (await this.deps.agents?.list(accountId, { enabled: true })) ?? [];
    } catch {
      logger.warn({ event: 'speech.vocabulary_agents_unavailable' }); // the hint still carries the fixed words
    }
    const ownerWords = parseOwnerWords(this.deps.ownerVocabulary);
    const hint = buildArabicHint({ ownerWords, agents });
    logger.info({
      event: 'speech.vocabulary_hint',
      entries: hint.entries,
      dropped: hint.dropped,
      ownerWords: ownerWords.length,
      estimatedTokens: hint.estimatedTokens,
    });
    return hint.text || null;
  }

  /** RULE-012: a speech connection, and its provider's data-transfer notice acknowledged. */
  async assertReady(accountId: string): Promise<void> {
    const provider = await this.deps.speech.provider(accountId);
    if (!provider) throw new AppError('NO_SPEECH_CONNECTION');
    await this.deps.notices.assertAcknowledged(accountId, provider);
  }

  async transcribeVoice(
    accountId: string,
    input: { audio: Uint8Array; mimeType: string; languageHint: 'ar' | 'en' | 'auto' },
  ): Promise<TranscriptionApi> {
    if (input.audio.byteLength > MAX_VOICE_BYTES) throw new AppError('PAYLOAD_TOO_LARGE');
    await this.assertReady(accountId);
    let duration: number;
    try {
      duration = (await probeAudio(input.audio)).durationSeconds;
    } catch (error) {
      if (!(error instanceof AudioUnreadableError)) throw error;
      throw new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'audio', message: 'Not a readable audio recording.' }],
      });
    }
    // RULE-010 / EC-025: at most 5 minutes.
    if (duration > MAX_VOICE_SECONDS + DURATION_TOLERANCE_SECONDS) {
      throw new AppError('VOICE_TOO_LONG', { detail: 'Max 5 minutes per voice message.' });
    }
    const language = input.languageHint === 'auto' ? null : input.languageHint;
    const prompt = await this.hintFor(accountId, language);
    const outcome = await this.deps.speech.transcribe({
      accountId,
      audio: input.audio,
      mimeType: input.mimeType,
      filename: input.mimeType.includes('mp4') ? 'voice.m4a' : 'voice.webm',
      language,
      prompt,
      jobKind: 'voice_input',
      durationSeconds: duration,
    });
    if (!outcome.ok) throw speechError(outcome);
    // EC-024: no speech recognised → nothing to edit or send.
    // EC-094: a silent clip must not come back as the hint words.
    if (isEmptyTranscript(outcome.text) || (prompt && isEchoOfHint(outcome.text, prompt))) {
      throw new AppError('SPEECH_NOT_RECOGNISED', { detail: 'Could not understand, please try again.' });
    }
    return {
      text: outcome.text,
      language: outcome.language,
      empty: false,
      durationSeconds: Math.round((outcome.durationSeconds ?? duration) * 10) / 10,
    };
  }
}
