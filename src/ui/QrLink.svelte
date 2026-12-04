<script lang="ts">
  // A QR code of the view's link, for a phone to pick the view up from a kiosk's screen. lean-qr (and its SVG path
  // helper, loaded on first use) makes the code: the full build, not lean-qr/nano, which marks every code UTF-8 with
  // an ECI header that some readers mishandle (a link is plain ASCII). Without a link (a developer's page, whose
  // address a phone cannot open) it says so instead. A native modal dialog like About; a click outside closes it too.
  let dialog: HTMLDialogElement;
  let link = $state<string>();
  let imported = $state<string[]>([]); // imported colormaps the view uses, quoted names
  let code = $state<{ size: number; path: string }>();

  export async function show(href: string | undefined, maps: string[]) {
    [link, imported, code] = [href, maps, undefined];
    dialog.showModal();
    if (!href) return;
    const [{ generate, correction }, { toSvgPath }] = await Promise.all([import('lean-qr'), import('lean-qr/extras/svg')]);
    const qr = generate(href, { minCorrectionLevel: correction.M }); // M: denser than L, but survives glare
    if (link === href) code = { size: qr.size, path: toSvgPath(qr) };
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions: Escape closes it natively -->
<dialog data-no-shot bind:this={dialog} aria-labelledby="qr-title" onclick={(e) => e.target === dialog && dialog.close()}>
  <header>
    <h2 id="qr-title">Open this view on a phone</h2>
    <button aria-label="Close" onclick={() => dialog.close()}>✕</button>
  </header>
  {#if link}
    <p>Scan the code with your phone's camera.</p>
    <!-- Always black on white with a margin of four modules (the QR standard's quiet zone), whatever the theme:
         many readers miss light-on-dark codes. -->
    {#if code}
      <svg class="code" viewBox="-4 -4 {code.size + 8} {code.size + 8}" role="img" aria-label="QR code of the link to this view">
        <rect x="-4" y="-4" width={code.size + 8} height={code.size + 8} fill="#fff" />
        <path d={code.path} fill="#000" />
      </svg>
    {:else}
      <div class="code"></div>
    {/if}
    {#if imported.length}
      <p class="warning">
        This view uses your imported colormap {imported.join(' and ')}. The phone shows the default colors instead.
      </p>
    {/if}
  {:else}
    <p class="warning">
      This is a developer version: its address cannot be opened from a phone, so no QR code is made. The public site
      makes one.
    </p>
  {/if}
</dialog>

<style>
  dialog {
    pointer-events: auto; /* it sits in the HUD, which passes the pointer through */
    width: min(400px, calc(100vw / var(--zoom, 1) - 32px)); /* --zoom: see SettingsMenu */
    box-sizing: border-box;
    padding: 16px 20px;
    color: var(--fg);
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
    font-size: 14px;
    line-height: 1.45;
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.3);
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  h2 {
    margin: 0;
    font-size: 1.125rem;
  }
  p {
    margin: 6px 0;
  }
  .code {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    margin: 10px 0;
    shape-rendering: crispEdges;
  }
  .warning {
    color: var(--muted);
    font-size: 13px;
  }
  header button {
    font: inherit;
    color: var(--muted);
    background: none;
    border: 0;
    padding: 2px 6px;
    border-radius: 6px;
    cursor: pointer;
  }
  header button:hover {
    background: color-mix(in srgb, var(--fg) 10%, transparent);
  }
</style>
