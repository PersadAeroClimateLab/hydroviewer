# Undo and redo: scope (2026-12-04), built the same day

## What a step holds

The shared state (`src/state/shared.svelte.ts`) less what is not "what the viewer shows":

| Undoable | Not undoable, and why |
|---|---|
| The globes: each one's pick, year and own look; adding, removing, detaching | `insetLeft/Top/Bottom`: layout |
| `focus`, `selected` | A globe's `node`: it follows the pick as data loads |
| Metric, colormap, reverse, background, column colors | `spin`, `trackball`: how the globes move |
| Stippling, dot size, column height and multiplier, thresholds, color ranges | The camera (decided: navigation, not an edit; the spin moves it constantly) |

Also not: panes open or closed, legend and orientation-symbol positions, interface size, bars under the globes,
imported colormaps (localStorage). Opening a saved view or a pasted link is one step (it can be undone); the link
the page opened with is where the history starts.

## Storage: whole snapshots

`src/state/history.ts`: `{ past, future }` of whole snapshots, at most 50 (`LIMIT`, the oldest dropped); a new change
clears `future`. About 1-2 KB a step (colormaps are small and replaced, never edited in place), so under 100 KB.
Rejected: commands with inverses (every control, about 40 places, would need one, and a new control could silently
break undo); diffs between snapshots (memory that does not matter, for more code); `save()`/`restore()` from saved
views (they renumber globe ids, which rebuilds the stage's globes, and validate against the catalog with a notice).

## Recording

One `$effect` in `App.svelte` reads the undoable fields (so `spin` or the insets do not wake it), snapshots them and
compares `key()` (JSON with colormaps by id and without `node`) with the last recorded state. A difference starts a
500 ms settle timer (`SETTLE`); when it runs out, the last recorded state goes onto `past`. So a slider, a range thumb,
the color wheel or the year needle dragged, or quick ◀ ▶ clicks, are one step, and a thumb dragged back to where it
was is none. Undo first records a change still settling, so it undoes that change.

## Restoring

`Object.assign(shared, structuredClone(entry))`, keeping globe ids and nodes: datasets stay loaded, so the stage keeps
its globes and nothing reloads. The effect then sees the recorded key again and records nothing.

## Interface

↶ ↷ first in the top row (from 1060 px; below, in the gear menu with the other moved tools), disabled at an end and
while a GIF or MP4 is made. Tooltips and labels name the change: "Undo adding a globe", "Redo year", "Undo background
and color range", "Undo 3 changes" (`describe()`; the selection is named only when nothing else changed, since adding
or detaching a globe also moves the focus). Keys: Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z and Ctrl+Y, except in text fields
(they keep the browser's own undo); sliders and switches do not count as text fields.

## Built (2026-12-04)

As scoped; about 120 lines in `history.ts` and `App.svelte`, 4 tests in `tests/history.test.ts` (each checked by
breaking the code once). Checked in the browser tool at 1440 x 900: Spin off made no step; a metric, an added globe
(after its data loaded, still one step) and three quick year clicks (one step) undone by Ctrl+Z and the button in
turn, with the tooltips above; three Shift+Ctrl+Z redid them all; an undo followed by a new change disabled redo; the
globes drew normally after each; no console errors. At 1000 px both are in the gear menu.

Found on the way: the top row needs 1060 px with the two buttons and already ran past the page's right edge below
~990 px without them (the 840 px breakpoint of 2026-11 no longer held after later tools), so `compact` is now
`(max-width: 1059px)`.

Edge left as is: an imported colormap removed after a step still comes back with that step and draws, though the
picker no longer lists it.
