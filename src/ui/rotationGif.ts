import type { View } from '../state/snapshot';
import { cropBox, drawHeading, HEADING } from './screenshot';

// The camera's second picture: one full eastward turn of the globes as a looping GIF, framed like the PNG (globes with
// their labels, the legend and the timeline under a heading). Made in the browser and downloaded, never stored.
// 25 fps (a GIF's frame delay is in hundredths of a second and browsers slow anything under 20 ms to 100 ms, so 60 fps
// cannot play; 50 fps measured 14-17 MB for 12 s), 12 s, 720 px wide: 300 frames 1.2 degrees apart, 7.6-9.2 MB
// measured for one to three globes (docs/llm/DEV_PLAN.md, phase 11). The last frame turns into the first, so it loops.
export const GIF = { width: 720, fps: 25, seconds: 12 };

// The page around the globes is still while they turn, so it is drawn once (html-to-image, as for the PNG) in two
// layers: under the globes the stage's background with the heading, over them the labels, legend and timeline. Each
// frame is then those two around the globes' canvas, turned with the stage's `setview` and copied with `draw`.
// gifenc (loaded on first use) maps every frame to one palette taken from a few frames spread over the turn, so colors
// hold still, and writes only the pixels that changed (the rest transparent), frame by frame, so memory stays small.
export async function rotationGif(
  root: HTMLElement,
  keep: Element[],
  heading: string,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const [{ toCanvas }, { GIFEncoder, quantize, applyPalette }] = await Promise.all([import('html-to-image'), import('gifenc')]);
  const gl = root.querySelector<HTMLCanvasElement>('.stage canvas')!;
  const stage = root.querySelector<HTMLElement>('.stage')!;
  // The view is the point facing the camera; `setview` turns the globes north up around it, so a trackball's tilt or
  // an upside-down globe is never recorded, and the globes stay north up afterwards (decided 2026-12-01).
  const view = await new Promise<View>((done) => gl.dispatchEvent(new CustomEvent('view', { detail: done })));

  const crop = cropBox(root, keep);
  const k = GIF.width / crop.width; // output pixels per CSS px
  const [W, H] = [GIF.width, Math.round((crop.height + HEADING) * k)];
  const layer = (filter: (n: Node) => boolean) => toCanvas(root, { pixelRatio: 1, skipFonts: true, filter });
  const under = await layer((n) => n === stage || n.contains(stage)); // the stage's background and nothing on it
  stage.style.background = 'none';
  let over: HTMLCanvasElement;
  try {
    over = await layer((n) => !(n instanceof Element && (n === gl || n.hasAttribute('data-no-shot'))));
  } finally {
    stage.style.background = '';
  }
  const place = (g: OffscreenCanvasRenderingContext2D, src: CanvasImageSource, scale: number) =>
    g.drawImage(src, crop.left * scale, crop.top * scale, crop.width * scale, crop.height * scale, 0, HEADING * k, W, H - HEADING * k);
  const back = new OffscreenCanvas(W, H);
  const b = back.getContext('2d')!;
  place(b, under, under.width / root.clientWidth);
  drawHeading(b, root, heading, W, k);

  const frame = new OffscreenCanvas(W, H);
  const g = frame.getContext('2d', { willReadFrequently: true })!;
  const glScale = gl.width / gl.clientWidth;
  const draw = (turn: number) => {
    gl.dispatchEvent(new CustomEvent('setview', { detail: { ...view, lon: view.lon - turn } })); // eastward, as Spin
    g.drawImage(back, 0, 0);
    gl.dispatchEvent(new CustomEvent('draw', { detail: (c: HTMLCanvasElement) => place(g, c, glScale) }));
    place(g, over, over.width / root.clientWidth);
    return g.getImageData(0, 0, W, H).data;
  };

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
    gl.dispatchEvent(new CustomEvent('setview', { detail: view }));
  }
}
