import { rotationFrames } from './rotationFrames';

// The camera's second picture: one full eastward turn of the globes as a looping GIF, framed like the PNG (globes with
// their labels, the legend and the timeline under a heading). Made in the browser and downloaded, never stored.
// 25 fps (a GIF's frame delay is in hundredths of a second and browsers slow anything under 20 ms to 100 ms, so 60 fps
// cannot play; 50 fps measured 14-17 MB for 12 s), 12 s, 720 px wide: 300 frames 1.2 degrees apart, 7.6-9.2 MB
// measured for one to three globes (docs/llm/DEV_PLAN.md, phase 11). The last frame turns into the first, so it loops.
export const GIF = { width: 720, fps: 25, seconds: 12 };

// The frames come from rotationFrames(). gifenc (loaded on first use) maps every frame to one palette taken from a
// few frames spread over the turn, so colors hold still, and writes only the pixels that changed (the rest
// transparent), frame by frame, so memory stays small.
export async function rotationGif(
  root: HTMLElement,
  keep: Element[],
  heading: string,
  notes: string[],
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
  const frames = await rotationFrames(root, keep, heading, notes, (w, h) => [GIF.width, Math.round((h * GIF.width) / w)]);
  const [W, H] = [frames.width, frames.height];
  const draw = (turn: number) => frames.draw(turn).getImageData(0, 0, W, H).data;

  const n = GIF.fps * GIF.seconds;
  const next = () => new Promise((done) => setTimeout(done)); // lets the page show progress and take Cancel
  try {
    const samples: Uint8ClampedArray[] = [];
    for (let i = 0; i < 8; i++) samples.push(draw((i * 360) / 8));
    const all = new Uint8ClampedArray(samples.reduce((a, d) => a + d.length, 0));
    samples.reduce((at, d) => (all.set(d, at), at + d.length), 0);
    const palette = quantize(all, 255, { format: 'rgb565' }); // index 255 is left for "unchanged"
    const table = [...palette, ...Array.from({ length: 256 - palette.length }, () => [0, 0, 0])]; // always 256 entries
    const gif = GIFEncoder();
    let previous: Uint8Array | undefined;
    for (let i = 0; i < n; i++) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const index = applyPalette(draw((i * 360) / n), palette, 'rgb565');
      if (previous) for (let p = 0; p < index.length; p++) index[p] === previous[p] ? (index[p] = 255) : (previous[p] = index[p]);
      else previous = index.slice();
      gif.writeFrame(index, W, H, {
        ...(i ? { transparent: true, transparentIndex: 255 } : { palette: table, repeat: 0 }),
        delay: 1000 / GIF.fps,
        dispose: 1, // keep the frame before under the transparent pixels
      });
      onProgress(i + 1, n);
      await next();
    }
    gif.finish();
    return new Blob([gif.bytes() as BlobPart], { type: 'image/gif' });
  } finally {
    frames.done();
  }
}
