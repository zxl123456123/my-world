import { createFarmScope, farmsOnDevice, rememberFarm, startFarm, farmLinkPath, hasIdentity } from './net/farm.js';
import { waysBack } from './ui/link-open.js';
import { ready } from './i18n/index.js';

const byId = (id) => document.getElementById(id);
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const towns = () => farmsOnDevice(storage).filter(({ id }) => hasIdentity(storage, id));
const start = byId('new-town');
const enter = byId('continue');
const dialog = byId('town-dialog');
const choices = byId('choices');

function choose(label) {
  choices.replaceChildren();
  byId('dialog-title').textContent = label;
  dialog.showModal();
}

function render() {
  const rows = towns();
  enter.hidden = !rows.length;
  start.classList.toggle('btn--paper', Boolean(rows.length));
  start.hidden = Boolean(rows.length);
  byId('more-towns').hidden = !rows.length;
  if (rows.length) {
    enter.href = createFarmScope(rows[0].id).path;
    byId('greeting').textContent = rows[0].name || '小镇还在等你。';
  }
}

start.onclick = async () => {
  if (start.disabled) return;
  const error = byId('front-error');
  error.textContent = '';
  try {
    storage.setItem('hh.check', '1');
    storage.removeItem('hh.check');
  } catch {
    error.textContent = '请先允许此网站保存数据，以免丢失小镇。';
    return;
  }
  start.disabled = true;
  const result = await startFarm();
  if (result.ok) {
    const scope = createFarmScope(result.id);
    try {
      storage.setItem(scope.key('hh.key'), JSON.stringify(result.secret));
      rememberFarm(storage, { id: result.id });
      location.assign(scope.path);
      return;
    } catch { error.textContent = '无法保存钥匙，请检查浏览器的存储空间。'; }
  } else {
    error.textContent = result.code === 'RATE' ? '刚刚建了好几个小镇，请稍后再试。'
      : result.code === 'FULL' ? '小镇暂时住满了，请稍后重试。' : '连接中断了，请稍后重试。';
  }
  start.disabled = false;
};

byId('more-towns').onclick = () => {
  choose('这台设备上的小镇');
  for (const row of towns()) {
    const link = document.createElement('a');
    link.className = 'btn btn--paper btn--small';
    link.href = createFarmScope(row.id).path;
    link.textContent = row.name || '还没起名的小镇';
    choices.append(link);
  }
  const another = document.createElement('button');
  another.className = 'btn btn--small';
  another.textContent = '再建一个小镇';
  another.onclick = () => { dialog.close(); start.click(); };
  choices.append(another);
};
byId('recover').onclick = async () => {
  await ready();
  choose('找回小镇');
  choices.append(waysBack({ ask: false, title: false, onLink: (got) => location.assign(farmLinkPath(got)) }));
};
byId('dismiss').onclick = () => dialog.close();
window.addEventListener('pageshow', () => { start.disabled = false; render(); });
window.addEventListener('storage', render);
render();
