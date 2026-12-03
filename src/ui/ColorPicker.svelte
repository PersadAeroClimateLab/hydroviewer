<script lang="ts">
  // A color picker that opens in place (inside the gear menu, which scrolls, so not a floating window): a wheel (hue
  // around, saturation outward), a brightness slider and the hex code. Every change applies at once, with no confirm
  // step; the browser's own color input could not do that (its dialog belongs to the system). Escape closes only it.
  let {
    value,
    fallback,
    label,
    onchange,
  }: {
    value: string | null; // '#rrggbb', or null for `fallback`
    fallback: string; // what null shows as, '#rrggbb'
    label: string;
    onchange: (hex: string) => void;
  } = $props();

  const SIZE = 168; // CSS px of the wheel

  type Hsv = [number, number, number]; // hue 0..360, saturation and value 0..1
  const toRgb = ([h, s, v]: Hsv) => {
    const f = (n: number) => {
      const k = (n + h / 60) % 6;
      return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return [f(5), f(3), f(1)].map((c) => Math.round(c * 255)); // 0..255
  };
  const toHex = (hsv: Hsv) => '#' + toRgb(hsv).map((c) => c.toString(16).padStart(2, '0')).join('');
  const toHsv = (hex: string): Hsv => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, max ? d / max : 0, max];
  };
  const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s);

  const shown = $derived(value ?? fallback);
  let open = $state(false);
  // Kept apart from the hex: a grey or black has no hue of its own, and the wheel should not jump when one is picked.
  // svelte-ignore state_referenced_locally
  let hsv = $state<Hsv>(toHsv(value ?? fallback));
  $effect(() => {
    if (toHex(hsv) !== shown.toLowerCase()) hsv = toHsv(shown);
  });
  const set = (next: Hsv) => {
    hsv = next;
    onchange(toHex(next));
  };

  // The wheel at the current brightness, drawn at device pixels (only when the brightness changes).
  let canvas = $state<HTMLCanvasElement>();
  const brightness = $derived(hsv[2]);
  $effect(() => {
    if (!canvas) return;
    const n = Math.round(SIZE * Math.min(devicePixelRatio, 2));
    canvas.width = canvas.height = n;
    const img = new ImageData(n, n);
    const r = n / 2;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const [dx, dy] = [x + 0.5 - r, y + 0.5 - r];
        const s = Math.hypot(dx, dy) / r;
        if (s > 1) continue;
        const i = (y * n + x) * 4;
        img.data.set(toRgb([((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, s, brightness]), i);
        img.data[i + 3] = Math.round(255 * Math.min(1, (1 - s) * r + 0.5)); // a soft edge
      }
    canvas.getContext('2d')!.putImageData(img, 0, 0);
  });
  const pick = (e: PointerEvent) => {
    const box = canvas!.getBoundingClientRect();
    const zoom = canvas!.currentCSSZoom ?? 1; // the large interface's: the box is on screen, SIZE the canvas's own
    const [dx, dy] = [(e.clientX - box.left) / zoom - SIZE / 2, (e.clientY - box.top) / zoom - SIZE / 2];
    set([((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, Math.min(1, Math.hypot(dx, dy) / (SIZE / 2)), hsv[2]]);
  };
  const marker = $derived([
    SIZE / 2 + Math.cos((hsv[0] * Math.PI) / 180) * hsv[1] * (SIZE / 2),
    SIZE / 2 + Math.sin((hsv[0] * Math.PI) / 180) * hsv[1] * (SIZE / 2),
  ]);
</script>

<button class="swatch" style:background={shown} aria-label="{label}: {shown}" aria-expanded={open} onclick={() => (open = !open)}></button>

{#if open}
  <!-- svelte-ignore a11y_no_static_element_interactions: Escape for the controls inside -->
  <div
    class="picker"
    onkeydown={(e) => {
      if (e.key === 'Escape') {
        e.stopPropagation(); // closes this picker, not the menu around it
        open = false;
      }
    }}
  >
    <div class="wheel" style:width="{SIZE}px" style:height="{SIZE}px">
      <canvas
        bind:this={canvas}
        style:width="{SIZE}px"
        style:height="{SIZE}px"
        aria-hidden="true"
        onpointerdown={(e) => {
          canvas!.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onpointermove={(e) => canvas!.hasPointerCapture(e.pointerId) && pick(e)}
      ></canvas>
      <span class="marker" style:left="{marker[0]}px" style:top="{marker[1]}px" style:background={shown}></span>
    </div>
    <input
      class="brightness"
      type="range"
      min="0"
      max="1"
      step="0.005"
      aria-label="Brightness"
      value={hsv[2]}
      style:--full={toHex([hsv[0], hsv[1], 1])}
      oninput={(e) => set([hsv[0], hsv[1], Number(e.currentTarget.value)])}
    />
    <label class="hex">
      Hex
      <input
        value={shown}
        maxlength="7"
        spellcheck="false"
        oninput={(e) => {
          const v = e.currentTarget.value.trim();
          const hex = (v.startsWith('#') ? v : `#${v}`).toLowerCase();
          if (isHex(hex)) set(toHsv(hex));
        }}
      />
    </label>
  </div>
{/if}

<style>
  .swatch {
    width: 40px;
    height: 24px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 4px;
    cursor: pointer;
  }
  .swatch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .picker {
    flex-basis: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 8px 0 4px;
  }
  .wheel {
    position: relative;
    touch-action: none;
  }
  .wheel canvas {
    display: block;
    border-radius: 50%;
    cursor: crosshair;
  }
  .marker {
    position: absolute;
    width: 12px;
    height: 12px;
    margin: -8px 0 0 -8px;
    border: 2px solid #fff;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.4);
    pointer-events: none;
  }
  .brightness {
    width: 168px;
    appearance: none;
    height: 10px;
    border-radius: 5px;
    background: linear-gradient(to right, #000, var(--full));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fg) 15%, transparent);
  }
  .brightness::-webkit-slider-thumb {
    appearance: none;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    border: 1px solid rgb(0 0 0 / 0.4);
  }
  .brightness::-moz-range-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    border: 1px solid rgb(0 0 0 / 0.4);
  }
  .hex {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: var(--muted);
  }
  .hex input {
    width: 80px;
    font: 13px ui-monospace, monospace;
    color: var(--fg);
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 2px 6px;
  }
</style>
