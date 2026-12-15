import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFarm, T0 } from './helpers.js';
import { createLife } from '../shared/rules/life/index.js';
import { readLaunch, parseFarmLink, cleanUrl } from '../public/js/net/farm.js';
import { openScanned } from '../public/js/ui/farm-gate.js';
import { MSG } from '../shared/net/protocol.js';
import { SyncStore } from '../public/js/net/sync.js';
import { Socket } from '../public/js/net/socket.js';

const id = 'testworld1';
const origin = 'http://127.0.0.1:4341';
const path = '/f/' + id;
const key = 'fixture'.repeat(4);
test('explicit malformed keys are never an implicit device login', () => {
  assert.equal(readLaunch(new URL(origin + path)).invalid, undefined);
  for (const tail of ['#k', '#k=', '#k=bad', '#k=' + key + '&k=', '#k=' + key + '&k=' + key,
    '?join=' + key + '#k=' + key, '?rejoin=ignored#k=' + key, '?k=' + key]) {
    const url = new URL(origin + path + tail);
    assert.ok(readLaunch(url).invalid);
    assert.equal(parseFarmLink(url, { origin }), null);
    assert.equal(cleanUrl(url, { join: true, rejoin: true }), path);
  }
  assert.equal(parseFarmLink('https://else.invalid' + path + '#k=' + key, { origin }), null);
});

test('paste and camera take a new document path and never store candidates', () => {
  let next = null;
  const options = { farmId: id, loc: { origin, assign: (url) => { next = url; } },
    st: { setItem() { assert.fail('unverified key'); } } };
  assert.equal(openScanned('#k=', options), false);
  assert.equal(next, null);
  assert.equal(openScanned('#k=' + key, options), true);
  assert.ok(next.startsWith(path + '?open='));
  const url = new URL(next, origin);
  assert.equal(readLaunch(url).key, key);
  assert.equal(cleanUrl(url), path);
});

function fixture() {
  const state = makeFarm({ players: ['p1'] });
  state.farm.life = createLife(42, T0);
  const messages = [];
  const store = new SyncStore({ cid: 'client', now: () => T0, send: (m) => messages.push(m) });
  const welcome = (lastSeq = 0, current = state) => store.reset({
    state: structuredClone(current), pid: 'p1', v: current.meta.version, lastSeq, known: true,
  });
  return { state, store, messages, welcome };
}

test('no input before welcome, on disconnect, during sync or before a new welcome', () => {
  const { store, messages, welcome } = fixture();
  assert.equal(store.life('read').ok, false);
  welcome();
  store.setOnline(false);
  assert.equal(store.life('door', { dest: 'home' }).ok, false);
  store.setOnline(true);
  assert.equal(store.life('read').ok, false);
  welcome();
  store.requestResync();
  assert.equal(store.life('read').ok, false);
  assert.equal(messages.filter((m) => m.t === MSG.ACT).length, 0);
});

test('lost life request never replays, farm queue retains order, cid and seq with a gap', () => {
  const { store, messages, welcome } = fixture();
  welcome();
  const plant = (n) => store.act('plant', { id: 'home.0.' + n, crop: 'wheat' }, { hold: true });
  assert.ok(plant(0).ok);
  assert.ok(store.life('door', { dest: 'shop' }).ok);
  assert.ok(plant(1).ok);
  assert.equal(store.state.farm.life.route, null);
  store.setOnline(false);
  messages.length = 0;
  store.setOnline(true);
  welcome();
  assert.deepEqual(messages.map((m) => [m.type, m.seq]), [['plant', 1], ['plant', 3]]);
  assert.equal(store.cid, 'client');
  assert.equal(store.state.farm.life.route, null);
  assert.ok(store.life('walk', { x: 1, z: 1 }).ok);
  assert.equal(messages.at(-1).seq, 4);
  assert.notEqual(messages.at(-1).args.id, 'client_2');
});

test('accepted walk with a lost reply uses only the next server state', () => {
  const { store, state, messages, welcome } = fixture();
  welcome();
  const r = store.life('door', { dest: 'home' });
  assert.equal(r.ok, true);
  state.farm.life.zone = 'home';
  state.farm.life.control++;
  state.farm.life.recentIds.push(r.args.id);
  welcome(r.seq);
  assert.equal(messages.length, 1);
  assert.equal(store.pending.length, 0);
  assert.equal(store.state.farm.life.zone, 'home');
});

test('pacing queue drops life messages on same-socket resync', () => {
  const socket = new Socket({ clock: {} });
  socket.ws = { readyState: WebSocket.OPEN, send() {} };
  assert.equal(socket.send({ t: MSG.ACT, type: 'life' }), false);
  socket.welcomed = true;
  socket.send({ t: MSG.ACT, seq: 1, type: 'life' });
  socket.send({ t: MSG.ACT, seq: 2, type: 'plant' });
  socket.send({ t: MSG.RESYNC });
  assert.deepEqual(socket.batch.map((m) => m.seq), [2]);
});
