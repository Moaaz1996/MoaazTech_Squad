import { BufferTarget, EncodedAudioPacketSource, EncodedPacket, Output, WebMOutputFormat } from 'mediabunny';

/**
 * Small generated audio fixtures (no binary files in the repository). Long durations use a very low sample
 * rate so a "3.5-hour" WAV stays around 1 MB.
 */

/** 8-bit mono PCM WAV. `silent` writes the mid value only (the fake speech service hears nothing). */
export function wavBytes(seconds: number, options: { rate?: number; silent?: boolean } = {}): Uint8Array {
  const rate = options.rate ?? 8000;
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write('data', 36);
  b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = options.silent ? 128 : 128 + Math.round(60 * Math.sin(i / 3));
  return new Uint8Array(b);
}

/** MPEG-1 Layer III, 128 kbit/s, 44.1 kHz, mono frames with an empty body (valid silence frames). */
export function mp3Bytes(seconds: number): Uint8Array {
  const frameSize = 417; // 144 * 128000 / 44100
  const frames = Math.ceil((seconds * 44100) / 1152);
  const out = Buffer.alloc(frames * frameSize);
  for (let f = 0; f < frames; f++) {
    const o = f * frameSize;
    out[o] = 0xff;
    out[o + 1] = 0xfb; // MPEG-1, Layer III, no CRC
    out[o + 2] = 0x90; // 128 kbit/s, 44.1 kHz, no padding
    out[o + 3] = 0xc4; // mono
  }
  return new Uint8Array(out);
}

/** WebM with Opus-like packets of 20 ms (the container as a browser MediaRecorder writes it). */
export async function webmOpusBytes(seconds: number): Promise<Uint8Array> {
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const source = new EncodedAudioPacketSource('opus');
  output.addAudioTrack(source);
  await output.start();
  const packets = Math.round(seconds / 0.02);
  for (let i = 0; i < packets; i++) {
    const packet = new EncodedPacket(new Uint8Array([0xf8, 0xff, 0xfe, i % 256]), 'key', i * 0.02, 0.02);
    await source.add(
      packet,
      i === 0 ? { decoderConfig: { codec: 'opus', numberOfChannels: 1, sampleRate: 48000 } } : undefined,
    );
  }
  source.close();
  await output.finalize();
  return new Uint8Array(output.target.buffer as ArrayBuffer);
}
