import type { SharedState } from './shared.svelte';

// Undo and redo of what the viewer shows (docs/llm/UNDO_PLAN.md): whole snapshots of the undoable part of the shared
// state, at most LIMIT back. Colormaps are replaced, never edited in place, so a snapshot is small (about 1-2 KB).
// Not undoable: the insets (layout), spin and trackball (how the globes move), the camera (decided 2026-12-04), panes,
// positions and imported colormaps. Plain functions with type-only imports, so tests run them in Node.

export const LIMIT = 50;

export type Entry = Pick<
  SharedState,
  | 'metric'
  | 'colormap'
  | 'reverse'
  | 'background'
  | 'blackCoastlines'
  | 'columnColormap'
  | 'columnsByStatistic'
  | 'stipple'
  | 'stippleSize'
  | 'columnScale'
  | 'columnMultiplier'
  | 'thresholds'
  | 'ranges'
  | 'columnRanges'
  | 'globes'
  | 'focus'
  | 'selected'
>;

export interface History {
  past: Entry[]; // oldest first
  future: Entry[]; // next first
}

export const empty = (): History => ({ past: [], future: [] });

// What a change is compared by: colormaps by id, and without the globes' loaded nodes, which follow their picks on
// their own (a load finishing is not a change).
const plain = (k: string, v: unknown) =>
  k === 'node' ? undefined : k === 'colormap' || k === 'columnColormap' ? ((v as { id: string } | null)?.id ?? null) : v;
export const key = (e: Entry) => JSON.stringify(e, plain);
const same = (x: unknown, y: unknown) => JSON.stringify(x, plain) === JSON.stringify(y, plain);

// A change settled: `before` is the state it replaced. Anything that was undone can no longer be redone.
export const record = (h: History, before: Entry, limit = LIMIT): History => ({ past: [...h.past, before].slice(-limit), future: [] });

// One step back or forward from `current`: the state to show and the history after it, or undefined at an end.
export function undo(h: History, current: Entry): { history: History; state: Entry } | undefined {
  const state = h.past.at(-1);
  return state && { history: { past: h.past.slice(0, -1), future: [current, ...h.future] }, state };
}
export function redo(h: History, current: Entry): { history: History; state: Entry } | undefined {
  const state = h.future[0];
  return state && { history: { past: [...h.past, current], future: h.future.slice(1) }, state };
}

// What going from `a` to `b` changes, in words for the buttons' tooltips ("colormap", "adding a globe"); the same
// change named once, in the order listed.
export function describe(a: Entry, b: Entry): string {
  const parts: string[] = [];
  const add = (changed: boolean, what: string) => changed && !parts.includes(what) && parts.push(what);
  if (a.globes.length !== b.globes.length) add(true, b.globes.length > a.globes.length ? 'adding a globe' : 'removing a globe');
  else
    a.globes.forEach((g, i) => {
      const h = b.globes[i];
      add(!same(g.selection, h.selection), 'data pick');
      add(g.year !== h.year, 'year');
      add(!same(g.look, h.look), 'globe look');
    });
  add(a.metric !== b.metric, 'metric');
  add(a.colormap.id !== b.colormap.id || a.reverse !== b.reverse, 'colormap');
  add(a.columnColormap?.id !== b.columnColormap?.id || a.columnsByStatistic !== b.columnsByStatistic, 'column colors');
  add(a.background !== b.background, 'background');
  add(a.blackCoastlines !== b.blackCoastlines, 'coastlines');
  add(a.stipple !== b.stipple, 'stippling');
  add(a.stippleSize !== b.stippleSize, 'dot size');
  add(a.columnScale !== b.columnScale || a.columnMultiplier !== b.columnMultiplier, 'column height');
  add(!same(a.thresholds, b.thresholds), 'threshold');
  add(!same(a.ranges, b.ranges) || !same(a.columnRanges, b.columnRanges), 'color range');
  // Adding, removing or detaching a globe also moves the focus: the selection is named only when it is all that changed.
  add(!parts.length && (a.focus !== b.focus || !same(a.selected, b.selected)), 'selection');
  return parts.length > 2 ? `${parts.length} changes` : parts.join(' and ') || 'change';
}
