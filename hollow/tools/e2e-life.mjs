// Run from hollow/ against an isolated loopback HH_DEV=1 server. Never target the playable save.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { cropOf } from '../shared/content/index.js';

const base = new URL(process.env.TOWN_QA || 'http://127.0.0.1:4342');
if (base.hostname !== '127.0.0.1' || Number(base.port) < 4340 || Number(base.port) > 4359) throw Error('QA port required');
const dest = process.env.TOWN_SHOTS || '../.tmp/hhqa';
await mkdir(dest, { recursive: true });
const width = Number(process.argv[2] || '1440');
const height = ({1440:900,390:844,360:800,844:390})[width];
const touch = width !== 1440;
const mode = process.argv[3] || 'play';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--window-size=' + width + ',' + height],
});
const errors = new Set();
const untranslated = new Set();
const safe = (msg) => String(msg).replace(/#[^\s]+/g, '[fragment]').replace(/[\w-]{26,}/g, '[id]').slice(0,160);
async function newPage(context) {
  const page = await context.newPage();
  await page.setViewport({ width, height, hasTouch: touch, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument((locale) => {
    Object.defineProperty(navigator, 'language', { get: () => locale });
    Object.defineProperty(navigator, 'languages', { get: () => [locale] });
  }, width === 390 || width === 844 ? 'zh-CN' : 'en-US');
  page.setDefaultTimeout(35000);
  page.on('pageerror', (e) => errors.add(safe(e.message)));
  page.on('console', (e) => {
    if (/i18n:/.test(e.text())) untranslated.add(safe(e.text()));
    else if (e.type() === 'error' && !/Failed to load resource/.test(e.text())) errors.add(safe(e.text()));
  });
  return page;
}
let p;
let stage = 'start';
const evaluate = (fn, ...args) => p.evaluate(fn, ...args);
const wait = (fn, ...args) => p.waitForFunction(fn, { polling: 100 }, ...args);
const snap = async (tag) => {
  stage = tag;
  await sleep(500);
  const text = await evaluate(() => document.body.innerText);
  const latin = text.match(/[a-zA-Z]{3,}/g)?.filter((w) => !['WebGL','JavaScript','Shift','Ctrl','Esc','Alt','Tab','Space','Enter','Windows','Android','iOS','Safari','Chrome','Mac','Home','PageUp','PageDown','Backspace','Delete','Escape','End'].includes(w));
  if (latin?.length) untranslated.add(tag + ': ' + [...new Set(latin)].join(','));
  await p.screenshot({ path: dest + '/' + width + '-' + tag + '.png' });
  console.log(width, tag, text.slice(0, 85).replace(/\s+/g,' '));
};
const pointer = (x,y) => touch ? p.touchscreen.tap(x,y) : p.mouse.click(x,y);
async function click(selector) {
  stage = selector;
  await p.waitForSelector(selector, { visible: true });
  await sleep(280);
  if (touch) await p.tap(selector);
  else await p.click(selector);
}
const action = (key) => click('[data-town="' + key + '"]');
async function ready() {
  stage = 'playable';
  await wait(() => window.__hh?.playableAt && window.__hh?.state?.farm?.life && window.__hh.view.life);
  await evaluate(() => window.__hh.view.life.ready);
  await sleep(620);
  assert.equal(await evaluate(() => document.documentElement.lang), 'zh-CN');
}
const zone = async (name) => {
  stage = 'arrival ' + name;
  await wait((n) => window.__hh.state.farm.life.zone === n && !window.__hh.state.farm.life.route, name);
  await evaluate(() => window.__hh.view.life.ready);
  await sleep(490);
};
const info = () => evaluate(() => window.__hh.state.farm.life);
async function pin(key) {
  stage = 'pin ' + key;
  const pos = await evaluate((k) => window.__hh.view.life.targets()[k], key);
  if (pos?.visible && pos.x > 0 && pos.x < width && pos.y > 0 && pos.y < height) {
    await pointer(pos.x, pos.y);
  } else if (key === 'street' || key === 'interact') await action(key);
  else { await action('guide'); await action('go-' + key); }
}
async function enter(key) { await pin(key); await zone(key); }
async function interact() {
  await pin('interact');
  await wait(() => window.__hh.ui.panels.isOpen('life'));
  await sleep(430);
}
async function closePanel() {
  await click('.hh-panel:not([hidden]) .hh-panel-close');
  await sleep(620);
}
const signIn = async (name) => {
  await p.goto(base.href, { waitUntil: 'domcontentloaded' });
  if (mode === 'play') await snap('front');
  await click('#new-town');
  await p.waitForSelector('#slot-list input', { visible: true });
  if (mode === 'play') await snap('name');
  await p.type('#slot-list input', name);
  await click('#slot-list .btn');
  await ready();
  return new URL(p.url()).pathname;
};
const warp = async (path, ms) => {
  const r = await fetch(base.origin + '/api' + path + '/dev/warp', {
    method: 'POST', headers: { 'content-type':'application/json' }, body: JSON.stringify({ ms }),
  });
  assert.equal(r.status, 200);
};
const token = () => evaluate(() => JSON.parse(localStorage.getItem('hh.f.' + location.pathname.split('/')[2] + '.tokens'))?.p1);
async function checkRecovery(context, path) {
  const key = await token();
  assert.ok(key && key.length > 16);
  const original = p;
  const url = base.origin + path;
  const bad = 'broken'.repeat(6);
  console.log('checking links');
  for (const tail of ['#k=', '#k=' + key + '&k=' + key, '#k=' + bad]) {
    stage = 'wrong personal link';
    p = await newPage(context);
    await p.goto(url + tail, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('[data-gate=invalid]', { visible: true });
    assert.ok(!new URL(p.url()).hash && !(await evaluate(() => window.__hh?.state)));
    assert.ok((await token()) === key);
    await p.close();
  }
  console.log('checked invalid links');
  const separate = await browser.createBrowserContext();
  p = await newPage(separate);
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#farm-gate-link');
  const gatedPage = p;
  p = await newPage(separate);
  await p.goto(url + '#k=' + key, { waitUntil: 'domcontentloaded' });
  await ready();
  assert.ok((await token()) === key && !new URL(p.url()).hash);
  assert.equal(await evaluate(() => window.__hh.state.players.p1.name), '小桃');
  const recovered = p;
  p = gatedPage;
  await p.bringToFront();
  await p.type('#farm-gate-link', '#k=' + bad);
  await click('.gate-row button');
  await p.waitForSelector('[data-gate=invalid]', { visible: true });
  assert.ok((await token()) === key && !(await evaluate(() => window.__hh?.state)));
  await snap('invalid');
  const nav = p.waitForNavigation({ waitUntil: 'domcontentloaded' });
  const scanned = await evaluate(async () => {
    const {openScanned} = await import('/js/ui/farm-gate.js');
    return openScanned('#k=' + 'second'.repeat(6), { farmId: location.pathname.split('/')[2] });
  });
  assert.ok(scanned);
  await nav;
  await p.waitForSelector('[data-gate=invalid]', { visible: true });
  assert.ok((await token()) === key && !(await evaluate(() => window.__hh?.state)));
  await p.close();
  p = recovered;
  await p.bringToFront();
  await p.reload();
  await ready();
  assert.ok((await token()) === key);
  console.log('bad, repeated, empty, paste, scan, good, same-device reload: passed');
  await separate.close();
  p = original;
  await p.close();
  const newContext = await browser.createBrowserContext();
  p = await newPage(newContext);
  const other = await signIn('小葵');
  assert.notEqual(other, path);
  assert.ok((await token()) !== key);
  assert.equal((await info()).events.length, 0);
  console.log('separate visitors: passed');
}
async function farm(path) {
  await enter('farm');
  await action('tools');
  await snap('farm');
  if (touch) {
    await click('#toolbar [data-slot="tool"], #toolbar [data-slot="tools"]');
    await snap('tools');
    await click('#toolbar [data-slot="tool"], #toolbar [data-slot="tools"]');
  }
  await action('guide');
  await action('market');
  await wait(()=>window.__hh.ui.panels.top()==='market');
  await snap('market');
  await closePanel();
  const plot = await evaluate(() => {
    const hh = window.__hh;
    const item = Object.entries(hh.state.farm.objects).find(([,o])=>o.def==='plot' && !o.crop);
    if (!item) return null;
    const [id,o] = item;
    hh.view.focus(o.x + 0.5,o.z + 0.5);
    hh.controller.setTool('seed_bag',{ crop:'wheat' });
    return { id,x:o.x + 0.5,z:o.z + 0.5 };
  });
  assert.ok(plot);
  async function tapPlot(tool) {
    await evaluate((t) => window.__hh.controller.setTool(t, { crop:'wheat' }), tool);
    await sleep(1050);
    const pos = await evaluate(({x,z})=>window.__hh.view.toScreen(x,z,0.15),plot);
    await pointer(pos.x,pos.y);
  }
  stage = 'sow';
  await tapPlot('seed_bag');
  await wait((id)=>window.__hh.state.farm.objects[id].crop?.def === 'wheat' && !window.__hh.pending, plot.id);
  await warp(path, cropOf('wheat').growMs + 1000);
  await p.reload();
  await ready();
  await zone('farm');
  await action('tools');
  await evaluate(({x,z})=>window.__hh.view.focus(x,z),plot);
  stage = 'reap';
  await tapPlot('sickle');
  await wait((id)=>!window.__hh.state.farm.objects[id].crop && !window.__hh.pending, plot.id);
  await snap('reap');
  await action('street');
  await zone('street');
}
async function play(path, context) {
  await zone('street');
  await snap('street');
  assert.equal(await evaluate(() => window.__hh.ui.panels.top()), null);
  const start = await info();
  const wallet = () => evaluate(() => window.__hh.state.farm.wallet);
  const opening = await wallet();
  if (!touch) {
    await p.keyboard.press('q');
    await sleep(420);
    assert.equal((await info()).control, start.control);
    await p.keyboard.press('e');
    await sleep(700);
  }
  const walk = async (x,z) => {
    const point = await evaluate((x,z) => window.__hh.view.toScreen(x,z,0), x,z);
    await pointer(point.x,point.y);
  };
  stage = 'change direction';
  await walk(-5,1);
  await wait(()=>window.__hh.state.farm.life.route);
  await walk(2,1);
  await wait(()=>window.__hh.state.farm.life.x > 1.5 && !window.__hh.state.farm.life.route);
  await snap('walk');
  await action('focus');
  await sleep(600);
  await enter('neighbor');
  await interact();
  await action('greet');
  await wait(()=>window.__hh.state.farm.life.friendSince);
  await snap('greet');
  await action('close');
  await sleep(400);
  await enter('street');
  await enter('shop');
  await snap('shop');
  await interact();
  await snap('counter');
  await action('sample');
  await wait(()=>window.__hh.state.farm.life.snack);
  await action('close');
  await sleep(400);
  await enter('street');
  await enter('neighbor');
  await snap('neighbor');
  await interact();
  await action('share');
  await wait(()=>window.__hh.state.farm.life.postcard);
  await snap('gift');
  await action('close');
  await sleep(400);
  await enter('street');
  await enter('home');
  await snap('home');
  await interact();
  await snap('table');
  assert.equal((await info()).events.filter((e) => e.kind === 'share').length, 1);
  assert.deepEqual(await wallet(), opening);
  await action('close');
  await sleep(400);
  await action('diary');
  await wait(()=>window.__hh.state.farm.life.readAt);
  await snap('diary');
  await closePanel();
  await enter('street');
  await farm(path);
  const previous = await info();
  const oldWallet = await wallet();
  await p.close();
  await warp(path, 3 * 3600000 + 64000);
  p = await newPage(context);
  await p.goto(base.origin + path, { waitUntil: 'domcontentloaded' });
  await ready();
  const later = await info();
  assert.ok(later.keepsake?.at > previous.readAt && later.postcard.id === previous.postcard.id);
  assert.deepEqual(await wallet(), oldWallet);
  await snap('return');
  await action('diary');
  await snap('away');
  await p.reload();
  await ready();
  assert.equal((await info()).keepsake.id, later.keepsake.id);
  console.log('same gift, new keepsake, no duplicate after reload: passed');
}
try {
  const context = await browser.createBrowserContext();
  p = await newPage(context);
  const path = await signIn('小桃');
  if (mode === 'restore') await checkRecovery(context,path);
  else if (mode === 'farm') await farm(path);
  else if (mode === 'silent') {
    const first = await info();
    assert.equal(first.control,0);
    await p.close();
    await warp(path,3 * 3600000 + 60000);
    p = await newPage(context);
    await p.goto(base.origin + path,{waitUntil:'domcontentloaded'});
    await ready();
    const back = await info();
    assert.ok(back.keepsake && back.events.length && !back.readAt);
    await snap('silent');
    await action('diary');
    await snap('autonomous');
    await closePanel();
    await action('guide');
    await action('settings');
    await snap('settings');
    await closePanel();
    await action('guide');
    await action('keep');
    await snap('save');
    await closePanel();
    const before = (await info()).control;
    await evaluate(()=>window.__hh.net.drop());
    await wait(()=>!window.__hh.store.online);
    assert.equal(await evaluate(()=>window.__hh.store.life('walk', { x: 2,z: 1 }).ok),false);
    await wait(()=>window.__hh.store.online && window.__hh.store.welcomed);
    assert.equal((await info()).control,before);
    console.log('no-action return, save, settings and live drop passed');
  }
  else await play(path,context);
  assert.equal(errors.size, 0);
  assert.equal(untranslated.size, 0);
} catch (err) {
  console.error('FAILED',stage,safe(err.message));
  if (p && !p.isClosed()) {
    await p.screenshot({ path: dest + '/' + width + '-failure.png' }).catch(()=>{});
    console.log(await evaluate(()=> {
      const hh = window.__hh;
      const l = hh?.state?.farm?.life;
      return [l?.zone,l?.x,l?.z, l?.route?.dest,hh?.store?.health(), hh?.ui?.panels?.top()];
    }).catch(()=>null));
  }
  process.exitCode = 1;
} finally {
  console.log('errors', [...errors].slice(0,12), 'translation', untranslated.size, [...untranslated].slice(0,6));
  await browser.close();
}
