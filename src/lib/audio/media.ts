import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  Input,
  Mp3OutputFormat,
  Mp4OutputFormat,
  Output,
  WavOutputFormat,
  WebMOutputFormat,
  type AudioCodec,
  type OutputFormat,
} from 'mediabunny';

/**
 * Audio container handling without ffmpeg (ADR-008 spike outcome, DEV-55): reading the duration of an audio
 * file and splitting it into chunks by copying its encoded packets (no decoding or re-encoding), in plain
 * TypeScript that runs in a Vercel function and in CI. Supported containers: MP3, M4A/MP4, WAV, OGG, WebM;
 * codecs MP3, AAC, Opus, Vorbis and PCM.
 */
export interface AudioInfo {
  durationSeconds: number;
  codec: AudioCodec;
  /** Container format name as read (e.g. "WebM", "MP3", "WAVE"). */
  format: string;
}

export class AudioUnreadableError extends Error {
  constructor() {
    super('AUDIO_UNREADABLE');
    this.name = 'AudioUnreadableError';
  }
}

function openInput(bytes: Uint8Array): Input {
  return new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) });
}

/** Duration and codec of an audio file; throws {@link AudioUnreadableError} for anything else. */
export async function probeAudio(bytes: Uint8Array): Promise<AudioInfo> {
  const input = openInput(bytes);
  try {
    const format = await input.getFormat();
    const track = await input.getPrimaryAudioTrack();
    if (!track?.codec) throw new AudioUnreadableError();
    const durationSeconds = await input.computeDuration();
    if (!Number.isFinite(durationSeconds) || durationSeconds < 0) throw new AudioUnreadableError();
    return { durationSeconds, codec: track.codec, format: format.name };
  } catch (error) {
    if (error instanceof AudioUnreadableError) throw error;
    throw new AudioUnreadableError();
  } finally {
    input.dispose();
  }
}

/** Output container for copied packets of a codec, with its file extension and media type. */
function outputFor(codec: AudioCodec): { format: () => OutputFormat; ext: string; mimeType: string } | null {
  if (codec === 'mp3') return { format: () => new Mp3OutputFormat(), ext: 'mp3', mimeType: 'audio/mpeg' };
  if (codec === 'aac') return { format: () => new Mp4OutputFormat(), ext: 'm4a', mimeType: 'audio/mp4' };
  if (codec === 'opus' || codec === 'vorbis') {
    // WebM keeps Opus/Vorbis packets whether or not the source carried a codec header.
    return { format: () => new WebMOutputFormat(), ext: 'webm', mimeType: 'audio/webm' };
  }
  if (codec.startsWith('pcm-') || codec === 'ulaw' || codec === 'alaw') {
    return { format: () => new WavOutputFormat(), ext: 'wav', mimeType: 'audio/wav' };
  }
  return null;
}

export interface AudioPiece {
  seq: number;
  bytes: Uint8Array;
  durationSeconds: number;
  mimeType: string;
  ext: string;
}

export interface SplitOptions {
  /** Longest piece (ADR-008: 5 minutes). */
  maxSeconds: number;
  /** Largest piece in bytes (the speech provider's upload limit, with margin). */
  maxBytes: number;
  /** Most pieces allowed (36 × 5 minutes = 3 hours, RULE-034). */
  maxPieces: number;
}

/**
 * Splits an audio file into pieces of at most `maxSeconds` (shorter for high-bitrate files so each piece
 * stays under `maxBytes`), by copying encoded packets into a container that fits the codec. Calls
 * `onPiece` for each piece as it is finished, so the caller can store it before the next one is built.
 */
export async function splitAudio(
  bytes: Uint8Array,
  options: SplitOptions,
  onPiece: (piece: AudioPiece) => Promise<void>,
): Promise<{ pieces: number; durationSeconds: number }> {
  const input = openInput(bytes);
  let callbackError: unknown = null;
  try {
    const track = await input.getPrimaryAudioTrack().catch(() => null);
    if (!track?.codec) throw new AudioUnreadableError();
    const target = outputFor(track.codec);
    const config = await track.getDecoderConfig();
    if (!target || !config) throw new AudioUnreadableError();
    const duration = await input.computeDuration();
    const bytesPerSecond = duration > 0 ? bytes.byteLength / duration : bytes.byteLength;
    const bySize = Math.floor(options.maxBytes / Math.max(bytesPerSecond, 1));
    const pieceSeconds = Math.max(
      Math.min(options.maxSeconds, bySize),
      Math.ceil(duration / options.maxPieces),
      1,
    );

    let seq = -1;
    let start = 0;
    let last = 0;
    let output: Output<OutputFormat, BufferTarget> | null = null;
    let source: EncodedAudioPacketSource | null = null;
    let firstPacket = true;
    const close = async () => {
      if (!output || !source) return;
      source.close();
      await output.finalize();
      const buffer = output.target.buffer;
      if (buffer) {
        try {
          await onPiece({
            seq,
            bytes: new Uint8Array(buffer),
            durationSeconds: Math.max(last - start, 0),
            mimeType: target.mimeType,
            ext: target.ext,
          });
        } catch (error) {
          // The caller's own failure (e.g. storage): passed on unchanged so it can be retried.
          callbackError = error ?? new Error('PIECE_FAILED');
          throw callbackError;
        }
      }
      output = null;
      source = null;
    };
    const sink = new EncodedPacketSink(track);
    for await (const packet of sink.packets()) {
      if (!output || packet.timestamp - start >= pieceSeconds) {
        await close();
        seq += 1;
        if (seq >= options.maxPieces) throw new AudioTooLongError();
        start = packet.timestamp;
        output = new Output({ format: target.format(), target: new BufferTarget() });
        source = new EncodedAudioPacketSource(track.codec);
        output.addAudioTrack(source);
        await output.start();
        firstPacket = true;
      }
      await (source as unknown as EncodedAudioPacketSource).add(
        packet.clone({ timestamp: Math.max(packet.timestamp - start, 0) }),
        firstPacket ? { decoderConfig: config } : undefined,
      );
      firstPacket = false;
      last = packet.timestamp + packet.duration;
    }
    await close();
    return { pieces: seq + 1, durationSeconds: duration };
  } catch (error) {
    if (callbackError !== null && error === callbackError) throw error;
    if (error instanceof AudioTooLongError || error instanceof AudioUnreadableError) throw error;
    throw new AudioUnreadableError();
  } finally {
    input.dispose();
  }
}

/** The sound from `from` to `to` seconds as a file of its own, by copying its packets (DEF-056); null when there is none. */
export async function cutAudio(
  bytes: Uint8Array,
  from: number,
  to: number,
): Promise<{ bytes: Uint8Array; mimeType: string; ext: string } | null> {
  const input = openInput(bytes);
  try {
    const track = await input.getPrimaryAudioTrack();
    const target = track?.codec ? outputFor(track.codec) : null;
    const config = await track?.getDecoderConfig();
    if (!track?.codec || !target || !config) return null;
    const output = new Output({ format: target.format(), target: new BufferTarget() });
    const source = new EncodedAudioPacketSource(track.codec);
    output.addAudioTrack(source);
    await output.start();
    let start: number | null = null;
    for await (const packet of new EncodedPacketSink(track).packets()) {
      if (packet.timestamp < from) continue;
      if (packet.timestamp >= to) break;
      const first = start === null;
      start ??= packet.timestamp;
      await source.add(
        packet.clone({ timestamp: packet.timestamp - start }),
        first ? { decoderConfig: config } : undefined,
      );
    }
    if (start === null) {
      await output.cancel();
      return null;
    }
    source.close();
    await output.finalize();
    const buffer = output.target.buffer;
    return buffer ? { bytes: new Uint8Array(buffer), mimeType: target.mimeType, ext: target.ext } : null;
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}

export class AudioTooLongError extends Error {
  constructor() {
    super('AUDIO_TOO_LONG');
    this.name = 'AudioTooLongError';
  }
}
