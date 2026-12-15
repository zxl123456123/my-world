// A quiet HUD and three ordinary shell panels. All story facts come from the private world.
import { h, icon, svgIcon } from '../dom.js';
import { portraitFace, showPortrait } from '../hud.js';
import { portraitSpec } from '../../render/portrait.js';
import { present } from '../../../../shared/rules/life/index.js';

const places = { street: '风铃街', shop: '麦穗面包铺', neighbor: '邮差家', home: '我家', farm: '田园' };
const pictures = { street: 'flower_cart', shop: 'bakery', neighbor: 'post_office_souvenir', home: 'farmhouse', farm: 'wheat' };
const interactions = { shop: '去柜台', neighbor: '去书桌旁', home: '看看桌上' };
const stories = {
  sample: ['bread', '一包小面包', '阿麦用牛皮纸包好刚出炉的小面包，还特意把纸角折成了耳朵。'],
  greet: ['post_office_souvenir', '初次见面', '去邮差家打了声招呼。小满说，投信时会顺便看看我家窗台上的花。'],
  share: ['ribbon_letter', '盖过邮戳的明信片', '和小满分了面包，换来一张画着风铃街的明信片。翻过来，邮戳上的墨还没干。'],
  flower: ['pressed_flower', '一朵压花', '沿风铃街散步，捡了朵被风吹落的小花，夹在书里。'],
  recipe: ['recipe_bread', '手写的小食谱', '在面包铺躲了一会儿懒。阿麦把揉面的小窍门写在了纸袋背面。'],
  stamp: ['first_note', '一枚旧邮票', '小满在整理旧信封。聊到河对岸的事，临走时收到了印着石桥的邮票。'],
  tea: ['farm_coffee', '窗边的茶杯', '给自己泡了一壶茶。窗帘被风拂起，茶面上晃过一片光。'],
};
const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
const date = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric' });
const button = (label, act, fn, type = 'paper') => h('button.btn.btn--small' + (type ? '.btn--' + type : ''),
  { type: 'button', dataset: { town: act }, on: { click: fn } }, label);

function memory(event) {
  const [picture, title, original] = stories[event.kind];
  const variants = {
    flower: ['从路边拾来的小花，压在手册的扉页里。', '风停了一小会儿。从石缝里捡了朵花，留着做书签。'],
    tea: ['泡茶时开着窗。喝到杯底，才想起还没收窗台上的茶匙。', '一杯热茶，半本没看完的书。就这样坐了一会儿。'],
    stamp: ['小满带我翻看旧信，临走送了我一枚舍不得用的邮票。', '在小满家整理了信纸。新得的邮票背面还粘着一点旧信封。'],
    recipe: ['看阿麦往面团里折黄油。临走时，手里多了张小食谱。', '阿麦在纸上写了个配方，纸角有一点点面粉。'],
  };
  const texts = [original, ...(variants[event.kind] || [])];
  const text = texts[Math.floor(event.at / 60000) % texts.length];
  return h('article.town-memory', icon(picture, { size: 50 }),
    h('div', h('small', date.format(event.at) + '  ' + clock.format(event.at) + ' · ' + places[event.zone]),
      h('h3', title), h('p', text)));
}

function journal(body, ctx) {
  const l = ctx.store.state.farm.life;
  body.classList.add('town-sheet');
  const entries = [...l.events].reverse();
  if (!entries.length) body.append(h('p', '街角的面包铺已经开门了。想出去逛逛，还是在家坐一会儿？'));
  for (const event of entries) body.append(memory(event));
  body.append(h('p.town-fine', '这里记下近两天的小事。明信片和最近带回的纪念物，可以回家在桌上看。'));
  if (entries.some((e) => e.at > l.readAt)) ctx.store.life('read');
}

function visit(body, ctx) {
  const { store, args } = ctx;
  const zone = args.zone;
  body.classList.add('town-sheet');
  function render() {
    const l = store.state.farm.life;
    if (l.zone !== zone || l.route) { ctx.close(); return; }
    body.replaceChildren();
    const say = (pic, speaker, line) => body.append(h('div.town-conversation', icon(pic, { size: 64 }),
      h('div', h('h3', speaker), h('p', line))));
    const actions = h('div.town-choices');
    const choose = (label, op) => actions.append(button(label, op, () => {
      if (store.pending.some((p) => p.type === 'life')) return;
      const r = store.life(op);
      if (!r.ok) ctx.ui.notice('还没连接上小镇，等一会儿再试吧。');
    }, ''));
    if (zone === 'home') {
      if (l.postcard) body.append(memory(l.postcard));
      if (l.keepsake) body.append(memory(l.keepsake));
      if (!l.postcard && !l.keepsake) say('sunflower_jar', '窗边的桌子', '桌上铺了块干净的方格布。以后带回的小东西，就放在这里。');
    } else if (!present(l, zone, ctx.now())) {
      say('first_note', '桌上有张字条', zone === 'shop' ? '出去透透气，一点回来。——阿麦' : '出门散步，两点回来。——小满');
    } else if (zone === 'shop') {
      say('bread', '面包师 · 阿麦', l.postcard ? '今天也来闻面包香呀？下回试试在面团里加点蜂蜜。'
        : l.snack ? '纸袋给你包好了。趁热吃，或者带去和小满分一分。' : '刚出炉，掰开还能看到热气。要不要带一份尝尝？');
      if (!l.snack && !l.postcard) choose('尝尝小面包 · 免费', 'sample');
    } else {
      say(l.postcard ? 'ribbon_letter' : 'post_office_souvenir', '邮差 · 小满', l.postcard ? '多谢你的面包！这张街景明信片送给你，已经盖好邮戳了。'
        : l.snack ? '好香，是阿麦烤的面包吧？我正好泡了茶。'
          : l.friendSince ? '窗子一直开着呢，路过随时进来坐。' : '新搬来的邻居？快进来，外面的风把信纸都吹乱了。');
      if (!l.friendSince) choose('打声招呼', 'greet');
      if (l.snack) choose('一起分面包', 'share');
    }
    actions.append(button('再逛逛', 'close', ctx.close));
    body.append(actions);
  }
  render();
  ctx.subscribe('life', render);
}

export function installLife(S) {
  const { ui, controller, store, view } = S;
  const panels = ui.panels;
  const life = () => store.state.farm.life;
  const go = (dest) => { panels.closeAll(); controller.life.visit(dest); };
  const open = (key) => { if (!panels.open(key)) ui.notice('小镇还在准备，请稍后再试。'); };
  panels.register('life', { size: 'side', title: ({ zone }) => places[zone], mount: visit });
  panels.register('diary', { size: 'side', title: '近日小记', icon: 'first_note', mount: journal });
  panels.register('guide', {
    size: 'side', title: '小镇手册', icon: 'sunflower',
    mount(body, ctx) {
      body.classList.add('town-sheet');
      const l = life();
      const choices = h('div.town-choices');
      const destinations = l.zone === 'street' ? ['shop', 'neighbor', 'home', 'farm'] : ['street'];
      for (const dest of destinations) {
        const link = button(places[dest], 'go-' + dest, () => go(dest));
        link.prepend(icon(pictures[dest], { size: 30 }));
        choices.append(link);
      }
      body.append(h('h3', '想去哪里？'), choices, h('p', '点地面走路，点门进屋。拖动画面环顾四周，用双指或滚轮缩放。'),
        h('p', '停手半分钟后，角色会自己安排时间。关掉网页也可以，过几小时来看看近况。'),
        h('h3', '随身物品'), h('p', l.snack ? '一包阿麦烤的小面包。' : '口袋空空，正好轻装散步。'));
      const actions = h('div.town-choices');
      if (l.zone === 'farm') {
        actions.append(button('集市', 'market', () => open('market')), button('仓库', 'barn', () => open('barn')),
          button('农务手册', 'menu', () => open('menu')));
        if (panels.has('farmhouse')) actions.append(button('农舍', 'farmhouse', () => open('farmhouse')));
      }
      if (panels.has('avatar')) actions.append(button('换装', 'avatar', () => open('avatar')));
      actions.append(button('设置', 'settings', () => open('settings')));
      if (S.keep) actions.append(button('保存个人链接', 'keep', () => open('keep'), 'sky'));
      actions.append(h('a.btn.btn--small.btn--paper', { href: '/' }, '回到首页'));
      body.append(h('h3', '我的小镇'), actions, h('p.town-fine', '个人链接是换浏览器时回家的钥匙，请私下保管。'));
      ctx.subscribe('life', () => { if (life().zone !== l.zone) ctx.close(); });
    },
  });
  const portrait = portraitFace();
  const location = h('strong');
  const time = h('time');
  const find = h('button.town-player.paper', { type: 'button', title: '找到我', 'aria-label': '找到我', dataset: { town: 'focus' },
    on: { click: () => life().zone === 'farm' ? controller.focusMe() : view.life.focus() } }, portrait, h('span', location, time));
  const diary = h('button.town-shortcut', { type: 'button', dataset: { town: 'diary' }, on: { click: () => open('diary') } },
    icon('first_note', { size: 34 }), h('span', '近况'));
  const guide = h('button.town-shortcut', { type: 'button', dataset: { town: 'guide' }, on: { click: () => open('guide') } },
    svgIcon('book', 32), h('span', '手册'));
  const strip = h('nav.town-strip', { 'aria-label': '小镇' }, find, h('div.town-tools.wood', diary, guide));
  const foot = h('nav.town-foot', { 'aria-label': '附近' });
  document.getElementById('hud').append(strip, foot);
  let previous;
  let tools = false;
  function farmTools(e) {
    tools = !tools;
    if (!tools) controller.setTool('hand');
    document.body.classList.toggle('farm-tools', tools);
    e.currentTarget.textContent = tools ? '收起农具' : '农具';
    refresh();
  }
  function refresh() {
    const l = life();
    if (!l) return;
    const player = store.state.players[store.pid];
    if (player) {
      showPortrait(portrait, portraitSpec(store.pid, player), view);
      portrait.style.backgroundColor = player.color;
    }
    location.textContent = places[l.zone];
    time.textContent = clock.format(store.now());
    diary.classList.toggle('unread', l.events.some((e) => e.at > l.readAt));
    if (l.route) foot.querySelector('.town-hint')?.remove();
    if (l.zone === previous) return;
    previous = l.zone;
    tools = false;
    document.body.classList.remove('farm-tools');
    document.body.dataset.town = l.zone;
    foot.replaceChildren();
    if (l.zone === 'street') {
      // Leave the street free of task buttons. The doors and the book both work.
      if (l.events.length === 0 && store.now() - l.bornAt < 20000) {
        const hint = h('span.town-hint.paper', '点地面走走，点一扇门进去看看');
        foot.append(hint);
        setTimeout(() => hint.remove(), 9000);
      }
    } else if (l.zone === 'farm') {
      foot.append(button('回街上', 'street', () => go('street')), button('农具', 'tools', farmTools, 'sun'));
    } else {
      foot.append(button('出门', 'street', () => go('street')),
        button(interactions[l.zone], 'interact', () => controller.life.interact(), 'sun'));
    }
  }
  store.subscribe('life', refresh);
  store.subscribe('players', refresh);
  setInterval(() => { time.textContent = clock.format(store.now()); }, 5000);
  S.life = { refresh };
  refresh();
}
