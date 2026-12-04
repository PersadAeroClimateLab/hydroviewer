<script lang="ts">
  // The camera button: a menu of the pictures, a still PNG, a turning GIF and, in the sizes the browser can encode
  // (`sizes`, none: no entry), the same turn as an MP4 (src/ui/screenshot.ts, rotationGif.ts, rotationVideo.ts). With
  // more than one size, the MP4 entry opens a choice of them. Closes on choosing, Escape or a click elsewhere.
  import { GIF } from './rotationGif';
  import { VIDEO, type VideoSize } from './rotationVideo';

  let {
    busy,
    sizes,
    onPicture,
    onGif,
    onVideo,
  }: {
    busy: boolean;
    sizes: VideoSize[];
    onPicture: () => void;
    onGif: () => void;
    onVideo: (size: VideoSize) => void;
  } = $props();
  const NOTES: Record<VideoSize, string> = { '1080p': 'Slides, screens', '4K': 'Big screens' };
  let open = $state(false);
  let picking = $state(false); // the MP4's sizes shown
  let root: HTMLDivElement;
  const choose = (action: () => void) => {
    open = false;
    action();
  };
</script>

<svelte:window
  onpointerdown={(e) => open && !root.contains(e.target as Node) && (open = false)}
  onkeydown={(e) => open && e.key === 'Escape' && (open = false)}
/>

<div class="camera" bind:this={root}>
  <button
    class="tool"
    aria-label="Save a picture of the globes, legend and timeline"
    title="Save a picture of the globes, legend and timeline"
    aria-haspopup="menu"
    aria-expanded={open}
    disabled={busy}
    onclick={() => ((open = !open), (picking = false))}
  >
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="currentColor"
        d="M9 3 7.2 5H4.5A2.5 2.5 0 0 0 2 7.5v10A2.5 2.5 0 0 0 4.5 20h15a2.5 2.5 0 0 0 2.5-2.5v-10A2.5 2.5 0 0 0 19.5 5h-2.7L15 3H9Zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"
      />
    </svg>
  </button>
  {#if open}
    <div class="menu" role="menu">
      <button role="menuitem" onclick={() => choose(onPicture)}>
        Picture (PNG)
        <small>The globes as they are now</small>
      </button>
      <button role="menuitem" onclick={() => choose(onGif)}>
        Rotation (GIF)
        <small>One full turn, a {GIF.seconds} s loop, {GIF.width} px wide</small>
      </button>
      {#if sizes.length > 1}
        <button role="menuitem" aria-haspopup="true" aria-expanded={picking} onclick={() => (picking = !picking)}>
          Rotation (MP4) <span class="more" aria-hidden="true">{picking ? '▴' : '▾'}</span>
          <small>One full turn, {VIDEO.seconds} s, for slides and video</small>
        </button>
        {#if picking}
          <div class="sizes">
            {#each sizes as size (size)}
              <button role="menuitem" onclick={() => choose(() => onVideo(size))}>
                {size}
                <small>{NOTES[size]}</small>
              </button>
            {/each}
          </div>
        {/if}
      {:else if sizes.length}
        <button role="menuitem" onclick={() => choose(() => onVideo(sizes[0]))}>
          Rotation (MP4)
          <small>One full turn, {VIDEO.seconds} s, {sizes[0]}, for slides and video</small>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .camera {
    position: relative;
    display: flex;
  }
  button {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .tool {
    display: flex;
    padding: 4px;
    border-radius: 6px;
  }
  .tool:hover:not(:disabled),
  .tool[aria-expanded='true'] {
    background: color-mix(in srgb, var(--fg) 10%, transparent);
  }
  .tool:disabled {
    opacity: 0.4;
    cursor: progress;
  }
  .menu {
    position: absolute;
    top: calc(100% + 10px);
    right: -8px;
    width: 240px;
    padding: 4px;
    background: color-mix(in srgb, var(--bg) 92%, transparent);
    backdrop-filter: blur(8px);
    border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
    border-radius: 10px;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.15);
  }
  .menu button {
    display: block;
    width: 100%;
    text-align: left;
    padding: 6px 8px;
    border-radius: 6px;
  }
  .menu button:hover,
  .menu button:focus-visible {
    background: color-mix(in srgb, var(--fg) 10%, transparent);
  }
  .sizes {
    display: flex;
    align-items: start;
    gap: 4px;
    padding-left: 12px;
  }
  .sizes button {
    flex: 1;
  }
  .more {
    color: var(--muted);
    font-size: 11px;
  }
  small {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }
</style>
