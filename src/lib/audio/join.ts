import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
} from 'mediabunny';

/**
 * CR-037 (RULE-178): the parts of one recording as one file, by copying the encoded packets one part after the other (nothing is encoded
 * again). Runs in the browser. Every part comes from the same recorder, so all of them have the same codecs; anything else throws, and
 * the page then offers the parts one by one.
 */
export async function joinRecording(
  parts: AsyncIterable<{ blob: Blob; startSeconds: number }>,
): Promise<{ blob: Blob; ext: 'webm' | 'm4a' }> {
  let made: {
    output: Output<WebMOutputFormat | Mp4OutputFormat, BufferTarget>;
    audio: EncodedAudioPacketSource;
    video: EncodedVideoPacketSource | null;
    codecs: string;
    ext: 'webm' | 'm4a';
  } | null = null;
  let audioConfigured = false;
  let videoConfigured = false;
  let audioEnd = 0;
  let videoEnd = 0;
  for await (const { blob, startSeconds } of parts) {
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) });
    try {
      const sound = await input.getPrimaryAudioTrack();
      const picture = await input.getPrimaryVideoTrack();
      if (!sound?.codec || (picture && !picture.codec)) throw new Error('JOIN_UNREADABLE');
      const codecs = `${sound.codec}/${picture?.codec ?? ''}`;
      if (!made) {
        const mp4 = sound.codec === 'aac';
        const output = new Output({
          format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(),
          target: new BufferTarget(),
        });
        const audio = new EncodedAudioPacketSource(sound.codec);
        const video = picture?.codec ? new EncodedVideoPacketSource(picture.codec) : null;
        if (video) output.addVideoTrack(video);
        output.addAudioTrack(audio);
        await output.start();
        made = { output, audio, video, codecs, ext: mp4 ? 'm4a' : 'webm' };
      } else if (made.codecs !== codecs) throw new Error('JOIN_DIFFERENT_CODECS');
      const { audio, video } = made;
      // Both tracks move on together, because the file is written in the order of time.
      const soundConfig = (await sound.getDecoderConfig()) ?? undefined;
      const pictureConfig = (await picture?.getDecoderConfig()) ?? undefined;
      const sounds = new EncodedPacketSink(sound).packets();
      const pictures = picture ? new EncodedPacketSink(picture).packets() : null;
      let a = await sounds.next();
      let v = pictures ? await pictures.next() : null;
      while (!a.done || (v && !v.done)) {
        if (!a.done && (!v || v.done || a.value.timestamp <= v.value.timestamp)) {
          const timestamp = Math.max(a.value.timestamp + startSeconds, audioEnd);
          await audio.add(
            a.value.clone({ timestamp }),
            audioConfigured ? undefined : { decoderConfig: soundConfig },
          );
          audioConfigured = true;
          audioEnd = timestamp + a.value.duration;
          a = await sounds.next();
        } else if (v && !v.done && video && pictures) {
          const timestamp = Math.max(v.value.timestamp + startSeconds, videoEnd);
          await video.add(
            v.value.clone({ timestamp }),
            videoConfigured ? undefined : { decoderConfig: pictureConfig },
          );
          videoConfigured = true;
          videoEnd = timestamp + v.value.duration;
          v = await pictures.next();
        }
      }
    } finally {
      input.dispose();
    }
  }
  if (!made) throw new Error('JOIN_EMPTY');
  made.audio.close();
  made.video?.close();
  await made.output.finalize();
  const buffer = made.output.target.buffer;
  if (!buffer) throw new Error('JOIN_EMPTY');
  const type = made.ext === 'm4a' ? 'audio/mp4' : made.video ? 'video/webm' : 'audio/webm';
  return { blob: new Blob([buffer], { type }), ext: made.ext };
}
