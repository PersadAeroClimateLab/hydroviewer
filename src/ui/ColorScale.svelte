<script lang="ts">
  // A color bar on the metric's display range [min, max], with the picked color range [lo, hi] as two thumbs on the
  // bar itself: the colormap runs from lo to hi, and beyond them the bar holds the end colors, as the globe does. So
  // each place on the bar is one value, colored as the globe colors it, and the thumbs sit on the values they name.
  import RangeSlider from './RangeSlider.svelte';
  import { bakeLut, LUT_SIZE, lutColor, type Colormap } from '../viewports/colormaps';

  let {
    title,
    colormap,
    min,
    max,
    value,
    label,
    onchange,
    onreset,
  }: {
    title: string;
    colormap: Colormap;
    min: number;
    max: number;
    value: [number, number];
    label: string;
    onchange: (v: [number, number]) => void;
    onreset?: () => void; // set while the range is moved
  } = $props();

  const lut = $derived(bakeLut(colormap));
  let bar: HTMLCanvasElement;
  $effect(() => {
    const [lo, hi] = value;
    const px = new Uint8ClampedArray(LUT_SIZE * 4);
    for (let i = 0; i < LUT_SIZE; i++) {
      const v = min + ((i + 0.5) / LUT_SIZE) * (max - min);
      px.set([...lutColor(lut, (v - lo) / (hi - lo)), 255], i * 4);
    }
    bar.getContext('2d')!.putImageData(new ImageData(px, LUT_SIZE, 1), 0, 0);
  });

  const t = (v: number) => (v - min) / (max - min);
  const num = (v: number) => Number(v.toPrecision(3));
  // Labels, measured so none touch: the picked values under their thumbs, or as one "lo–hi" between them where they
  // would; and while the range is moved, the display range's ends where there is room for them.
  let width = $state(0);
  let w = $state([0, 0, 0, 0, 0]); // label widths: min, lo, hi, max, lo–hi
  const at = $derived([0, t(value[0]), t(value[1]), 1, (t(value[0]) + t(value[1])) / 2]);
  const left = (i: number) => at[i] * (width - 12) - w[i] * at[i]; // as the CSS below places it
  const room = (a: number, b: number) => left(a) + w[a] + 6 < left(b);
  const apart = $derived(room(1, 2));
  const ends = $derived(onreset ? [room(0, apart ? 1 : 4), room(apart ? 2 : 4, 3)] : [false, false]);
</script>

<div class="scale">
  <div class="head">
    <span>{title}</span>
    <!-- On the heading's line, so the pictures, which leave it out, keep no gap for it. -->
    {#if onreset}<button data-no-shot class="reset" onclick={onreset}>Reset</button>{/if}
  </div>
  <RangeSlider {min} {max} {value} {label} {onchange}>
    <canvas width={LUT_SIZE} height="1" bind:this={bar}></canvas>
  </RangeSlider>
  <div class="ticks" bind:clientWidth={width}>
    <span class="end" class:hidden={!ends[0]} style:--t={at[0]} bind:offsetWidth={w[0]}>{num(min)}</span>
    <span class:hidden={!apart} style:--t={at[1]} bind:offsetWidth={w[1]}>{num(value[0])}</span>
    <span class:hidden={!apart} style:--t={at[2]} bind:offsetWidth={w[2]}>{num(value[1])}</span>
    <span class="end" class:hidden={!ends[1]} style:--t={at[3]} bind:offsetWidth={w[3]}>{num(max)}</span>
    <span class:hidden={apart} style:--t={at[4]} bind:offsetWidth={w[4]}>{num(value[0])}–{num(value[1])}</span>
  </div>
</div>

<style>
  .scale {
    width: 200px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  /* Each label under its thumb (thumb centres run from 6 px to the width less 6 px), shifted by its own width times
     its place, so the ends' labels stay inside the bar. */
  .ticks {
    position: relative;
    height: 1.3em;
  }
  .ticks span {
    position: absolute;
    left: calc(6px + (100% - 12px) * var(--t));
    translate: calc(-100% * var(--t));
    white-space: nowrap;
  }
  .ticks .end {
    color: var(--muted);
  }
  .hidden {
    visibility: hidden;
  }
  .reset {
    font: inherit;
    color: var(--muted);
    background: none;
    border: 0;
    padding: 0;
    text-decoration: underline;
    cursor: pointer;
  }
</style>
