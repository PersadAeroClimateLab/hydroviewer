import type { View } from '../state/snapshot';
import { cropBox, drawHeading, drawNotes, HEADING, noteLines } from './screenshot';

// The frames of the camera's rotations (the GIF, src/ui/rotationGif.ts, and the MP4, src/ui/rotationVideo.ts): one
// picture framed like the PNG (globes with their labels, the legend and the timeline under a heading) per step of an
// eastward turn. The page around the globes is still while they turn, so it is drawn once (html-to-image, as for the
// PNG) in two layers: under the globes the stage's background with the heading, over them the labels, legend and
// timeline. Each frame is then those two around the globes' canvas, turned with the stage's `setview` and copied with
// `draw`. `notes` are written under it, as in the PNG. `size` gives the output's pixels for the picture's CSS size
// (heading and notes included). Call `done()` when finished: it turns the globes back and restores their pixel ratio.
export async function rotationFrames(
  root: HTMLElement,
  keep: Element[],
  heading: string,
  notes: string[],
  size: (width: number, height: number) => [number, number],
) {
  const { toCanvas } = await import('html-to-image');
  const gl = root.querySelector<HTMLCanvasElement>('.stage canvas')!;
  const stage = root.querySelector<HTMLElement>('.stage')!;
  // The view is the point facing the camera; `setview` turns the globes north up around it, so a trackball's tilt or
  // an upside-down globe is never recorded, and the globes stay north up afterwards (decided 2026-12-01).
  const view = await new Promise<View>((done) => gl.dispatchEvent(new CustomEvent('view', { detail: done })));

  const crop = cropBox(root, keep);
  const { lines, height: below } = noteLines(root, notes, crop.width);
  const [W, H] = size(crop.width, HEADING + crop.height + below);
  const k = W / crop.width; // output pixels per CSS px
  const layer = (filter: (n: Node) => boolean) => toCanvas(root, { pixelRatio: Math.max(1, k), skipFonts: true, filter });
  const under = await layer((n) => n === stage || n.contains(stage)); // the stage's background and nothing on it
  stage.style.background = 'none';
  let over: HTMLCanvasElement;
  try {
    over = await layer((n) => !(n instanceof Element && (n === gl || n.hasAttribute('data-no-shot'))));
  } finally {
    stage.style.background = '';
  }
  const place = (g: OffscreenCanvasRenderingContext2D, src: CanvasImageSource, scale: number) =>
    g.drawImage(src, crop.left * scale, crop.top * scale, crop.width * scale, crop.height * scale, 0, HEADING * k, W, crop.height * k);
  const back = new OffscreenCanvas(W, H);
  const b = back.getContext('2d')!;
  b.fillStyle = getComputedStyle(root).getPropertyValue('--stage-inner').trim() || '#eef1f4'; // under the notes
  b.fillRect(0, 0, W, H);
  place(b, under, under.width / root.clientWidth);
  drawHeading(b, root, heading, W, k);
  drawNotes(b, root, lines, HEADING + crop.height, k);

  // Globes drawn at the screen's pixel ratio would be upscaled in a picture finer than the screen.
  const sharper = k > gl.width / gl.clientWidth;
  if (sharper) gl.dispatchEvent(new CustomEvent('pixelratio', { detail: k }));
  const canvas = new OffscreenCanvas(W, H);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const glScale = gl.width / gl.clientWidth;
  return {
    width: W,
    height: H,
    canvas,
    // The picture with the globes turned `turn` degrees east of where they were, in `canvas`.
    draw(turn: number) {
      gl.dispatchEvent(new CustomEvent('setview', { detail: { ...view, lon: view.lon - turn } }));
      g.drawImage(back, 0, 0);
      gl.dispatchEvent(new CustomEvent('draw', { detail: (c: HTMLCanvasElement) => place(g, c, glScale) }));
      place(g, over, over.width / root.clientWidth);
      return g;
    },
    done() {
      if (sharper) gl.dispatchEvent(new CustomEvent('pixelratio', { detail: 0 }));
      gl.dispatchEvent(new CustomEvent('setview', { detail: view }));
    },
  };
}
