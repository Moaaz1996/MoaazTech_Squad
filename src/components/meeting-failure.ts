/**
 * TD-055 (DEF-012): the reason a meeting failed, as a `meetings.failure_*` message key. `meeting.failureCode` is
 * a stable code (API MeetingDetail); codes without their own text use `failure_other` and show the code itself.
 */
export const MEETING_FAILURE_CODES = [
  'FILE_TOO_LARGE',
  'MEETING_LIMIT_REACHED',
  'FILE_UNREADABLE',
  'SPEECH_NOT_RECOGNISED',
  'PROCESSING_FAILED',
  'AI_BUSY',
  'AI_KEY_INVALID',
  'AI_OUT_OF_CREDIT',
  'AI_RATE_LIMITED',
  'AI_REQUEST_TOO_LARGE',
  'AI_REJECTED',
  'TOKEN_LIMIT_REACHED',
  'NO_SPEECH_CONNECTION',
  'AUDIO_MISSING',
] as const;

export type MeetingFailureKey = `failure_${(typeof MEETING_FAILURE_CODES)[number]}` | 'failure_other';

export function meetingFailureKey(code: string | null): MeetingFailureKey {
  return (MEETING_FAILURE_CODES as readonly string[]).includes(code ?? '')
    ? (`failure_${code}` as MeetingFailureKey)
    : 'failure_other';
}
