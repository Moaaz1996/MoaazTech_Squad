/**
 * CR-037 (ADR-051): what the recorder takes from the browser for an online meeting: the shared tab, window or screen with its sound, and the
 * microphone, mixed into one track. Nothing here talks to the server.
 */
export type CaptureProblem = 'unsupported' | 'cancelled' | 'noSound' | 'noMicrophone';
export class CaptureError extends Error {
  constructor(readonly problem: CaptureProblem) {
    super(problem);
  }
}

export interface OnlineCapture {
  /** Meeting and microphone together: this is transcribed. */
  sound: MediaStream;
  /** The picture with the same sound; only recorded when the person ticked it. */
  picture: MediaStream;
  onEnd(listener: () => void): void;
  close(): void;
}

/** RULE-176: at most 1280 × 720, 15 pictures a second, about 1 Mbit/s. */
export const VIDEO_BITS_PER_SECOND = 1_000_000;
export const AUDIO_BITS_PER_SECOND = 32_000;
/** One minute of video with its sound, for "about N minutes still fit". */
export const VIDEO_BYTES_PER_MINUTE = ((VIDEO_BITS_PER_SECOND + 2 * AUDIO_BITS_PER_SECOND) / 8) * 60;

/**
 * RULE-177: only Chrome, Edge and other Chromium browsers on a computer give the sound of a shared tab. Firefox and Safari can share a
 * screen too, but without sound, so the brand has to be asked for.
 */
export function canRecordOnline(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { mobile: boolean; brands: { brand: string }[] } };
  return (
    typeof nav.mediaDevices?.getDisplayMedia === 'function' &&
    typeof MediaRecorder !== 'undefined' &&
    nav.userAgentData !== undefined &&
    !nav.userAgentData.mobile &&
    nav.userAgentData.brands.some((b) => b.brand === 'Chromium')
  );
}

export function videoMimeType(): string {
  return (
    ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'].find((type) =>
      MediaRecorder.isTypeSupported(type),
    ) ?? ''
  );
}

const stopAll = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

/** Must be called directly from the click: the browser shows its choice only then. */
export async function captureOnline(withVideo: boolean): Promise<OnlineCapture> {
  if (!canRecordOnline()) throw new CaptureError('unsupported');
  let shared: MediaStream;
  try {
    shared = await navigator.mediaDevices.getDisplayMedia({
      video: withVideo
        ? { width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 15 } }
        : { frameRate: { max: 1 } },
      // The meeting stays audible, also in headphones; its sound is taken as it is.
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        suppressLocalAudioPlayback: false,
      },
      systemAudio: 'include',
      windowAudio: 'window',
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'exclude',
    } as DisplayMediaStreamOptions);
  } catch {
    throw new CaptureError('cancelled');
  }
  // EC-357: asked for does not mean given.
  if (shared.getAudioTracks().length === 0) {
    stopAll(shared);
    throw new CaptureError('noSound');
  }
  let microphone: MediaStream;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    stopAll(shared);
    throw new CaptureError('noMicrophone'); // EC-361
  }
  const context = new AudioContext();
  await context.resume().catch(() => undefined);
  const mixed = context.createMediaStreamDestination();
  mixed.channelCount = 1;
  mixed.channelCountMode = 'explicit';
  for (const stream of [shared, microphone]) {
    // DEF-056: quiet voices come closer to loud ones, because the speech service skips what is too quiet.
    const even = new DynamicsCompressorNode(context, { threshold: -40, knee: 20, ratio: 4 });
    context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(even).connect(mixed);
  }
  return {
    sound: mixed.stream,
    picture: new MediaStream([...shared.getVideoTracks(), ...mixed.stream.getAudioTracks()]),
    onEnd: (listener) => shared.getTracks().forEach((track) => track.addEventListener('ended', listener)),
    close: () => {
      stopAll(shared);
      stopAll(microphone);
      void context.close().catch(() => undefined);
    },
  };
}
