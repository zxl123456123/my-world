import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { startServer } from '../server/app.js';
import { loadTownConfig } from '../server/config.js';
import { PROTOCOL_VERSION, MSG } from '../shared/net/protocol.js';
import { SLOT_MS } from '../shared/rules/life/index.js';

async function page(port, farm, cid) {
  const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws?farm=' + farm.id);
  await once(ws, 'open');
  function request(frame, accept) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.off('message', read);
        reject(new Error('No response to ' + frame.t));
      }, 10_000);
      function read(raw) {
        const msg = JSON.parse(String(raw));
        const response = (msg.t === 'b' ? msg.list : [msg]).find(accept);
        if (response) {
          ws.off('message', read);
          clearTimeout(timer);
          resolve(response);
        }
      }
      ws.on('message', read);
      ws.send(JSON.stringify(frame));
    });
  }
  return {
    hello: (options = {}) => request({ t: MSG.HELLO, proto: PROTOCOL_VERSION, cid, token: farm.secret, ...options },
      (m) => [MSG.WELCOME, MSG.DENY, MSG.SLOTS].includes(m.t)),
    act: (seq, args, at) => request({ t: MSG.ACT, type: 'life', seq, args, at },
      (m) => m.seq === seq && (m.t === MSG.REJ || m.t === MSG.ACK || m.t === MSG.DELTA && m.cid === cid)),
    close: async () => {
      if (ws.readyState >= WebSocket.CLOSING) return;
      const done = once(ws, 'close');
      ws.close();
      await done;
    },
  };
}

test('the local host is private, keeps sleeping worlds, resumes only the requested identity and refuses future saves', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'town-host-'));
  const cfg = loadTownConfig({ PORT: '0', HH_DATA_DIR: dir, HH_DEV: '1', HH_QUIET: '1', HH_AWAY_GRACE_MS: '0',
    HH_SLOTS: '2', HH_HOST: '0.0.0.0', HH_HELPER: 'on', HH_TELEMETRY: 'on', HH_FARM_TTL_DAYS: '1' });
  assert.equal(cfg.host, '127.0.0.1');
  assert.equal(cfg.slots, 1);
  assert.equal(cfg.multi.ttlDays, null);
  assert.equal(cfg.harness.enabled, false);
  assert.equal(cfg.telemetry.enabled, false);
  assert.equal(cfg.telemetry.url, null);
  assert.equal(cfg.multi.starsUrl, null);
  assert.equal(cfg.assets.origin, null);
  const logs = [];
  const log = (...args) => logs.push(args);
  cfg.log = { info: log, warn: log, log, error: log };
  let host;
  try {
    host = await startServer(cfg);
    const base = 'http://127.0.0.1:' + host.port;
    const make = async () => (await fetch(base + '/api/farms', { method: 'POST' })).json();
    const a = await make();
    const b = await make();
    assert.ok(a.id && b.id && a.id !== b.id);
    const first = await page(host.port, a, 'first1');
    const peer = await page(host.port, b, 'peer11');
    const claim = (name) => ({ claim: { slot: 'p1', name } });
    const initial = await first.hello(claim('桑葚'));
    assert.equal(initial.t, MSG.WELCOME);
    assert.ok(initial.token === a.secret && initial.farmId === a.id);
    assert.equal(initial.cid, 'first1');
    assert.equal((await peer.hello()).t, MSG.SLOTS);
    assert.equal((await peer.hello({ token: a.secret, ...claim('错号') })).t, MSG.DENY);
    const second = await peer.hello(claim('豆包'));
    assert.equal(second.t, MSG.WELCOME);
    assert.ok(second.farmId === b.id && second.token === b.secret);
    const other = await page(host.port, a, 'other1');
    assert.equal((await other.hello({ token: b.secret, join: a.secret })).t, MSG.DENY);
    const again = await other.hello();
    assert.equal(again.t, MSG.WELCOME);
    assert.ok(again.farmId === a.id && !again.token);
    assert.equal(again.cid, 'other1');
    const invitation = await fetch(base + '/api/f/' + a.id + '/invite',
      { method: 'POST', headers: { authorization: 'Bearer ' + a.secret } });
    assert.equal(invitation.status, 409);
    assert.equal((await fetch(base + '/api/stars').then((r) => r.json())).stars, null);
    assert.match(await (await fetch(base + '/f/invalid')).text(), /找不到页面/);
    const move = { op: 'door', dest: 'shop', id: 'route1', control: initial.state.farm.life.control };
    assert.equal((await first.act(1, move, Date.now())).t, MSG.DELTA);
    assert.equal((await other.act(1, { ...move, id: 'route2' }, Date.now())).t, MSG.REJ);
    assert.equal((await first.act(1, move, Date.now())).t, MSG.ACK);
    await Promise.all([first.close(), other.close(), peer.close()]);
    const reg = host.hh.reg;
    const rec = reg.rec(a.id);
    rec.hh.scheduler.stop();
    const original = rec.hh.engine.state.farm.life;
    assert.equal(original.route.dest, 'shop');
    const late = 8 * 86_400_000 + 6 * SLOT_MS + SLOT_MS / 2 - Date.now() % SLOT_MS;
    rec.hh.clock.warp(late);
    rec.leaseUntil = 0;
    rec.idleSince = Date.now() - cfg.multi.idleMs - 1000;
    await reg.idleCheck();
    assert.equal(rec.host, null);
    assert.equal(await reg.sweep(Date.now() + late), 0);
    const fresh = await page(host.port, a, 'first1');
    const awake = await fresh.hello();
    assert.equal(awake.t, MSG.WELCOME);
    assert.equal(awake.state.players.p1.name, '桑葚');
    assert.ok(awake.state.farm.life.keepsake.at > initial.serverNow);
    assert.equal(awake.lastSeq, 1);
    assert.equal((await fresh.act(2, { ...move, control: awake.state.farm.life.control, id: 'lost' }, initial.serverNow)).t, MSG.REJ);
    await fresh.close();
    const protectedCard = awake.state.farm.life.keepsake;
    await host.close();
    host = await startServer(cfg);
    const recovered = await page(host.port, a, 'fresh1');
    const saved = await recovered.hello();
    assert.equal(saved.t, MSG.WELCOME);
    assert.deepEqual(saved.state.farm.life.keepsake, protectedCard);
    assert.equal(saved.state.players.p1.name, '桑葚');
    await recovered.close();
    const untouched = await page(host.port, b, 'fresh2');
    const elsewhere = await untouched.hello();
    assert.equal(elsewhere.state.players.p1.name, '豆包');
    assert.equal(elsewhere.state.farm.life.keepsake, null);
    await untouched.close();
    await host.close();
    const file = join(dir, 'farms', a.id, 'farm.json');
    const snapshot = JSON.parse(readFileSync(file, 'utf8'));
    snapshot.state.farm.life.version++;
    const future = JSON.stringify(snapshot);
    writeFileSync(file, future);
    host = await startServer(cfg);
    await assert.rejects(host.hh.reg.acquire(a.id), /unavailable/);
    assert.ok(readFileSync(file, 'utf8') === future);
    assert.ok((await host.hh.reg.acquire(b.id)).host);
    assert.ok(![a.secret, a.id, b.secret, b.id].some((value) => JSON.stringify(logs).includes(value)));
  } finally {
    await host?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
