<script lang="ts">
  // The globes' orientation as a small wireframe globe (all globes share one): its equator and prime meridian, the
  // halves on the far side faint, an arrow out of the north pole, a cross at the point facing the viewer and that
  // point's latitude and longitude under it. Drawn orthographically from the stage's orientation (`q`, globeStage's
  // onTurn). It floats: dragged (or moved with the arrow keys while focused) by an offset the page keeps (`at`,
  // `move`); a click without a drag, or Enter or Space, turns the globes north up (`onLevel`, only with the trackball:
  // otherwise north is always up).
  import { Quaternion, Vector3 } from 'three';
  import { toXyz } from '../viewports/globe';
  import { draggable, type Offset } from './draggable';

  let {
    q,
    onLevel,
    at,
    move,
    hidden = false,
  }: { q: [number, number, number, number]; onLevel?: () => void; at: Offset; move: (at: Offset) => void; hidden?: boolean } = $props();
  let press: [number, number] | undefined; // where the pointer went down, so a drag is not taken for a click

  const R = 26; // the sphere's radius in the SVG's units (viewBox ±48)
  const quat = $derived(new Quaternion(...q));
  const onSphere = (lon: number, lat: number) => new Vector3(...toXyz(lon, lat, 1)).applyQuaternion(quat);
  // A line through points on the sphere as two paths: the near side and the far side (by each segment's middle).
  const line = (points: Vector3[]) => {
    let [near, far] = ['', ''];
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const d = `M${(a.x * R).toFixed(1)},${(-a.y * R).toFixed(1)}L${(b.x * R).toFixed(1)},${(-b.y * R).toFixed(1)}`;
      if (a.z + b.z >= 0) near += d;
      else far += d;
    }
    return { near, far };
  };
  const steps = (from: number, to: number) => Array.from({ length: (to - from) / 5 + 1 }, (_, i) => from + i * 5);
  const equator = $derived(line(steps(-180, 180).map((lon) => onSphere(lon, 0))));
  const meridian = $derived(line(steps(-90, 90).map((lat) => onSphere(0, lat))));

  // The north arrow: the polar axis from the pole outward, foreshortened (a dot when the pole faces the viewer).
  const north = $derived.by(() => {
    const n = onSphere(0, 90);
    const [x, y] = [n.x * R, -n.y * R];
    const length = Math.hypot(n.x, n.y);
    const [dx, dy] = length > 1e-3 ? [n.x / length, -n.y / length] : [0, -1];
    const tip = [x * 1.45, y * 1.45];
    const head = length > 0.25 ? `M${tip[0] + dx * 5},${tip[1] + dy * 5}L${tip[0] - dy * 3.5},${tip[1] + dx * 3.5}L${tip[0] + dy * 3.5},${tip[1] - dx * 3.5}Z` : '';
    return { x, y, tip, head, label: [tip[0] + dx * 11, tip[1] + dy * 11], hidden: n.z < 0 };
  });

  // The point facing the viewer, as text: the view's +z in the globe's coordinates.
  const centre = $derived.by(() => {
    const c = new Vector3(0, 0, 1).applyQuaternion(quat.clone().invert());
    return [(Math.atan2(c.x, c.z) * 180) / Math.PI, (Math.asin(Math.max(-1, Math.min(1, c.y))) * 180) / Math.PI];
  });
  const degrees = (v: number, pos: string, neg: string) => {
    const d = Math.round(v);
    return d === 0 || Math.abs(d) === 180 ? `${Math.abs(d)}°` : `${Math.abs(d)}°${d > 0 ? pos : neg}`;
  };
  const readout = $derived(`${degrees(centre[1], 'N', 'S')} ${degrees(centre[0], 'E', 'W')}`);
</script>

<div
  class="panel gnomon"
  role="button"
  tabindex="0"
  aria-disabled={!onLevel}
  aria-label="Orientation: {readout} faces you{onLevel ? '. Turn north up' : ''} (drag or use arrow keys to move)"
  title={onLevel ? 'Orientation. Drag to move; click: turn north up' : 'Orientation. Drag to move'}
  style:translate="{at.x}px {at.y}px"
  style:visibility={hidden ? 'hidden' : null}
  use:draggable={{ at, move }}
  onpointerdown={(e) => (press = [e.clientX, e.clientY])}
  onclick={(e) => press && Math.hypot(e.clientX - press[0], e.clientY - press[1]) < 4 && onLevel?.()}
  onkeydown={(e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onLevel?.();
  }}
>
  <!-- Styled with attributes and currentColor, not the stylesheet: the camera's PNG (html-to-image) copies an <svg>
       whole, with only its own computed style, so the north arrow is a second <svg> for its color. -->
  <div class="globe">
    <svg viewBox="-48 -48 96 96" aria-hidden="true">
      <circle r={R} fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.45" />
      <g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">
        <g stroke-opacity="0.3" stroke-dasharray="1.5 2.5">
          <path d={equator.far} />
          <path d={meridian.far} opacity="0.6" />
        </g>
        <path d={meridian.near} stroke-opacity="0.55" />
        <path d={equator.near} />
        <path d="M-3,0H3M0,-3V3" stroke-width="1.2" stroke-opacity="0.7" />
      </g>
    </svg>
    <svg class="north" viewBox="-48 -48 96 96" aria-hidden="true">
      <g fill="currentColor" opacity={north.hidden ? 0.35 : 1}>
        <line x1={north.x} y1={north.y} x2={north.tip[0]} y2={north.tip[1]} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        <path d={north.head} />
        <circle cx={north.x} cy={north.y} r="2" />
        <text x={north.label[0]} y={north.label[1]} font-size="11" font-weight="600" text-anchor="middle" dominant-baseline="central">N</text>
      </g>
    </svg>
  </div>
  <span>{readout}</span>
</div>

<style>
  .gnomon {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 6px 8px;
    font: inherit;
    font-size: 12px;
    color: var(--fg);
    cursor: grab;
    user-select: none;
    touch-action: none; /* a touch drag moves it, not the page */
    font-variant-numeric: tabular-nums;
  }
  .gnomon:hover {
    background: color-mix(in srgb, var(--bg) 92%, transparent);
  }
  .gnomon:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  span {
    min-width: 9ch; /* "88°S 179°W" without the panel's width jumping as it turns */
    text-align: center;
    white-space: nowrap;
  }
  .globe {
    position: relative;
    width: 84px;
    height: 84px;
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .north {
    color: var(--accent);
  }
</style>
