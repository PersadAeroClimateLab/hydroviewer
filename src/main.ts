import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { loadCatalog, nodeKey, openNode } from './data/catalog';
import { dataBase } from './data/config';
import { createTree } from './data/tree';
import { decodeLink } from './state/link';
import { shared } from './state/shared.svelte';
import { fitSelection } from './state/snapshot';

// The catalog, and one globe opened before mounting: the data tree's first selection (SSP2-4.5's multi-model mean if
// there is one), or, when the page was opened from a view link (src/state/link.ts), that view's focused globe; App
// then applies the rest of the view. The tree's + adds more globes (docs/llm/MULTI_GLOBE_PLAN.md).
const target = document.getElementById('app')!;
const link = decodeLink(location.hash).then(
  (view) => ({ view }),
  (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }),
);
loadCatalog()
  .then(async (catalog) => {
    const tree = createTree(catalog);
    const start = tree.initial();
    const linked = await link;
    const view = 'view' in linked ? linked.view : undefined;
    const selection = view ? fitSelection(view.globes[view.focus] ?? view.globes[0], catalog, start.selection) : start.selection;
    const node = tree.node({ selection, hover: {} });
    shared.globes = [{ id: 0, selection, node: nodeKey(node), year: 2025 }];
    shared.focus = 0;
    return { catalog, link: linked, ...(await openNode(catalog, node)) };
  })
  .then(
    (props) => mount(App, { target, props }),
    (e) => (target.textContent = `Could not load data from ${dataBase}: ${e instanceof Error ? e.message : e}`),
  );
