import { describe, expect, it } from 'vitest';

import { mp3Bytes, wavBytes, webmOpusBytes } from '../../../tests/support/audio';
import { AudioUnreadableError, probeAudio, splitAudio, type AudioPiece } from './media';

const FIVE_MIN = { maxSeconds: 300, maxBytes: 20 * 1024 * 1024, maxPieces: 36 };

async function split(bytes: Uint8Array, options = FIVE_MIN) {
  const pieces: AudioPiece[] = [];
  const result = await splitAudio(bytes, options, async (p) => {
    pieces.push(p);
  });
  return { ...result, pieces };
}

describe('audio probe and split without ffmpeg (ADR-008, RULE-034, RULE-071)', () => {
  it('reads the duration of WAV, MP3 and WebM/Opus files', async () => {
    expect((await probeAudio(wavBytes(12))).durationSeconds).toBeCloseTo(12, 1);
    const mp3 = await probeAudio(mp3Bytes(10));
    expect(mp3.codec).toBe('mp3');
    expect(mp3.durationSeconds).toBeCloseTo(10, 0);
    const webm = await probeAudio(await webmOpusBytes(4));
    expect(webm.codec).toBe('opus');
    expect(webm.durationSeconds).toBeCloseTo(4, 0);
  });

  it('refuses bytes that are not audio', async () => {
    await expect(probeAudio(new TextEncoder().encode('not audio at all'))).rejects.toBeInstanceOf(
      AudioUnreadableError,
    );
    await expect(split(new Uint8Array(64))).rejects.toBeInstanceOf(AudioUnreadableError);
  });

  it('US-038 TC-124 a 3-hour file splits into 36 five-minute pieces; 3.5 hours is too long', async () => {
    const three = await split(wavBytes(3 * 3600, { rate: 100 }));
    expect(three.pieces).toHaveLength(36);
    // Pieces end on a packet boundary (here 25.6 s packets of a 100 Hz fixture; ~20 ms in real recordings).
    expect(three.pieces.every((p) => p.durationSeconds <= 300 + 25.6 && p.mimeType === 'audio/wav')).toBe(
      true,
    );
    expect(three.durationSeconds).toBeCloseTo(10_800, 0);
    // Each piece is itself a readable file.
    expect((await probeAudio(three.pieces[0]!.bytes)).durationSeconds).toBeGreaterThan(290);
    expect((await probeAudio(wavBytes(3.5 * 3600, { rate: 100 }))).durationSeconds).toBeCloseTo(12_600, 0);
    // The 3-hour limit is the caller's check on the probed duration; the split itself never exceeds 36 pieces.
    expect((await split(wavBytes(3.5 * 3600, { rate: 100 }))).pieces.length).toBeLessThanOrEqual(36);
    const capped = await split(wavBytes(40), { maxSeconds: 1, maxBytes: 10_000_000, maxPieces: 2 });
    expect(capped.pieces).toHaveLength(2);
  });

  it('MP3 and Opus pieces are copied into MP3 and WebM files; high bitrates give shorter pieces', async () => {
    const mp3 = await split(mp3Bytes(25), { maxSeconds: 10, maxBytes: 10_000_000, maxPieces: 36 });
    expect(mp3.pieces).toHaveLength(3);
    expect(mp3.pieces[0]!.mimeType).toBe('audio/mpeg');
    expect((await probeAudio(mp3.pieces[0]!.bytes)).durationSeconds).toBeCloseTo(10, 0);
    const opus = await split(await webmOpusBytes(7), { maxSeconds: 3, maxBytes: 10_000_000, maxPieces: 36 });
    expect(opus.pieces).toHaveLength(3);
    expect(opus.pieces[0]!.mimeType).toBe('audio/webm');
    // 8 kB/s WAV with a 20 kB limit → pieces of 2 seconds.
    const dense = await split(wavBytes(9), { maxSeconds: 300, maxBytes: 20_000, maxPieces: 36 });
    expect(dense.pieces.length).toBeGreaterThanOrEqual(4);
  });

  it('passes a storage failure in the callback on unchanged (so the job can retry)', async () => {
    const boom = new Error('STORAGE_PUT_FAILED_503');
    await expect(
      splitAudio(wavBytes(2), FIVE_MIN, async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
  });
});
