<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { copy } from './contact';
  import { nodeKey, openNode, type Catalog } from './data/catalog';
  import type { Dataset } from './data/cmip6';
  import { createTree } from './data/tree';
  import { addImported, colormaps, defaultColormap, findColormap, importColormaps, removeColormap } from './state/colormaps.svelte';
  import { add, copyLook, focused, MAX_GLOBES, pick, remove, timed, type Globe, type Look } from './state/globes';
  import { describe, empty, key, record, redo, undo, type Entry } from './state/history';
  import { COLUMN_MULTIPLIER, COLUMN_SCALE, DEFAULTS, STIPPLE_SIZE, shared } from './state/shared.svelte';
  import { decodeLink, encodeLink } from './state/link';
  import { isSavedView, restore, save, type SavedView, type View } from './state/snapshot';
  import { draggable, type Offset } from './ui/draggable';
  import DataTree from './ui/DataTree.svelte';
  import MetricPane from './ui/MetricPane.svelte';
  import About from './ui/About.svelte';
  import StatInfo, { HOW } from './ui/StatInfo.svelte';
  import QrLink from './ui/QrLink.svelte';
  import CameraMenu from './ui/CameraMenu.svelte';
  import ColorPicker from './ui/ColorPicker.svelte';
  import ColormapPicker from './ui/ColormapPicker.svelte';
  import ColorScale from './ui/ColorScale.svelte';
  import Gnomon from './ui/Gnomon.svelte';
  import SettingsMenu from './ui/SettingsMenu.svelte';
  import ViewportHost from './ui/ViewportHost.svelte';
  import { download, fieldPng } from './viewports/exportPng';
  import { GIF, rotationGif } from './ui/rotationGif';
  import { rotationVideo, VIDEO, videoSizes, type VideoSize } from './ui/rotationVideo';
  import { screenshot } from './ui/screenshot';
  import { reversed, type Colormap } from './viewports/colormaps';
  import { FILL, globeStage, START, type Cell } from './viewports/globeStage';
  import { timeline } from './viewports/timeline';

  // Globes side by side with floating panels (docs/llm/MULTI_GLOBE_PLAN.md): a pane of the focused globe's metrics on
  // the left, the data tree (editing the focused globe) at the top, and a timeline of the selected metric's global
  // mean whose needle sets the year of the selected globes (all of them when none is). The catalog and the focused
  // globe's dataset are loaded before mounting (main.ts); the years are its node's (every mock node has the same).
  // `link`: the view link the page was opened with (or why it could not be read), applied once mounted.
  const {
    catalog,
    dataset: first,
    years,
    link,
  }: { catalog: Catalog; dataset: Dataset; years: [number, number]; link: { view?: SavedView; error?: string } } = $props();

  // A dataset per node, opened once and shared by the globes on it. Each globe's node follows its pick once that
  // has loaded (its `node` then changes and the views reload); a newer pick wins over a slow load. Not deep state:
  // datasets hold loaders and typed arrays.
  // svelte-ignore state_referenced_locally
  let datasets = $state.raw(new Map([[focused(shared).node, first]]));
  // svelte-ignore state_referenced_locally
  const tree = createTree(catalog);
  const opened = new Map<string, Promise<Dataset>>();
  const opening = new Map<number, string>(); // per globe, the node it waits for
  $effect(() => {
    for (const g of shared.globes) {
      const node = tree.node({ selection: g.selection, hover: {} });
      const key = nodeKey(node);
      if (key === g.node) opening.delete(g.id);
      if (key === g.node || opening.get(g.id) === key) continue;
      opening.set(g.id, key);
      if (!opened.has(key)) opened.set(key, datasets.get(key) ? Promise.resolve(datasets.get(key)!) : openNode(catalog, node).then((o) => o.dataset));
      const id = g.id;
      opened.get(key)!.then(
        (dataset) => {
          if (opening.get(id) !== key) return;
          if (!datasets.has(key)) datasets = new Map(datasets).set(key, dataset);
          const globe = shared.globes.find((x) => x.id === id);
          if (globe) globe.node = key;
        },
        (e) => {
          opened.delete(key);
          say(`Could not open ${key}: ${e instanceof Error ? e.message : e}`, true);
        },
      );
    }
  });
  // The focused globe's dataset (the last one loaded while its new pick loads) feeds the panes and the legend.
  // svelte-ignore state_referenced_locally
  let dataset = $state.raw(first);
  $effect(() => {
    const d = datasets.get(focused(shared).node);
    if (d) dataset = d;
  });
  const focus = $derived(focused(shared));
  // The look the colormap picker and the gear menu edit: the focused globe's own, or the shared one
  // (docs/llm/PER_GLOBE_LOOK_PLAN.md). The legend has a row per look, each editing its own color ranges.
  const edit: Look = $derived(focus.look ?? shared);
  const detached = $derived(shared.globes.some((g) => g.look));
  const looks = () => [shared, ...shared.globes.flatMap((g) => (g.look ? [g.look] : []))];
  const number = (g: Globe) => shared.globes.indexOf(g) + 1; // as the labels show while any globe is detached
  const toggleLook = (g: Globe) => {
    if (g.look) delete g.look;
    else {
      g.look = copyLook($state.snapshot(shared));
      if (shared.focus !== g.id) pickGlobe(g.id, false); // so the controls edit it
    }
  };

  // Where each globe's cell is, for its label; reported by the stage as the layout changes.
  let cells = $state<Cell[]>([]);
  const pickGlobe = (id: number, additive: boolean) => Object.assign(shared, pick(shared, id, additive));
  // color: the metric; stippling and columns: a statistic
  // The globes' orientation, for the orientation symbol (src/ui/Gnomon.svelte); four numbers, replaced each turn.
  let orientation = $state.raw<[number, number, number, number]>([0, 0, 0, 1]);
  const globe = globeStage((node) => datasets.get(node)?.metrics, pickGlobe, (c) => (cells = c), (q) => (orientation = q));
  const metric = $derived(dataset.metrics.find((m) => m.id === shared.metric) ?? dataset.metrics[0]);
  const statistic = (id: string) => metric.statistics.find((s) => s.id === id);
  const stipple = $derived(statistic(edit.stipple));
  const anyStipple = $derived(shared.globes.some((g) => (g.look ?? shared).stipple));
  // The stipple threshold: moved with the slider (per metric and statistic) or the statistic's default.
  const thresholdKey = $derived(`${metric.id}/${edit.stipple}`);
  const threshold = $derived(stipple ? (edit.thresholds[thresholdKey] ?? stipple.threshold) : 0);
  const fmt = (v: number, units: string) =>
    units.startsWith('fraction') ? `${Math.round(v * 100)}%` : `${Number(v.toPrecision(3))} ${units}`;
  // svelte-ignore state_referenced_locally
  const time = timeline(
    // By node, not the focused `dataset`, which follows a moment after the focus's node changes.
    (node, id) => {
      const d = datasets.get(node) ?? dataset;
      return (d.metrics.find((m) => m.id === id) ?? d.metrics[0]).series();
    },
    years,
    (year) => timed(shared).forEach((g) => (g.year = year)),
  );
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const downloadPng = async () =>
    download(
      await fieldPng(await metric.load(focus.year), shown(edit), edit.ranges[metric.id] ?? metric.range),
      `hydroviewer-${metric.id}-${focus.year}-${slug(edit.colormap.name)}${edit.reverse ? '-reversed' : ''}.png`,
    );

  // The metric pane: open on wide screens, where the globe centres right of it; on phones it starts closed and
  // covers the page when opened, so it takes no room from the globe.
  const narrow = matchMedia('(max-width: 720px)');
  let wide = $state(!narrow.matches);
  const max = $derived(wide ? MAX_GLOBES.wide : MAX_GLOBES.narrow);
  const addGlobe = () => Object.assign(shared, add(shared, max));
  const removeGlobe = (id: number) => Object.assign(shared, remove(shared, id));
  narrow.addEventListener('change', () => (wide = !narrow.matches));
  // The top row has room for every tool from 1060 px (with the metric pane and tree chip beside them; measured
  // 2026-12-04 with undo and redo, the row was already past the edge below ~990 px without them); below it undo, redo,
  // Copy link, the QR code, the camera and Turn north up move into the gear menu.
  const compact = matchMedia('(max-width: 1059px)');
  let roomy = $state(!compact.matches);
  compact.addEventListener('change', () => (roomy = !compact.matches));
  let paneOpen = $state(!narrow.matches);

  // Interface size, up to twice as large for touch-screen kiosks (5 ft wide and more): the panels, menus and globe
  // labels are drawn `ui` times larger with CSS `zoom`; the globes' canvas is not zoomed, so it keeps its full
  // resolution. A setting of the device, kept in this browser, not in saved views or links. The breakpoints (`narrow`,
  // `compact`, the CSS media queries) stay on the screen's width, so a size above 1 is meant for screens wider than
  // 1060 px times it.
  const UI_SCALE = { min: 1, max: 2, step: 0.1 };
  const UI_KEY = 'hydroviewer.uiScale';
  let ui = $state((() => {
    try {
      const v = Number(localStorage.getItem(UI_KEY));
      return v >= UI_SCALE.min && v <= UI_SCALE.max ? v : UI_SCALE.min;
    } catch {
      return UI_SCALE.min;
    }
  })());
  // The slider's value while it is dragged: applied on release, since the menu holding it grows with it and the
  // thumb would move under the pointer (arrow keys apply each step).
  let uiPending = $state<number>();
  const setUi = (v: number) => {
    uiPending = undefined;
    if (v === ui) return;
    ui = v;
    resetPanels(); // their offsets are in the panels' own (zoomed) pixels
    try {
      localStorage.setItem(UI_KEY, String(v));
    } catch {
      // Storage unavailable: the setting lasts for this visit.
    }
  };

  // The panels' sizes below are in their own pixels; the insets are the stage's, which `ui` times larger.
  let paneWidth = $state(0);
  const HUD_PADDING = 16;
  $effect(() => {
    shared.insetLeft = paneOpen && wide ? (paneWidth + HUD_PADDING) * ui : 0;
  });

  // The data tree: closed, a chip reading out the selection; open, a pane under the top row, and the globe centres
  // below it (on phones it covers the page instead).
  let treeOpen = $state(false);
  let treeBottom = $state(0);
  let chipBottom = $state(0);
  $effect(() => {
    shared.insetTop = ((treeOpen && wide ? treeBottom : chipBottom) + 8) * ui;
  });
  // The timeline: no row of globes sits behind it.
  let timeHeight = $state(0);
  $effect(() => {
    shared.insetBottom = (timeHeight + HUD_PADDING + 8) * ui;
  });

  // A short message over the globe: import results and errors.
  let notice = $state<{ text: string; error?: boolean }>();
  let noticeTimer = 0;
  const say = (text: string, error = false) => {
    notice = { text, error };
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = undefined), error ? 8000 : 5000);
  };

  // Reads a ColorMoves export (from the menu or dropped on the page) and switches to its first map.
  const importFile = async (file: File) => {
    try {
      const { maps, warnings } = importColormaps(await file.text());
      edit.colormap = findColormap(maps[0].id)!;
      say([`Imported ${maps.map((m) => m.name).join(', ')}.`, ...warnings].join(' '));
    } catch (e) {
      say(`Could not import ${file.name}: ${e instanceof Error ? e.message : e}`, true);
    }
  };
  // Saved views (src/state/snapshot.ts): the globes' picks and years, the settings, colormaps (imported ones whole)
  // and the globes' orientation and zoom, which the stage reports and sets through events on its canvas.
  const stageCanvas = () => main.querySelector<HTMLCanvasElement>('.stage canvas')!;
  const currentView = () => new Promise<View>((done) => stageCanvas().dispatchEvent(new CustomEvent('view', { detail: done })));
  const saveView = async () => {
    const file = save($state.snapshot(shared), await currentView(), catalog.dataset?.label);
    download(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }), `hydroviewer-view-${metric.id}-${focus.year}.json`);
  };
  // A link to this view (src/state/link.ts): this page's address without its query (a link names no bucket) and the
  // view as its fragment, and the imported colormaps it names (by name only, so others lack them).
  const viewLink = async () => {
    const url = new URL(location.href);
    url.search = '';
    url.hash = await encodeLink(save($state.snapshot(shared), await currentView()));
    const imported = [...new Set(looks().flatMap((l) => [l.colormap, l.columnColormap]).filter((c) => c?.id.startsWith('import:')).map((c) => `"${c!.name}"`))];
    return { href: url.href, imported };
  };
  const copyLink = async () => {
    try {
      const { href, imported } = await viewLink();
      await copy(href);
      say(
        imported.length
          ? `Link copied. It names your imported colormap ${imported.join(' and ')}: others get the default colors unless they import it too.`
          : 'Link copied.',
      );
    } catch (e) {
      say(`Could not copy the link: ${e instanceof Error ? e.message : e}`, true);
    }
  };
  // The link as a QR code, for a phone in front of a kiosk. Only on a public https page: a developer's page (localhost,
  // a private address, plain http) has an address no phone can open, so the window says so instead.
  let qr: ReturnType<typeof QrLink>;
  const local = location.protocol !== 'https:' || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]$)|\.local$/.test(location.hostname);
  const showQr = async () => {
    try {
      const { href, imported } = await viewLink();
      await qr.show(local ? undefined : href, imported);
    } catch (e) {
      say(`Could not make the QR code: ${e instanceof Error ? e.message : e}`, true);
    }
  };
  // A view link: the one the page opened with, and any pasted into this tab later (only the fragment changes).
  const openLink = (l: { view?: SavedView; error?: string }) => {
    if (l.error) say(`Could not open the link: ${l.error}`, true);
    else if (l.view) openView('the shared view', l.view);
  };
  onMount(() => openLink(link));
  const linkChanged = () =>
    decodeLink(location.hash).then(
      (view) => openLink({ view }),
      (e: unknown) => openLink({ error: e instanceof Error ? e.message : String(e) }),
    );
  const openView = (name: string, json: unknown) => {
    try {
      const r = restore(json, {
        catalog,
        years,
        maxGlobes: max,
        limits: { stippleSize: STIPPLE_SIZE, columnScale: COLUMN_SCALE, columnMultiplier: COLUMN_MULTIPLIER },
        defaults: DEFAULTS,
        view: START,
        initial: tree.initial().selection,
        findColormap,
      });
      const { view, imports, warnings, ...state } = r;
      if (imports.length) addImported(imports);
      Object.assign(shared, state, { globes: r.globes.map((g) => ({ ...g, node: '' })) }); // nodes follow as they load
      stageCanvas().dispatchEvent(new CustomEvent('setview', { detail: view }));
      say([`Opened ${name}.`, ...warnings].join(' '), warnings.length > 0);
    } catch (e) {
      say(`Could not open ${name}: ${e instanceof Error ? e.message : e}`, true);
    }
  };
  const readJson = async (file: File) => {
    try {
      return JSON.parse(await file.text()) as unknown;
    } catch {
      return undefined;
    }
  };
  // A file from the menu or dropped on the page: a saved view, or else a colormap export.
  const openFile = async (file: File) => {
    const json = await readJson(file);
    if (isSavedView(json)) openView(file.name, json);
    else importFile(file);
  };
  // Undo and redo (src/state/history.ts, docs/llm/UNDO_PLAN.md): a change is recorded once nothing has changed for
  // SETTLE ms, so a slider's drag, a range thumb or quick year steps are one step. The first state seen (after a link's
  // view is applied on mount, so opening a link is not a step) is where the history starts. Restoring keeps the globes'
  // ids and loaded nodes, so the stage keeps its globes and nothing reloads.
  const SETTLE = 500;
  const entry = (): Entry =>
    $state.snapshot({
      metric: shared.metric,
      colormap: shared.colormap,
      reverse: shared.reverse,
      background: shared.background,
      blackCoastlines: shared.blackCoastlines,
      columnColormap: shared.columnColormap,
      columnsByStatistic: shared.columnsByStatistic,
      stipple: shared.stipple,
      stippleSize: shared.stippleSize,
      columnScale: shared.columnScale,
      columnMultiplier: shared.columnMultiplier,
      thresholds: shared.thresholds,
      ranges: shared.ranges,
      columnRanges: shared.columnRanges,
      globes: shared.globes,
      focus: shared.focus,
      selected: shared.selected,
    });
  let history = $state.raw(empty());
  let settled: Entry | undefined; // the state shown, as last recorded
  let settledKey = '';
  let pending: Entry | undefined; // a change not settled yet
  let timer = 0;
  const settle = () => {
    clearTimeout(timer);
    if (!pending || !settled) return;
    history = record(history, settled);
    [settled, settledKey, pending] = [pending, key(pending), undefined];
  };
  $effect(() => {
    const now = entry();
    const k = key(now);
    if (!settled) return void ([settled, settledKey] = [now, k]);
    clearTimeout(timer);
    pending = k === settledKey ? undefined : now; // back where it was (a thumb dragged back): nothing to record
    if (pending) timer = setTimeout(settle, SETTLE);
  });
  const travel = (go: typeof undo) => {
    if (shooting) return;
    settle(); // a change still settling is undone first
    const r = settled && go(history, settled);
    if (!r) return;
    [history, settled, settledKey] = [r.history, r.state, key(r.state)];
    Object.assign(shared, structuredClone(r.state));
  };
  const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);
  const keys = { undo: mac ? '⌘Z' : 'Ctrl+Z', redo: mac ? '⇧⌘Z' : 'Ctrl+Y' };
  // Named by what they change back or again (`settled` changes only with `history`).
  const undoLabel = $derived(history.past.length && settled ? `Undo ${describe(history.past.at(-1)!, settled)}` : 'Undo');
  const redoLabel = $derived(history.future.length && settled ? `Redo ${describe(settled, history.future[0])}` : 'Redo');
  // Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z and Ctrl+Y, except while typing, where the field keeps the browser's own undo.
  const typing = (t: EventTarget | null) =>
    (t instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button'].includes(t.type)) ||
    t instanceof HTMLTextAreaElement ||
    (t instanceof HTMLElement && t.isContentEditable);
  const undoKeys = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || typing(e.target)) return;
    const k = e.key.toLowerCase();
    if (k === 'z') travel(e.shiftKey ? redo : undo);
    else if (k === 'y' && !e.shiftKey) travel(redo);
    else return;
    e.preventDefault();
  };
  // The stage's own color (light or dark theme) for the color input while no background is picked; the input needs
  // '#rrggbb', which the theme's values are.
  const themeBackground = () => getComputedStyle(document.documentElement).getPropertyValue('--stage-inner').trim();
  const removeMap = (id: string) => {
    removeColormap(id);
    for (const l of looks()) {
      if (l.colormap.id === id) l.colormap = defaultColormap;
      if (l.columnColormap?.id === id) l.columnColormap = null;
    }
  };

  // The legend and the orientation symbol can be dragged anywhere over the globes; where they were left is kept in
  // this browser.
  const storedOffset = (key: string): Offset => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '') as Offset;
    } catch {
      return { x: 0, y: 0 };
    }
  };
  const storeOffset = (key: string, at: Offset) => {
    try {
      localStorage.setItem(key, JSON.stringify(at));
    } catch {
      // Storage unavailable: the position lasts for this visit.
    }
  };
  const LEGEND_KEY = 'hydroviewer.legend';
  const GNOMON_KEY = 'hydroviewer.gnomon';
  let legendAt = $state(storedOffset(LEGEND_KEY));
  let gnomonAt = $state(storedOffset(GNOMON_KEY));
  $effect(() => storeOffset(LEGEND_KEY, legendAt));
  $effect(() => storeOffset(GNOMON_KEY, gnomonAt));
  const resetLegend = () => (legendAt = { x: 0, y: 0 });
  const resetPanels = () => {
    resetLegend();
    gnomonAt = { x: 0, y: 0 };
  };

  // A look's map colormap as drawn: the globes reverse it the same way.
  const shown = (l: Look) => (l.reverse ? reversed(l.colormap) : l.colormap);
  // The legend's rows: the shared look with the globes that follow it (if any do), then each detached globe's.
  const rows = $derived.by(() => {
    const following = shared.globes.filter((g) => !g.look);
    const name = (gs: Globe[]) => `${gs.length > 1 ? 'Globes' : 'Globe'} ${gs.map(number).join(', ')}`;
    return [
      ...(following.length ? [{ key: 'shared', name: `${name(following)}${detached ? ' (shared)' : ''}`, look: shared as Look, globe: following[0] }] : []),
      ...shared.globes.flatMap((g) => (g.look ? [{ key: String(g.id), name: name([g]), look: g.look, globe: g }] : [])),
    ];
  });
  // A look's stippling in one word for the legends ("Agreement", "Spread", from the statistic's id) and in full for
  // their hover and the PNG's notes. The full wording comes from `globe`'s node ("of 10 models", "of 50 members").
  const stippling = (look: Look, globe: Globe) => {
    const m = (datasets.get(globe.node) ?? dataset).metrics.find((x) => x.id === metric.id) ?? metric;
    const st = m.statistics.find((s) => s.id === look.stipple);
    if (!st) return undefined;
    const t = fmt(look.thresholds[`${m.id}/${st.id}`] ?? st.threshold, st.units);
    const columns = shared.columnScale > 0;
    const colored = look.columnsByStatistic ? ', colored by it' : '';
    return {
      id: st.id,
      statistic: st,
      key: `${m.id}/${st.id}`,
      word: st.id[0].toUpperCase() + st.id.slice(1),
      full: `Stippling: ${st.name.toLowerCase()}, dots where ≥ ${t}${columns ? `; columns: height ∝ value${colored}, tallest at ≥ ${fmt(st.range[1], st.units)}` : ''}.`,
    };
  };
  // Under each globe (an experiment): every globe shows its own look's color bar below it, instead of the panel.
  let under = $state(false);
  // Written under the timeline in the pictures: the full stippling descriptions, then how each statistic stippled is
  // calculated (once, however many looks stipple it).
  const notes = $derived.by(() => {
    const used = rows.flatMap((r) => {
      const s = stippling(r.look, r.globe);
      return s ? [{ s, line: `${detached ? `${r.name}: ` : ''}${s.full}` }] : [];
    });
    const how = [...new Set(used.map((u) => u.s.id))].flatMap((id) => (HOW[id] ? [HOW[id]] : []));
    return [...used.map((u) => u.line), ...how];
  });
  let about: ReturnType<typeof About>;
  let statInfo: ReturnType<typeof StatInfo>;
  // The camera: a picture of the globes with their labels, the legend and the timeline (src/ui/screenshot.ts).
  let main: HTMLElement;
  let shooting = $state(false);
  const northUp = () => stageCanvas().dispatchEvent(new Event('northup'));
  const savePicture = async () => {
    shooting = true; // also drops the selection's highlight from the picture (class:shooting)
    await tick();
    try {
      const keep = [...main.querySelectorAll('.cell, .cell-legend, .legend, .time, .gnomon')];
      const blob = await screenshot(main, keep, `Hydroviewer · ${metric.name}, ${metric.units}`, notes);
      download(blob, `hydroviewer-${metric.id}-${focus.year}.png`);
    } catch (e) {
      say(`Could not save the picture: ${e instanceof Error ? e.message : e}`, true);
    } finally {
      shooting = false;
    }
  };
  // The rotations (GIF, MP4 in 1080p or 4K): the page is held still (a cover with the progress and Cancel) while the
  // globes turn.
  let recording = $state<{ what: string; done: number; total: number; abort: AbortController }>();
  const saveRotation = async (kind: 'GIF' | VideoSize) => {
    const what = kind === 'GIF' ? 'GIF' : kind === '4K' ? '4K MP4' : 'MP4';
    const abort = new AbortController();
    recording = { what, done: 0, total: 0, abort };
    shooting = true;
    await tick();
    try {
      const keep = [...main.querySelectorAll('.cell, .cell-legend, .legend, .time')];
      const heading = `Hydroviewer · ${metric.name}, ${metric.units}`;
      const progress = (done: number, total: number) => recording && Object.assign(recording, { done, total });
      const blob = await (kind === 'GIF'
        ? rotationGif(main, keep, heading, notes, progress, abort.signal)
        : rotationVideo(main, keep, heading, notes, kind, progress, abort.signal));
      download(blob, `hydroviewer-${metric.id}-${focus.year}${kind === '4K' ? '-4k' : ''}.${kind === 'GIF' ? 'gif' : 'mp4'}`);
    } catch (e) {
      if (!abort.signal.aborted) say(`Could not make the ${what}: ${e instanceof Error ? e.message : e}`, true);
    } finally {
      shooting = false;
      recording = undefined;
    }
  };
  const saveGif = () => saveRotation('GIF');
  // Each size offered only where this browser can encode it (none: no MP4, decided 2026-12-04).
  let sizes = $state<VideoSize[]>([]);
  onMount(() => void videoSizes().then((s) => (sizes = s)));
  // The tools that leave the top row on smaller screens (`roomy`), as gear menu entries.
  const compactActions = $derived([
    { label: undoLabel, note: keys.undo, run: () => travel(undo), disabled: !history.past.length || shooting },
    { label: redoLabel, note: keys.redo, run: () => travel(redo), disabled: !history.future.length || shooting },
    { label: 'Copy link', note: 'A link to this view', run: copyLink },
    { label: 'QR code', note: 'Open this view on a phone', run: showQr },
    { label: 'Picture (PNG)', note: 'The globes as they are now', run: savePicture, disabled: shooting },
    { label: 'Rotation (GIF)', note: `One full turn, a ${GIF.seconds} s loop`, run: saveGif, disabled: shooting },
    ...sizes.map((size) => ({
      label: `Rotation (MP4, ${size})`,
      note: `One full turn, ${VIDEO.seconds} s`,
      run: () => saveRotation(size),
      disabled: shooting,
    })),
    { label: 'Turn north up', note: 'Upright around the point facing you', run: northUp, disabled: !shared.trackball },
  ]);
  const step = (by: number) => {
    const year = Math.min(years[1], Math.max(years[0], focus.year + by));
    timed(shared).forEach((g) => (g.year = year));
  };
</script>

<!-- A color bar on the metric's display range, its color range moved on the bar itself; moved ranges kept by metric. -->
{#snippet scale(title: string, colormap: Colormap, moved: Record<string, [number, number]>, label: string, range: [number, number] = metric.range, key: string = metric.id)}
  <ColorScale
    {title}
    {colormap}
    min={range[0]}
    max={range[1]}
    value={moved[key] ?? range}
    {label}
    onchange={(v) => (moved[key] = v)}
    onreset={moved[key] ? () => delete moved[key] : undefined}
  />
{/snippet}

<!-- A look's color bar, its stippling in one line (in full on hover and in the PNG's notes) and, while the columns
     have a colormap of their own, their color bar. -->
<!-- The stippling by one word with its symbol, in full on hover (2026-12-04: the line it replaced stuck out), and an
     info button for how it is calculated; the pictures write both under the timeline. -->
{#snippet legend(title: string, look: Look, globe: Globe, label: string)}
  {@const s = stippling(look, globe)}
  {@const own = look.columnColormap}
  {@render scale(title, shown(look), look.ranges, label)}
  {#if s}
    <div class="extra" title={s.full}>
      <i class="dots" aria-hidden="true"></i>{s.word}
      {#if HOW[s.id]}
        <button data-no-shot class="info" aria-label="How {s.id} is calculated" title="How {s.id} is calculated" onclick={() => statInfo.show()}>
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" stroke-width="1.5" />
            <circle cx="8" cy="4.9" r="1" fill="currentColor" /><rect x="7.25" y="6.9" width="1.5" height="4.6" rx="0.5" fill="currentColor" />
          </svg>
        </button>
      {/if}
    </div>
  {/if}
  {#if s && shared.columnScale > 0 && look.columnsByStatistic}
    <!-- Colored by the statistic: its own bar on its display range, in the columns' colormap or the map's. -->
    <div class="extra">
      {@render scale(
        `Column colors: ${s.statistic.name.toLowerCase()}, ${s.statistic.units}`,
        own ?? shown(look),
        look.columnRanges,
        `Column ${label.toLowerCase()}`,
        s.statistic.range,
        s.key,
      )}
    </div>
  {:else if s && shared.columnScale > 0 && own && own.id !== look.colormap.id}
    <div class="extra">
      {@render scale(`Column colors: ${metric.name.toLowerCase()}, ${metric.units}`, own, look.columnRanges, `Column ${label.toLowerCase()}`)}
    </div>
  {/if}
{/snippet}

<!-- Swaps the legend between one panel and a color bar under each globe. -->
{#snippet spread()}
  <button
    data-no-shot
    class="spread"
    aria-pressed={under}
    aria-label={under ? 'Legend in one panel' : 'Legend under each globe'}
    title={under ? 'Legend in one panel' : 'Legend under each globe'}
    onclick={() => (under = !under)}
  >
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="currentColor">
      {#if under}
        <rect x="2" y="3" width="12" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" />
        <rect x="4.5" y="6" width="7" height="1.5" /><rect x="4.5" y="9" width="7" height="1.5" />
      {:else}
        <circle cx="4" cy="5" r="2.5" /><circle cx="12" cy="5" r="2.5" />
        <rect x="1" y="10" width="6" height="2" /><rect x="9" y="10" width="6" height="2" />
      {/if}
    </svg>
  </button>
{/snippet}

<svelte:window onhashchange={linkChanged} onkeydown={undoKeys} />

<main
  bind:this={main}
  class:shooting
  style:--stage-inner={shared.background}
  style:--stage-outer={shared.background}
  ondragover={(e) => e.dataTransfer?.types.includes('Files') && e.preventDefault()}
  ondrop={(e) => {
    const file = e.dataTransfer?.files[0];
    if (!file) return;
    e.preventDefault();
    openFile(file);
  }}
>
  <div class="stage">
    <!-- Behind the (transparent) canvas: the selected globes' cells. Over it: each globe's label, just above the
         globe at the starting zoom (below, the legend would cover the left one); a click on it picks the globe like a
         click on the globe (Shift, Ctrl, Cmd add). -->
    {#each cells as c (c.id)}
      <div
        class="cell"
        class:selected={shared.selected.includes(c.id)}
        style:left="{c.x}px"
        style:top="{c.y}px"
        style:width="{c.width}px"
        style:height="{c.height}px"
      ></div>
    {/each}
    <ViewportHost viewport={globe} />
    {#each cells as c (c.id)}
      {@const g = shared.globes.find((x) => x.id === c.id)}
      {#if g}
        <div
          class="cell-label"
          class:selected={shared.selected.includes(c.id)}
          class:focus={c.id === shared.focus}
          style:zoom={ui !== 1 ? ui : null}
          style:left="{(c.x + c.width / 2) / ui}px"
          style:max-width="{(c.width - 8) / ui}px"
          style:top="{(c.y + c.height / 2 - (FILL * Math.min(c.width, c.height)) / 2 - 12) / ui}px"
        >
          <button
            class="name"
            aria-pressed={shared.selected.includes(c.id)}
            title="Click: move only this globe with the timeline (again: all). Shift-click: add or remove it."
            onclick={(e) => pickGlobe(c.id, e.shiftKey || e.ctrlKey || e.metaKey)}
          >
            {#if detached}<span class="num">{number(g)}</span>{/if}
            {tree.path({ selection: g.selection, hover: {} }).join(' › ')} · {g.year}
          </button>
          <!-- Detach: the globe gets a copy of the shared look and is drawn and edited on its own; again: back to the
               shared look. -->
          <button
            data-no-shot
            class="detach"
            class:own={g.look}
            aria-pressed={Boolean(g.look)}
            aria-label={g.look ? 'Use the shared colors and stippling' : 'Give this globe its own colors and stippling'}
            title={g.look ? 'Own colors and stippling: click to use the shared ones again' : 'Give this globe its own colors and stippling'}
            onclick={() => toggleLook(g)}
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" />
              <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
            </svg>
          </button>
          {#if shared.globes.length > 1}
            <button data-no-shot class="remove" aria-label="Remove this globe" title="Remove this globe" onclick={() => removeGlobe(c.id)}>×</button>
          {/if}
        </div>
      {/if}
    {/each}
    <!-- Each globe's own legend: its look's color bar, in the bottom right corner of its cell. -->
    {#if under}
      {#each cells as c (c.id)}
        {@const g = shared.globes.find((x) => x.id === c.id)}
        {#if g}
          <section
            class="panel cell-legend"
            aria-label="Legend of globe {number(g)}"
            style:zoom={ui !== 1 ? ui : null}
            style:--ui={ui !== 1 ? ui : null}
            style:left="{(c.x + c.width - 4) / ui}px"
            style:top="{(c.y + c.height - 4) / ui}px"
            style:max-width="{(c.width - 8) / ui}px"
          >
            <div>{@render legend(`${metric.name}, ${metric.units}`, g.look ?? shared, g, `Globe ${number(g)} color range`)}</div>
            {@render spread()}
          </section>
        {/if}
      {/each}
    {/if}
  </div>

  <div class="hud" class:pane-open={paneOpen && wide} class:tree-open={treeOpen} style:zoom={ui !== 1 ? ui : null} style:--zoom={ui !== 1 ? ui : null}>
    <MetricPane
      dataset={dataset}
      selected={metric.id}
      year={focus.year}
      bind:open={paneOpen}
      bind:width={paneWidth}
      onSelect={(id) => {
        shared.metric = id;
        if (!wide) paneOpen = false; // on phones the pane covers the globe
      }}
    />

    <DataTree
      {catalog}
      bind:open={treeOpen}
      bind:bottom={treeBottom}
      bind:chipBottom
      onAdd={addGlobe}
      canAdd={shared.globes.length < max}
    />

    <section class="panel tools" data-no-shot>
      {#if roomy}
        <button
          class="tool"
          aria-label={undoLabel}
          title={`${undoLabel} (${keys.undo})`}
          disabled={!history.past.length || shooting}
          onclick={() => travel(undo)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"
            />
          </svg>
        </button>
        <button
          class="tool"
          aria-label={redoLabel}
          title={`${redoLabel} (${keys.redo})`}
          disabled={!history.future.length || shooting}
          onclick={() => travel(redo)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13"
            />
          </svg>
        </button>
        <button class="tool" aria-label="Copy a link to this view" title="Copy a link to this view" onclick={copyLink}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"
            />
          </svg>
        </button>
        <button class="tool" aria-label="Show a QR code of the link to this view" title="Show a QR code of the link to this view" onclick={showQr}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <g fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" />
            </g>
            <g fill="currentColor"><rect x="14" y="14" width="3" height="3" /><rect x="18" y="18" width="3" height="3" /><rect x="14" y="19" width="2" height="2" /><rect x="19" y="14" width="2" height="2" /></g>
          </svg>
        </button>
        <CameraMenu busy={shooting} {sizes} onPicture={savePicture} onGif={saveGif} onVideo={saveRotation} />
        <button
          class="tool"
          aria-label="Turn north up"
          title="Turn north up"
          disabled={!shared.trackball}
          onclick={northUp}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path fill="currentColor" d="M12 2l4 10h-8z" />
            <path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" d="M8 12h8l-4 10z" />
          </svg>
        </button>
      {/if}
      <label class="switch">
        <input type="checkbox" role="switch" bind:checked={shared.spin} />
        <span class="switch-text">Spin</span>
      </label>
      <ColormapPicker
        label="Colormap"
        value={edit.colormap}
        reversed={edit.reverse}
        onchange={(c) => (edit.colormap = c!)}
      />
      <SettingsMenu
        onDownloadPng={downloadPng}
        onSaveView={saveView}
        onOpenView={async (file) => openView(file.name, await readJson(file))}
        onImport={importFile}
        imported={colormaps.imported}
        onRemove={removeMap}
        onAbout={() => about.show()}
        actions={roomy ? [] : compactActions}
      >
        {#if detached}
          <div class="setting editing">
            {focus.look ? `Colors and stippling of globe ${number(focus)} (its own)` : 'Colors and stippling shared by the globes'}
          </div>
        {/if}
        <label class="setting switch">
          Reverse colormap
          <input type="checkbox" role="switch" checked={edit.reverse} onchange={(e) => (edit.reverse = e.currentTarget.checked)} />
        </label>
        <label class="setting switch">
          Trackball rotation
          <input type="checkbox" role="switch" bind:checked={shared.trackball} />
        </label>
        <label class="setting">
          <span>Interface size <small>×{(uiPending ?? ui).toFixed(1)}</small></span>
          <input
            type="range"
            min={UI_SCALE.min}
            max={UI_SCALE.max}
            step={UI_SCALE.step}
            value={ui}
            oninput={(e) => (uiPending = Number(e.currentTarget.value))}
            onchange={(e) => setUi(Number(e.currentTarget.value))}
          />
        </label>
        <label class="setting">
          Stippling
          <select value={edit.stipple} onchange={(e) => (edit.stipple = e.currentTarget.value)}>
            <option value="">Off</option>
            {#each metric.statistics as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
          </select>
        </label>
        <label class="setting">
          <span>Threshold <small>{stipple ? `≥ ${fmt(threshold, stipple.units)}` : ''}</small></span>
          <input
            type="range"
            min={stipple?.extent[0] ?? 0}
            max={stipple?.extent[1] ?? 1}
            step={stipple ? (stipple.extent[1] - stipple.extent[0]) / 200 : 0.01}
            disabled={!stipple}
            value={threshold}
            oninput={(e) => (edit.thresholds[thresholdKey] = Number(e.currentTarget.value))}
          />
        </label>
        <label class="setting">
          <span>Dot size <small>one per {shared.stippleSize}°</small></span>
          <input
            type="range"
            min={STIPPLE_SIZE.min}
            max={STIPPLE_SIZE.max}
            step="0.5"
            disabled={!anyStipple}
            bind:value={shared.stippleSize}
          />
        </label>
        <label class="setting">
          <span>Column height <small>{Math.round(shared.columnScale * shared.columnMultiplier * 100)}% of radius</small></span>
          <input
            type="range"
            min={COLUMN_SCALE.min}
            max={COLUMN_SCALE.max}
            step="0.01"
            disabled={!anyStipple}
            bind:value={shared.columnScale}
          />
        </label>
        <div class="setting">
          <span>Height multiplier</span>
          <span class="stepper">
            <button
              aria-label="Lower the height multiplier"
              disabled={!anyStipple || shared.columnMultiplier <= COLUMN_MULTIPLIER.min}
              onclick={() => shared.columnMultiplier--}>−</button
            >
            <output>×{shared.columnMultiplier}</output>
            <button
              aria-label="Raise the height multiplier"
              disabled={!anyStipple || shared.columnMultiplier >= COLUMN_MULTIPLIER.max}
              onclick={() => shared.columnMultiplier++}>+</button
            >
          </span>
        </div>
        <div class="setting">
          <span aria-hidden="true">Column colors</span>
          <ColormapPicker
            label="Column colors"
            none="Same as map"
            value={edit.columnColormap}
            disabled={!stipple}
            onchange={(c) => (edit.columnColormap = c)}
          />
        </div>
        <label class="setting switch">
          Color columns by statistic
          <input
            type="checkbox"
            role="switch"
            checked={edit.columnsByStatistic}
            disabled={!stipple}
            onchange={(e) => (edit.columnsByStatistic = e.currentTarget.checked)}
          />
        </label>
        <button class="reset" onclick={resetPanels}>Reset legend and orientation positions</button>
        <div class="rule"></div>
        <div class="setting background">
          <span>Background Color</span>
          <span class="controls">
            <button class="reset" disabled={!shared.background} onclick={() => (shared.background = null)}>Default</button>
            <ColorPicker
              label="Background Color"
              value={shared.background}
              fallback={themeBackground()}
              onchange={(hex) => (shared.background = hex)}
            />
          </span>
        </div>
        <label class="setting switch">
          Black coastlines
          <input type="checkbox" role="switch" bind:checked={shared.blackCoastlines} />
        </label>
      </SettingsMenu>
    </section>

    <!-- svelte-ignore a11y_no_noninteractive_tabindex: focusable so arrow keys can move it -->
    <section
      class="panel legend"
      hidden={under}
      aria-label="Legend (drag or use arrow keys to move, double-click to reset)"
      tabindex="0"
      style:translate="{legendAt.x}px {legendAt.y}px"
      use:draggable={{ at: legendAt, move: (at) => (legendAt = at) }}
      ondblclick={(e) => !(e.target as Element).closest('input, button') && resetLegend()}
    >
      <!-- One row per look; with a globe detached, the metric heads the panel and each row names its globes. The
           stippling's wording comes from the row's first globe's node. -->
      <div>
        {#if detached}<div>{metric.name}, {metric.units}</div>{/if}
        {#each rows as row (row.key)}
          <div class="look" class:rows={detached}>
            {@render legend(detached ? row.name : `${metric.name}, ${metric.units}`, row.look, row.globe, detached ? `${row.name} color range` : 'Color range')}
          </div>
        {/each}
      </div>
      {@render spread()}
    </section>

    <!-- Floating, bottom right. Not in the GIF or MP4: their overlay is drawn once, so the symbol would stand still while the
         globes turn. -->
    <Gnomon
      q={orientation}
      onLevel={shared.trackball ? northUp : undefined}
      at={gnomonAt}
      move={(at) => (gnomonAt = at)}
      hidden={Boolean(recording)}
    />

    <About mock={catalog.mock ?? false} bind:this={about} />
    <StatInfo bind:this={statInfo} />
    <QrLink bind:this={qr} />

    {#if notice}
      <div data-no-shot class="panel notice" class:error={notice.error} role="status">{notice.text}</div>
    {/if}

    <section class="panel time" bind:offsetHeight={timeHeight}>
      <button aria-label="Previous year" disabled={focus.year <= years[0]} onclick={() => step(-1)}>◀</button>
      <div class="track"><ViewportHost viewport={time} /></div>
      <button aria-label="Next year" disabled={focus.year >= years[1]} onclick={() => step(1)}>▶</button>
    </section>
  </div>
  {#if recording}
    <div class="cover" data-no-shot style:zoom={ui !== 1 ? ui : null}>
      <div class="panel making" role="status">
        Making the {recording.what}… {recording.total ? `${recording.done} / ${recording.total}` : ''}
        <button class="reset" onclick={() => recording?.abort.abort()}>Cancel</button>
      </div>
    </div>
  {/if}
</main>

<style>
  main {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .stage {
    position: absolute;
    inset: 0;
    background: radial-gradient(circle at 50% 45%, var(--stage-inner), var(--stage-outer));
  }
  .cell {
    position: absolute;
    border-radius: 16px;
    pointer-events: none;
  }
  .shooting .cell.selected {
    background: none;
    box-shadow: none;
  }
  .cell.selected {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .cell-label {
    position: absolute;
    translate: -50% -100%;
    display: flex;
    font-size: 12px;
    color: var(--fg);
    background: color-mix(in srgb, var(--bg) 85%, transparent);
    border: 1px solid var(--border);
    border-radius: 999px;
  }
  .cell-label button {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .cell-label .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 2px 10px;
  }
  .cell-label .num {
    margin-right: 6px;
    font-variant-numeric: tabular-nums;
    opacity: 0.7;
  }
  .cell-label .detach {
    display: flex;
    align-items: center;
    padding: 0 4px;
    opacity: 0.6;
  }
  .cell-label .detach:last-child {
    padding-right: 10px;
  }
  .cell-label .detach.own {
    opacity: 1;
    color: var(--accent);
  }
  .cell-label.selected .detach.own {
    color: inherit;
  }
  .cell-label .detach:hover {
    opacity: 1;
  }
  .cell-label .remove {
    padding: 0 8px 0 2px;
    opacity: 0.7;
  }
  .cell-label .remove:hover {
    opacity: 1;
  }
  .cell-label.focus {
    font-weight: 600;
  }
  .cell-label.selected {
    color: var(--on-accent);
    background: var(--accent);
    border-color: var(--accent);
  }
  .shooting .cell-label.selected {
    color: var(--fg);
    background: color-mix(in srgb, var(--bg) 85%, transparent);
    border-color: var(--border);
  }

  /* Panels float over the globe; the empty middle passes pointer events through to it. */
  .hud {
    position: absolute;
    inset: 0;
    padding: 16px;
    display: grid;
    gap: 12px;
    /* The pane's column is as wide as the closed chip or the open pane; with the pane open, the panels below
       sit right of it (the globe is centred there too). */
    grid-template:
      'pane chip tools' auto
      '. notice .' 1fr
      'legend legend .' auto
      'time time time' auto / auto 1fr auto;
    pointer-events: none;
  }
  .hud.pane-open {
    grid-template:
      'pane chip tools' auto
      'pane notice .' 1fr
      'pane legend .' auto
      'pane time time' auto / auto 1fr auto;
  }
  /* The open data tree takes a row under the top one, right of the metric pane. */
  .hud.tree-open {
    grid-template:
      'pane chip tools' auto
      'tree tree tree' auto
      '. notice .' 1fr
      'legend legend .' auto
      'time time time' auto / auto 1fr auto;
  }
  .hud.pane-open.tree-open {
    grid-template:
      'pane chip tools' auto
      'pane tree tree' auto
      'pane notice .' 1fr
      'pane legend .' auto
      'pane time time' auto / auto 1fr auto;
  }
  /* A checkbox drawn as a switch: a track with a knob that slides right when on. */
  .tool {
    display: flex;
    padding: 4px;
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    border-radius: 6px;
    cursor: pointer;
  }
  .tool:hover:not(:disabled) {
    background: color-mix(in srgb, var(--fg) 10%, transparent);
  }
  .tool:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .switch {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
  }
  .switch input {
    appearance: none;
    position: relative;
    width: 30px;
    height: 18px;
    margin: 0;
    border-radius: 9px;
    background: var(--border);
    cursor: pointer;
    transition: background 0.15s;
  }
  .switch input::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--bg);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.3);
    transition: translate 0.15s;
  }
  .switch input:checked {
    background: var(--accent);
  }
  .switch input:checked::before {
    translate: 12px 0;
  }
  .switch input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .tools {
    grid-area: tools;
    justify-self: end;
    align-self: start;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 4px 4px 12px;
    z-index: 1; /* over the timeline */
  }
  .tools:has(:global([role='menu'])) {
    z-index: 2; /* while its gear menu is open, also over the legend (z-index 1, later in the page) */
  }
  select {
    font: inherit;
    margin-left: 6px;
    max-width: 14em;
  }
  .notice {
    grid-area: notice;
    justify-self: center;
    align-self: start;
    max-width: min(520px, 100%);
  }
  .notice.error {
    border-color: #d0342c;
  }
  .legend {
    grid-area: legend;
    position: relative;
    z-index: 1; /* above the other panels when dragged over them */
    cursor: grab;
    user-select: none;
    touch-action: none; /* a touch drag moves the legend, not the page */
    justify-self: start;
    align-self: end;
    font-size: 12px;
  }
  /* The orientation symbol floats over the rest, at first in the bottom right corner (by the timeline's foot). */
  .hud > :global(.gnomon) {
    position: absolute;
    right: 16px;
    bottom: 16px;
    z-index: 1;
  }
  .extra {
    margin-top: 6px;
    max-width: 220px;
  }
  .legend:not([hidden]),
  .cell-legend {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }
  .cell-legend {
    position: absolute;
    translate: -100% -100%;
    box-sizing: border-box;
    padding: 6px 8px;
  }
  /* With the interface enlarged, the bars under the globes have smaller text (asked for, 2026-12-03: 40% of its
     enlarged size at x2, 9.6 px on screen; the panel keeps its size); the bar and its thumbs keep the enlarged size.
     On screen the text eases from 12 px at x1 to 9.6 px at x2, so a step of the slider never makes it jump (it went
     from 12 to 5.3 px between x1 and x1.1). `--ui` is set on the bar with its zoom. */
  .cell-legend {
    font-size: calc(12px * (1.2 - 0.2 * var(--ui, 1)) / var(--ui, 1));
  }
  /* A shorter color bar under the globes than the panel's 200 px (ColorScale's width): at least 98 px, else as wide
     as its title, which so stays on one line where the cell has room (the slider's track takes no width of its own). */
  .cell-legend :global(.scale) {
    width: max-content;
    min-width: 98px;
    max-width: 100%;
  }
  .info {
    display: inline-flex;
    vertical-align: -0.12em;
    margin-left: 4px;
    padding: 1px;
    color: var(--muted);
    background: none;
    border: 0;
    border-radius: 50%;
    cursor: pointer;
  }
  .info:hover {
    color: var(--fg);
    background: color-mix(in srgb, var(--fg) 10%, transparent);
  }
  .spread {
    display: flex;
    margin: -2px -6px 0 0;
    padding: 3px;
    font: inherit;
    color: var(--muted);
    background: none;
    border: 0;
    border-radius: 4px;
    cursor: pointer;
  }
  .spread:hover {
    color: var(--fg);
    background: color-mix(in srgb, var(--fg) 10%, transparent);
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .stepper button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .stepper output {
    min-width: 2.2em;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .stepper button {
    font: inherit;
    color: var(--fg);
    background: none;
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 0 6px;
    cursor: pointer;
  }
  /* In em, so under the globes, where the text is smaller, it shrinks with it. */
  .dots {
    display: inline-block;
    width: 1.17em;
    height: 0.83em;
    margin-right: 0.5em;
    vertical-align: -0.08em;
    background: radial-gradient(circle, var(--fg) 0.13em, transparent 0.17em) 0 0 / 0.58em 0.42em;
  }
  .setting select,
  .setting input {
    max-width: 150px;
  }
  .setting small {
    color: var(--muted);
  }
  .reset {
    font: inherit;
    color: var(--accent);
    background: none;
    border: 0;
    padding: 4px 0 0;
    cursor: pointer;
  }
  .reset:disabled {
    color: var(--muted);
    cursor: default;
  }
  /* While a GIF or MP4 is made: nothing else can be touched (a drag or a new pick would change the frames still to come). */
  .cover {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    justify-items: center;
    align-items: start;
    padding-top: 80px;
    cursor: progress;
  }
  .making {
    display: flex;
    align-items: center;
    gap: 12px;
    cursor: default;
  }
  .making .reset {
    padding: 0;
  }
  .rule {
    border-top: 1px solid var(--border);
    margin: 6px 0;
  }
  /* Label, Default and swatch on one line; the open picker wraps onto its own line below. */
  .setting.background {
    flex-wrap: wrap;
    justify-content: flex-start;
  }
  .setting.background > span:first-child {
    margin-right: auto;
  }
  .background .controls {
    display: contents;
  }
  .background .reset {
    padding: 0;
  }
  .editing {
    color: var(--muted);
  }
  .look.rows {
    margin-top: 8px;
  }
  .setting {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 2px 0;
  }
  /* Centred, at most 960 px, and clear of the orientation symbol in the bottom right corner (102 px wide, 12 px
     apart; `--beside`): where centring would reach under it, narrower and moved left, by the right margin. (It covered
     the timeline's end, its ▶ too on phones, until 2026-12-04.) */
  .time {
    --beside: 114px;
    grid-area: time;
    justify-self: center;
    width: min(960px, 100% - var(--beside));
    margin-right: max(0px, 2 * var(--beside) + min(960px, 100% - var(--beside)) - 100%);
    box-sizing: border-box;
    display: flex;
    align-items: stretch;
    gap: 4px;
    padding: 8px 4px;
  }
  .track {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 104px;
  }
  .track :global([role='slider']:focus-visible) {
    outline: 2px solid var(--accent);
    border-radius: 6px;
  }
  .time button {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    border-radius: 6px;
    padding: 0 8px;
    cursor: pointer;
  }
  .time button:hover:not(:disabled) {
    background: color-mix(in srgb, var(--fg) 10%, transparent);
  }
  .time button:disabled {
    opacity: 0.35;
    cursor: default;
  }

  @media (max-width: 720px) {
    /* Phones: the data tree's chip gets its own row; the open tree and metric pane cover the page instead. */
    .tools {
      gap: 4px;
      padding: 4px;
    }
    /* No room for the switch's word beside the colormap: screen readers still read it. */
    .switch-text {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .hud,
    .hud.tree-open {
      padding: 12px;
      grid-template:
        'pane tools' auto
        'chip chip' auto
        'notice notice' 1fr
        'legend .' auto
        'time time' auto / minmax(0, 1fr) auto;
    }
    .track {
      height: 88px;
    }
  }
</style>
