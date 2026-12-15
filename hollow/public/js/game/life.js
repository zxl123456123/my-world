import { spawnAt } from '../../../shared/rules/grid.js';
import { DOORS, SPOTS, walkable } from '../../../shared/rules/life/map.js';

// Keep only the latest click during an in-flight command. It belongs to the
// current room and connection. No timer can complete an interaction offline.
export function createLifeControls({ store, view, avatar, openPanel, onZone }) {
  const state = () => store.state?.farm?.life;
  const enabled = () => !!view.life && !!state() && typeof store.life === 'function';
  const active = () => enabled() && state().zone !== 'farm';
  const sending = () => store.pending?.some(p => p.type === 'life');
  let zone = state()?.zone;
  let waiting = null;
  let queued = null;

  function cancel() {
    waiting = null;
    queued = null;
  }

  function send(op, args = {}, after = null) {
    if (!enabled() || !store.ready || !store.online || !store.welcomed || store.stale) return false;
    cancel();
    if (sending()) {
      queued = { op, args, after, zone };
      return true;
    }
    const result = store.life(op, args);
    if (result.ok && after) waiting = { id: result.args.id, after };
    return result.ok;
  }

  function sync() {
    if (!enabled()) return;
    const life = state();
    if (zone !== life.zone) {
      zone = life.zone;
      cancel();
      onZone(zone);
      if (zone === 'farm') {
        const porch = spawnAt(store.state, store.pid);
        avatar.place(porch.x, porch.z);
        view.focus(porch.x, porch.z);
      }
    }
    if (sending()) return;
    if (queued) {
      const next = queued;
      queued = null;
      if (zone === next.zone) send(next.op, next.args, next.after);
      return;
    }
    if (!waiting) return;
    if (life.recentIds.at(-1) !== waiting.id) { cancel(); return; }
    if (life.route || !waiting.after) return;
    const done = waiting.after;
    waiting = null;
    done();
  }

  // Finish a whole batch of deltas (including rejects) before testing arrival.
  if (typeof store.life === 'function') {
    store.on('change', () => queueMicrotask(sync));
    store.on('pending', () => queueMicrotask(sync));
    store.on('resync', cancel);
    store.on('welcome', cancel);
  }

  function visit(dest) {
    if (!enabled() || !Object.hasOwn(DOORS[state().zone], dest)) return false;
    if (active()) return send('door', { dest });
    // The original pathfinder knows where the movable farmhouse is. A walk
    // to it must neither hop over the whole farm nor cut through a building.
    const at = spawnAt(store.state, store.pid);
    const after = () => {
      const task = { id: state().recentIds.at(-1), after: null };
      waiting = task;
      const route = avatar.walkTo(at.x, at.z, 1, 1, () => {
        if (waiting !== task || !enabled() || state().zone !== 'farm') return;
        cancel();
        const porch = spawnAt(store.state, store.pid);
        if (Math.hypot(avatar.pose.x - porch.x, avatar.pose.z - porch.z) < 0.2) send('door', { dest });
      }, { exact: true });
      if (!route?.reached && waiting === task) cancel();
    };
    return send('farm', {}, after);
  }

  function walk(x, z) {
    if (!active() || !walkable(state().zone, { x, z })) return null;
    return send('walk', { x, z }) ? { x, z, reached: true } : null;
  }

  function interact() {
    if (!active() || state().zone === 'street') return false;
    const room = state().zone;
    const spot = SPOTS[room];
    return send('walk', { ...spot }, () => {
      if (state().zone === room && Math.hypot(state().x - spot.x, state().z - spot.z) < 0.01) {
        view.life?.greet();
        openPanel('life', { zone: room });
      }
    });
  }

  const owns = (p, tool) => active() || (enabled() && tool === 'hand' &&
    (p?.kind === 'life' || (p?.kind === 'object' && store.state.farm.objects[p.id]?.def === 'farmhouse')));

  function click(p) {
    if (!p || (p.zone && p.zone !== state()?.zone)) return false;
    if (!active() && p.kind === 'object') return visit('home');
    if (p.dest) return visit(p.dest);
    if (p.interact) return interact();
    return walk(p.px, p.pz);
  }

  return {
    active, owns, click, walk, visit, interact, cancel,
    farm: () => !enabled() || (!active() && send('farm')),
  };
}
