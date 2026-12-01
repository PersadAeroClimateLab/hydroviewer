<script lang="ts">
  // Two thumbs on one track: a [low, high] pair within [min, max], kept at least a step apart. Two overlaid native
  // range inputs, so each thumb keeps its keyboard and touch handling; only the thumbs take the pointer. The track is
  // `children` (a color bar), laid between the thumbs' end positions.
  import type { Snippet } from 'svelte';
  let {
    min,
    max,
    value,
    label,
    onchange,
    children,
  }: {
    min: number;
    max: number;
    value: [number, number];
    label: string;
    onchange: (v: [number, number]) => void;
    children: Snippet;
  } = $props();
  const step = $derived((max - min) / 200);
  // Whichever thumb is pushed against the other stays on top, so the pair can always be pulled apart.
  const lowOnTop = $derived(value[0] > (min + max) / 2);

  const set = (e: Event & { currentTarget: HTMLInputElement }, high: boolean) => {
    const v = Number(e.currentTarget.value);
    const next: [number, number] = high ? [value[0], Math.max(v, value[0] + step)] : [Math.min(v, value[1] - step), value[1]];
    e.currentTarget.value = String(next[high ? 1 : 0]); // a clamped thumb stays put
    onchange(next);
  };
</script>

<!-- The thumbs are left out of screenshots: html-to-image cannot copy their styles, and the ticks give the range. -->
<div class="range">
  <div class="track">{@render children()}</div>
  <input data-no-shot type="range" {min} {max} {step} value={value[0]} aria-label="{label} minimum" class:top={lowOnTop} oninput={(e) => set(e, false)} />
  <input data-no-shot type="range" {min} {max} {step} value={value[1]} aria-label="{label} maximum" oninput={(e) => set(e, true)} />
</div>

<style>
  .range {
    position: relative;
    width: 100%;
    height: 16px;
  }
  /* A thumb's centre runs from half its width (6 px) to the width less that, so the track spans the same. */
  .track {
    position: absolute;
    inset: 2px 6px;
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    margin: 0;
    background: none;
    pointer-events: none;
    appearance: none;
    -webkit-appearance: none;
  }
  input.top {
    z-index: 1;
  }
  input:focus {
    outline: none; /* the focused thumb is ringed instead */
  }
  input::-webkit-slider-runnable-track {
    background: none;
  }
  input::-webkit-slider-thumb {
    -webkit-appearance: none;
    pointer-events: auto;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--bg);
    border: 2px solid var(--accent);
    cursor: ew-resize;
  }
  input::-moz-range-track {
    background: none;
  }
  input::-moz-range-thumb {
    pointer-events: auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--bg);
    border: 2px solid var(--accent);
    cursor: ew-resize;
  }
  input:focus-visible::-webkit-slider-thumb {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  input:focus-visible::-moz-range-thumb {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
