<script module lang="ts">
  // How each stippled statistic is computed (prep/bucket.py, `Spread`), in one sentence by statistic id, for the
  // pictures' notes; the dialog below says the same at more length. Keep the two in step.
  export const HOW: Record<string, string> = {
    agreement:
      'Agreement: the share of runs whose change from the historical average (1961–1990) has the more common sign, from 0.5 (half increased, half decreased) to 1 (all changed in the same direction).',
    spread: "Spread: the standard deviation of the runs' changes from the historical average (1961–1990).",
  };
</script>

<script lang="ts">
  // How agreement and spread are calculated, from the info button beside the legend's stippling word. A native modal
  // dialog like About (Escape closes it); a click outside it closes it too.
  let dialog: HTMLDialogElement;
  export const show = () => dialog.showModal();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions: Escape closes it natively -->
<dialog data-no-shot bind:this={dialog} aria-labelledby="stat-info-title" onclick={(e) => e.target === dialog && dialog.close()}>
  <header>
    <h2 id="stat-info-title">Agreement and spread</h2>
    <button aria-label="Close" onclick={() => dialog.close()}>✕</button>
  </header>
  <h3>Agreement</h3>
  <p>
    The share of runs whose change from the historical average has the more common sign. It ranges from 0.5 to 1: 0.5
    means half the runs increased and half decreased, and 1 means every run changed in the same direction.
  </p>
  <h3>Spread</h3>
  <p>The standard deviation of the runs' changes.</p>
  <h3>How they are calculated</h3>
  <p>
    Both statistics are calculated for each grid cell and year separately, across a set of runs: the members of a
    model's ensemble or, for the multi-model mean, each model's ensemble mean. If a single member is selected, the
    stippling and columns still use the full ensemble to calculate the distribution.
  </p>
  <p>A run's change is its value minus its own historical average (1961–1990).</p>
  <p class="note">Dots mark cells where the value is at or above the threshold set in the gear menu.</p>
</dialog>

<style>
  dialog {
    pointer-events: auto; /* it sits in the HUD, which passes the pointer through */
    width: min(420px, calc(100vw / var(--zoom, 1) - 32px)); /* --zoom: see SettingsMenu */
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
  h3 {
    margin: 14px 0 4px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  p {
    margin: 6px 0;
  }
  .note {
    margin-top: 14px;
    color: var(--muted);
    font-size: 12px;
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
