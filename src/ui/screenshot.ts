// A picture of what the globes show, as a PNG: the globes with their labels, the legend and the timeline, under a
// heading; not the data tree, the metric pane, the tools or menus (anything marked `data-no-shot`). The page is
// rendered by html-to-image (loaded on first use), which draws the DOM through the browser itself, so the picture
// matches the screen; it is then cropped to the globes' cells, the legend and the timeline (`keep`).
export const PAD = 12; // px around what is kept
export const HEADING = 40; // px for the heading line
const NOTE = 18; // px per line of the notes under the picture
const NOTE_FONT = 13; // px
const SCALE = 2; // pixels per CSS px

// The union of the kept parts, in the root's coordinates (CSS px), padded and kept inside the page.
export function cropBox(root: HTMLElement, keep: Element[]) {
  const box = root.getBoundingClientRect();
  const rects = keep.map((e) => e.getBoundingClientRect());
  const left = Math.max(0, Math.min(...rects.map((r) => r.left)) - box.left - PAD);
  const top = Math.max(0, Math.min(...rects.map((r) => r.top)) - box.top - PAD);
  const right = Math.min(box.width, Math.max(...rects.map((r) => r.right)) - box.left + PAD);
  const bottom = Math.min(box.height, Math.max(...rects.map((r) => r.bottom)) - box.top + PAD);
  return { left, top, width: right - left, height: bottom - top };
}

// The heading strip across the top of a picture `width` pixels wide, `scale` pixels per CSS px.
export function drawHeading(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, root: HTMLElement, text: string, width: number, scale: number) {
  const style = getComputedStyle(root);
  g.fillStyle = style.getPropertyValue('--stage-inner').trim() || '#eef1f4';
  g.fillRect(0, 0, width, HEADING * scale);
  g.fillStyle = style.getPropertyValue('--fg').trim() || '#1a1d21';
  g.font = `600 ${18 * scale}px ${style.fontFamily}`;
  g.textBaseline = 'middle';
  g.fillText(text, PAD * scale, (HEADING / 2 + 4) * scale, width - 2 * PAD * scale);
}

// `text` in lines no wider than `width` (in the context's font), broken between words.
function wrap(g: OffscreenCanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

// `notes` (the stippling and how its statistic is calculated) in lines for a picture `width` CSS px wide, and the
// height (CSS px) they take under it: none without notes.
export function noteLines(root: HTMLElement, notes: string[], width: number) {
  const g = new OffscreenCanvas(1, 1).getContext('2d')!;
  g.font = `${NOTE_FONT}px ${getComputedStyle(root).fontFamily}`;
  const lines = notes.flatMap((n) => wrap(g, n, width - 2 * PAD));
  return { lines, height: lines.length ? lines.length * NOTE + PAD : 0 };
}

// Those lines from `top` (CSS px) down, `scale` pixels per CSS px.
export function drawNotes(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, root: HTMLElement, lines: string[], top: number, scale: number) {
  const style = getComputedStyle(root);
  g.font = `${NOTE_FONT * scale}px ${style.fontFamily}`;
  g.fillStyle = style.getPropertyValue('--fg').trim() || '#1a1d21';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, PAD * scale, (top + (i + 0.5) * NOTE) * scale));
}

// `notes` are written under the kept parts, so the picture explains itself while the screen shows one word and an
// info button.
export async function screenshot(root: HTMLElement, keep: Element[], heading: string, notes: string[] = []): Promise<Blob> {
  const { toCanvas } = await import('html-to-image');
  // The globes' WebGL canvas cannot be read after it was drawn (see the capture event in globeStage.ts): ask for a
  // fresh picture of it and lay that over it while the page is rendered.
  const gl = root.querySelector<HTMLCanvasElement>('.stage canvas')!;
  const png = await new Promise<string>((done) => gl.dispatchEvent(new CustomEvent('capture', { detail: done })));
  const still = Object.assign(new Image(), { src: png });
  still.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  await still.decode();
  gl.after(still);
  let page: HTMLCanvasElement;
  try {
    page = await toCanvas(root, {
      pixelRatio: SCALE,
      skipFonts: true, // system fonts only; nothing to embed
      filter: (n) => !(n instanceof Element && (n === gl || n.hasAttribute('data-no-shot'))),
    });
  } finally {
    still.remove();
  }

  const { left, top, width, height } = cropBox(root, keep);
  const { lines, height: below } = noteLines(root, notes, width);
  const out = Object.assign(document.createElement('canvas'), { width: Math.round(width * SCALE), height: Math.round((height + HEADING + below) * SCALE) });
  const g = out.getContext('2d')!;
  g.fillStyle = getComputedStyle(root).getPropertyValue('--stage-inner').trim() || '#eef1f4';
  g.fillRect(0, 0, out.width, out.height);
  g.drawImage(page, left * SCALE, top * SCALE, width * SCALE, height * SCALE, 0, HEADING * SCALE, out.width, height * SCALE);
  drawHeading(g, root, heading, out.width, SCALE);
  drawNotes(g, root, lines, HEADING + height, SCALE);
  return new Promise((done, fail) => out.toBlob((b) => (b ? done(b) : fail(new Error('PNG encoding failed'))), 'image/png'));
}
