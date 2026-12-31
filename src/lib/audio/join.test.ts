import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Output,
  WebMOutputFormat,
} from 'mediabunny';
import { describe, expect, it } from 'vitest';

import { webmOpusBytes } from '../../../tests/support/audio';
import { joinRecording } from './join';

/** WebM as the recorder writes it: VP8 pictures (10 a second) with Opus sound. */
async function videoBytes(seconds: number): Promise<Uint8Array> {
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const picture = new EncodedVideoPacketSource('vp8');
  const sound = new EncodedAudioPacketSource('opus');
  output.addVideoTrack(picture);
  output.addAudioTrack(sound);
  await output.start();
  for (let i = 0; i < seconds * 50; i += 1) {
    if (i % 5 === 0)
      await picture.add(
        new EncodedPacket(new Uint8Array([1, 2, i % 256]), i === 0 ? 'key' : 'delta', i / 50, 0.1),
        i === 0 ? { decoderConfig: { codec: 'vp8', codedWidth: 320, codedHeight: 180 } } : undefined,
      );
    await sound.add(
      new EncodedPacket(new Uint8Array([0xf8, i % 256]), 'key', i / 50, 0.02),
      i === 0 ? { decoderConfig: { codec: 'opus', numberOfChannels: 1, sampleRate: 48000 } } : undefined,
    );
  }
  await output.finalize();
  return new Uint8Array(output.target.buffer as ArrayBuffer);
}
async function* parts(...list: Uint8Array[]) {
  for (const [i, bytes] of list.entries()) yield { blob: new Blob([bytes as BlobPart]), startSeconds: i * 2 };
}
const read = async (blob: Blob) => {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await blob.arrayBuffer()) });
  const times = async (track: Awaited<ReturnType<Input['getPrimaryAudioTrack']>>) => {
    const list: number[] = [];
    if (track) for await (const p of new EncodedPacketSink(track).packets()) list.push(p.timestamp);
    return list;
  };
  return {
    duration: await input.computeDuration(),
    sound: await times(await input.getPrimaryAudioTrack()),
    pictures: await times((await input.getPrimaryVideoTrack()) as never),
  };
};

describe('CR-037 RULE-178 one file from the parts of a recording', () => {
  it('US-175 puts the sound of the parts one after the other, without losing a packet', async () => {
    const { blob, ext } = await joinRecording(parts(await webmOpusBytes(2), await webmOpusBytes(2)));
    expect([ext, blob.type]).toEqual(['webm', 'audio/webm']);
    const { duration, sound } = await read(blob);
    expect(duration).toBeCloseTo(4, 1);
    expect(sound).toHaveLength(200);
    expect(sound).toEqual([...sound].sort((a, b) => a - b));
  });

  it('US-174 keeps the pictures beside their sound', async () => {
    const { blob } = await joinRecording(parts(await videoBytes(2), await videoBytes(2)));
    expect(blob.type).toBe('video/webm');
    const { pictures, sound, duration } = await read(blob);
    expect(pictures).toHaveLength(40);
    expect(pictures[20]).toBeCloseTo(2, 2);
    expect(sound).toHaveLength(200);
    expect(duration).toBeCloseTo(4, 1);
  });

  it('refuses parts that do not fit together, or none', async () => {
    await expect(joinRecording(parts(await webmOpusBytes(1), await videoBytes(1)))).rejects.toThrow();
    await expect(joinRecording(parts())).rejects.toThrow('JOIN_EMPTY');
    await expect(joinRecording(parts(new Uint8Array(10)))).rejects.toThrow();
  });
});
