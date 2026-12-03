import { parseColorMoves } from '../data/colormoves';
import type { Colormap } from '../viewports/colormaps';

// Built-in colormaps: every ColorMoves file in src/assets/colormaps (id = path without .json). Files in a
// subfolder form a group named after it (Francesca Samsel's maps); viridis and magma come first, then the groups.
const files = import.meta.glob<string>('../assets/colormaps/**/*.json', { eager: true, query: '?raw', import: 'default' });
const ORDER = ['viridis', 'magma'];
const GROUPS = ['cool', 'warm', 'neutral', 'structured', 'hue-cycling', 'discrete'];
const rank = (c: Colormap) =>
  ORDER.includes(c.id) ? ORDER.indexOf(c.id) : ORDER.length + 1 + GROUPS.indexOf(c.id.split('/')[0]);
const builtIn = Object.entries(files)
  .flatMap(([path, text]) => {
    const file = path.replace(/^.*\/colormaps\//, '').replace(/\.json$/, '');
    const folder = file.includes('/') ? file.split('/')[0] : undefined;
    const group = folder && folder[0].toUpperCase() + folder.slice(1);
    return parseColorMoves(text).maps.map((m, i) => ({ ...m, id: i ? `${file}-${i}` : file, group }));
  })
  .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

// The map a page starts with, and what stands in for an imported map that is removed or missing (a view or link that
// names one). Links do not depend on it: their default is COLORMAPS[0] (src/state/link.ts).
export const defaultColormap = builtIn.find((c) => c.id === 'cool/213b') ?? builtIn[0];

// Imported colormaps are kept in this browser only.
const KEY = 'hydroviewer.colormaps';
const load = (): Colormap[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
};
const save = (maps: Colormap[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(maps));
  } catch {
    // Storage unavailable (private window, blocked): the import still lasts for this visit.
  }
};

// Small plain objects (no typed arrays), so ordinary deep state is fine.
export const colormaps = $state({ builtIn, imported: load() });

export const findColormap = (id: string) => [...colormaps.imported, ...colormaps.builtIn].find((c) => c.id === id);

// Adds every map in a ColorMoves file, replacing imported maps of the same name. Throws on an unusable file.
export function importColormaps(text: string) {
  const { maps, warnings } = parseColorMoves(text, 'import:');
  addImported(maps);
  return { maps, warnings };
}

// Keeps these maps among the imported ones (a saved view carries its imported maps), replacing any of the same name.
export function addImported(maps: Colormap[]) {
  const ids = new Set(maps.map((m) => m.id));
  colormaps.imported = [...colormaps.imported.filter((c) => !ids.has(c.id)), ...maps];
  save(colormaps.imported);
}

export function removeColormap(id: string) {
  colormaps.imported = colormaps.imported.filter((c) => c.id !== id);
  save(colormaps.imported);
}
