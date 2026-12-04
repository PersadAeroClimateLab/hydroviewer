import { rotationFrames } from './rotationFrames';

// The camera's third picture: the GIF's turn (src/ui/rotationGif.ts) as an H.264 MP4, for slides and video: full
// color, 60 fps, fitted inside 1920 x 1080 in the page's shape (docs/llm/MP4_EXPORT_PLAN.md). The browser's own
// encoder (WebCodecs, hardware where there is one), muxed by mp4-muxer (loaded on first use); only offered where
// 1080p H.264 can be encoded (canEncodeVideo), so never in a page that is not a secure context.
export const VIDEO = { width: 1920, height: 1080, fps: 60, seconds: 12 };

// H.264 High profile, level 4.2: up to 1920 x 1088 at 60 fps.
const config = (width: number, height: number): VideoEncoderConfig => ({
  codec: 'avc1.64002a',
  width,
  height,
  bitrate: 12e6,
  framerate: VIDEO.fps,
});

// The output's pixels for a picture of `width` x `height` CSS px: fitted inside VIDEO's box, sides even (H.264's 4:2:0
// halves the color resolution).
export function videoSize(width: number, height: number): [number, number] {
  const k = Math.min(VIDEO.width / width, VIDEO.height / height);
  const even = (x: number) => 2 * Math.floor((x * k) / 2);
  return [even(width), even(height)];
}

let supported: Promise<boolean> | undefined;
export const canEncodeVideo = () =>
  (supported ??=
    'VideoEncoder' in globalThis
      ? VideoEncoder.isConfigSupported(config(VIDEO.width, VIDEO.height)).then((r) => r.supported === true, () => false)
      : Promise.resolve(false));

export async function rotationVideo(
  root: HTMLElement,
  keep: Element[],
  heading: string,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const frames = await rotationFrames(root, keep, heading, videoSize);
  const { width, height } = frames;
  // The index at the front ('in-memory'), so the file plays while it loads and opens in QuickTime.
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: VIDEO.fps },
    fastStart: 'in-memory',
  });
  let failed: unknown;
  const chunks: [EncodedVideoChunk, EncodedVideoChunkMetadata | undefined][] = []; // in decode order
  const encoder = new VideoEncoder({ output: (chunk, meta) => chunks.push([chunk, meta]), error: (e) => (failed = e) });
  try {
    encoder.configure(config(width, height));
    const n = VIDEO.fps * VIDEO.seconds;
    const step = 1e6 / VIDEO.fps; // microseconds
    for (let i = 0; i < n; i++) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (failed) throw failed;
      frames.draw((i * 360) / n);
      const frame = new VideoFrame(frames.canvas, { timestamp: Math.round(i * step), duration: Math.round(step) });
      encoder.encode(frame, { keyFrame: i % (2 * VIDEO.fps) === 0 });
      frame.close();
      onProgress(i + 1, n);
      // Lets the page show progress and take Cancel, and holds back while a slow (software) encoder has frames queued,
      // so they do not pile up in memory.
      do await new Promise((done) => setTimeout(done));
      while (encoder.encodeQueueSize > 2 && !signal.aborted);
    }
    await encoder.flush();
    if (chunks.length !== n) throw new Error(`the encoder returned ${chunks.length} of ${n} frames`);
    // Encoders with B-frames (Firefox's x264) return a frame after later ones it depends on, so presentation times
    // are not in decode order, and the muxer takes a chunk's timestamp as its decode time unless told otherwise
    // (it refused every B-frame: a quarter of the frames left, 2026-12-04). The k-th chunk decodes at the k-th
    // timestamp; presentation waits the reordering delay, since the muxer writes no edit list and only offsets >= 0.
    const times = chunks.map(([c]) => c.timestamp);
    const sorted = [...times].sort((a, b) => a - b);
    const delay = Math.max(0, ...times.map((t, k) => sorted[k] - t));
    chunks.forEach(([c, meta], k) => muxer.addVideoChunk(c, meta, times[k] + delay, times[k] + delay - sorted[k]));
    muxer.finalize();
    return new Blob([muxer.target.buffer!], { type: 'video/mp4' });
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    frames.done();
  }
}
