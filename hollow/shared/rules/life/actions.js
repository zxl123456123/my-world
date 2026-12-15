import { ERR } from '../../net/protocol.js';
import { V } from '../schema.js';
import { DOORS, SPOTS } from './map.js';
import { advanceLife, enter, IDLE_MS, nextLifeAt, positionAt, present, remember, routeTo } from './index.js';

const PATH = ['farm', 'life'];
const interactionZone = { sample: 'shop', greet: 'neighbor', share: 'neighbor' };

export const life = {
  schema: {
    op: V.oneOf('walk', 'door', 'sample', 'greet', 'share', 'farm', 'read'),
    id: 'intentId', control: V.int(0, Number.MAX_SAFE_INTEGER),
    x: V.opt('coordinate'), z: V.opt('coordinate'), dest: V.opt(V.oneOf(...Object.keys(DOORS))),
  },
  check(state, a, ctx) {
    const l = state.farm.life;
    if (!l || nextLifeAt(l) <= ctx.now) return ERR.NOT_READY;
    if (l.control !== a.control || l.recentIds.includes(a.id)) return ERR.ALREADY_DONE;
    if ((a.x !== undefined) !== (a.op === 'walk') || (a.z !== undefined) !== (a.op === 'walk') ||
        (a.dest !== undefined) !== (a.op === 'door')) return ERR.BAD_ARGS;
    if (a.op === 'read') return null;
    if (a.op === 'farm') return l.zone === 'farm' ? null : ERR.BLOCKED;
    if (a.op === 'walk') return l.zone !== 'farm' && routeTo(l, ctx.now, a) ? null : ERR.BLOCKED;
    if (a.op === 'door') {
      const door = DOORS[l.zone][a.dest];
      return door && routeTo(l, ctx.now, door, a.dest) ? null : ERR.BLOCKED;
    }
    const spot = SPOTS[l.zone];
    if (l.zone !== interactionZone[a.op] || l.route || !present(l, l.zone, ctx.now) ||
        Math.abs(l.x - spot.x) > 0.55 || Math.abs(l.z - spot.z) > 0.55) return ERR.NOT_READY;
    if (a.op === 'sample' && (l.snack || l.postcard)) return ERR.ALREADY_DONE;
    if (a.op === 'share' && !l.snack) return ERR.NO_ITEMS;
    return null;
  },
  apply(tx, a, { now }) {
    const l = structuredClone(tx.get(PATH));
    l.recentIds = [...l.recentIds, a.id].slice(-32);
    l.control++;
    if (a.op === 'read') {
      l.readAt = now;
    } else {
      Object.assign(l, positionAt(l, now), { route: null, goal: null });
      if (a.op === 'walk') l.route = routeTo(l, now, a);
      if (a.op === 'door') {
        // Farm movement has already reached the local porch. Everywhere
        // else the server carries the player all the way to the threshold.
        if (l.zone === 'farm') enter(l, a.dest);
        else l.route = routeTo(l, now, DOORS[l.zone][a.dest], a.dest);
      }
      if (a.op === 'sample') l.snack = true;
      if (a.op === 'share') l.snack = false;
      const firstGreeting = a.op === 'greet' && l.friendSince === null;
      if (a.op === 'greet' || a.op === 'share') l.friendSince ??= now;
      if (firstGreeting || a.op === 'sample' || a.op === 'share') remember(l, a.op, now, false);
      l.manualUntil = (l.route?.arriveAt ?? now) + IDLE_MS;
    }
    tx.set(PATH, l);
  },
};

export const _life = {
  schema: {},
  check(state, a, ctx) {
    return nextLifeAt(state.farm.life) <= ctx.now ? null : ERR.ALREADY_DONE;
  },
  apply(tx, a, ctx) {
    tx.set(PATH, advanceLife(tx.get(PATH), tx.state.meta.farmSeed, ctx.now));
  },
};

// Only accepted player activity on the farm renews control. A passive UI read,
// a server timer or an old farm command received in town cannot take it back.
export function farmActivity(tx, type, now) {
  const l = tx.get(PATH);
  if (l?.zone !== 'farm' || type === 'markSeen' || type.startsWith('tut')) return;
  if (l.route) {
    tx.set([...PATH, 'route'], null);
    tx.set([...PATH, 'goal'], null);
    tx.inc([...PATH, 'control'], 1);
  }
  if (l.manualUntil < now + IDLE_MS) tx.set([...PATH, 'manualUntil'], now + IDLE_MS);
}
