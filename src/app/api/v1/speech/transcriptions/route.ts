import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { AppError } from '@/lib/errors';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { MAX_VOICE_BYTES } from '@/modules/speech';

// API-093 (US-018, US-032; RULE-010, EC-024, EC-025): transcript of one voice clip, for editing; nothing is
// stored or sent.
export const dynamic = 'force-dynamic';

/** Multipart framing around the audio. */
const FORM_OVERHEAD_BYTES = 16 * 1024;

export const POST = withApi('POST /api/v1/speech/transcriptions', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'transcribe', rule: RATE_LIMITS.transcribe },
  });
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_VOICE_BYTES + FORM_OVERHEAD_BYTES) throw new AppError('PAYLOAD_TOO_LARGE');
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data')) {
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: [{ field: 'audio', message: 'Send multipart form data.' }],
    });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: [{ field: 'audio', message: 'Unreadable form data.' }],
    });
  }
  const audio = form.get('audio');
  if (!(audio instanceof Blob) || audio.size === 0) {
    throw new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: 'audio', message: 'Required.' }] });
  }
  if (audio.size > MAX_VOICE_BYTES) throw new AppError('PAYLOAD_TOO_LARGE');
  const hint = form.get('languageHint');
  const languageHint = hint === 'ar' || hint === 'en' ? hint : 'auto';
  const result = await container().speech.transcribeVoice(user.accountId, {
    audio: new Uint8Array(await audio.arrayBuffer()),
    mimeType: audio.type || 'audio/webm',
    languageHint,
  });
  return jsonResponse(result);
});
