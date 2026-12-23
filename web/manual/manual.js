// マニュアル画面：shared/rules.js の内容を表にして表示する
import {
  MODULES, MODULE_IDS, ORDER, SYMBOL_COLORS, GROUP_COLORS, COLORS, LED_COLORS, WIRE_COLORS,
  SYMBOL_COUNT, TIME_LIMIT_SEC, PENALTY_SEC, MAX_MISTAKES,
} from '../../shared/rules.js';
import { SYMBOL_IDS, symbolNo, symbolSvg } from '../../shared/symbols.js';
import { WS_PATH, NAME_MAX } from '../../shared/protocol.js';

const TABS = [
  { id: 'basics', label: '基本' },
  { id: 'order', label: '順番' },
  ...MODULE_IDS.map((id) => ({ id, label: MODULES[id].name })),
];

const chip = (color, text = COLORS[color].label) =>
  `<span class="chip chip--${color}"><span class="chip__dot" style="--c:${COLORS[color].hex}"></span>${text}</span>`;
const moduleLink = (id) => `<a class="mod-link" href="#${id}">${MODULES[id].name}</a>`;
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// ---------- 各ページ ----------
function basicsPage() {
  return `
    <div id="entry"></div>
    <section class="sheet">
      <h2 class="sheet__title">ゲームの流れ</h2>
      <ol class="steps">
        <li>爆弾側に<strong>Macの画面の記号の色</strong>を聞き、「<a class="mod-link" href="#order">順番</a>」の表で解除する3つのモジュールと順番を決める。</li>
        <li>1つ目のモジュールのページを開き、そのページの「見るもの」だけを爆弾側に聞く。</li>
        <li>記号の色に合う表を<strong>上から順に</strong>確認し、最初に当てはまった操作を伝える。</li>
        <li>爆弾側は操作してから<strong>確定ボタン</strong>を押す。正解なら次のモジュールへ。</li>
        <li>3つすべて解除できたら成功。</li>
      </ol>
    </section>

    <section class="sheet">
      <h2 class="sheet__title">爆弾側にしか見えないもの</h2>
      <p class="lead">このマニュアルを持つ人には、爆弾は<strong>何も見えない</strong>。すべて爆弾側に聞く。</p>
      <dl class="facts">
        <div><dt>残り時間（7セグLED）</dt>
          <dd>制限時間は ${fmtTime(TIME_LIMIT_SEC)}。</dd></div>
        <div><dt>記号（Macの画面）</dt>
          <dd>${SYMBOL_COUNT}つの記号が横に並び、下に<strong>画面での位置 1〜${SYMBOL_COUNT}</strong> が出ている（記号表の番号とは別）。記号はすべて同じ色（${SYMBOL_COLORS.map((c) => chip(c)).join(' ')} のどれか）。</dd></div>
        <div><dt>4桁の数字（LEDマトリクス）</dt>
          <dd>右から左へ流れて表示される。<strong>最初に流れてくる数字が「左から1番目」</strong>。</dd></div>
        <div><dt>4色LED</dt>
          <dd>${LED_COLORS.map((c) => chip(c)).join(' ')} の4つ。それぞれ <em>消灯</em>・<em>点灯</em>・<em>点滅</em> のどれか。</dd></div>
        <div><dt>ワイヤー</dt>
          <dd>${WIRE_COLORS.map((c) => chip(c)).join(' ')} の4本。</dd></div>
      </dl>
    </section>

    <section class="sheet">
      <h2 class="sheet__title">爆弾側が触るもの</h2>
      <dl class="facts">
        <div><dt>左ボタン・右ボタン</dt><dd>${moduleLink('button')}で使う。</dd></div>
        <div><dt>ダイヤル</dt><dd>目盛り 1〜4。${moduleLink('dial')}と${moduleLink('symbol')}で使う。</dd></div>
        <div><dt>ワイヤー</dt><dd>抜いて使う。${moduleLink('wire')}で使う。</dd></div>
        <div><dt>確定ボタン</dt><dd>どのモジュールでも、操作が終わったら最後に押す。</dd></div>
      </dl>
    </section>

    <section class="sheet sheet--warn">
      <h2 class="sheet__title">ミスしたとき</h2>
      <ul class="bullets">
        <li>残り時間が <strong>${PENALTY_SEC}秒</strong> 減り、このスマホの画面が赤く光る（Android は振動もする）。</li>
        <li><strong>${MAX_MISTAKES}回</strong>ミスするか、時間切れになると爆発。</li>
        <li>順番を間違えても、そのモジュールの操作としては不正解になる。</li>
      </ul>
    </section>
    <div id="rank"></div>`;
}

function orderPage() {
  const rows = SYMBOL_COLORS.map((c) => {
    const seq = ORDER[c];
    const rest = MODULE_IDS.find((id) => !seq.includes(id));
    return `
      <tr>
        <th scope="row">${chip(c)}</th>
        ${seq.map((id, i) => `<td><span class="step-no">${i + 1}</span>${moduleLink(id)}</td>`).join('')}
        <td class="rest">${MODULES[rest].name}</td>
      </tr>`;
  }).join('');
  return `
    <section class="sheet">
      <h2 class="sheet__title">解除する順番</h2>
      <p class="lead">最初に爆弾側に<strong>Macの画面の記号の色</strong>を聞く。<br>その色の行の順に3つのモジュールを解除する。4つ目のモジュールは使わない（休み）。</p>
      <div class="table-wrap">
        <table class="order">
          <thead><tr><th scope="col">記号の色</th><th scope="col">1番目</th><th scope="col">2番目</th><th scope="col">3番目</th><th scope="col">休み</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
    <section class="sheet">
      <h2 class="sheet__title">記号の色は、各モジュールの表選びにも使う</h2>
      <p class="lead">${GROUP_COLORS.A.map((c) => chip(c)).join(' ')} のときと ${GROUP_COLORS.B.map((c) => chip(c)).join(' ')} のときで、同じものを見ても<strong>着眼点</strong>が変わる。</p>
    </section>`;
}

function modulePage(id) {
  const mod = MODULES[id];
  const groups = ['A', 'B'].map((g) => {
    const grp = mod.groups[g];
    const rules = grp.rules.map((r, i) => `
      <li class="rule${r.if.startsWith('それ以外') ? ' rule--else' : ''}">
        <span class="rule__no">${i + 1}</span>
        <span class="rule__if">${r.if}</span>
        <span class="rule__then">${r.then}</span>
      </li>`).join('');
    return `
      <section class="sheet group">
        <h3 class="group__head">記号が ${GROUP_COLORS[g].map((c) => chip(c)).join(' ')} のとき</h3>
        <p class="group__focus"><span class="label">着眼点</span>${grp.focus}</p>
        <ol class="rules">${rules}</ol>
      </section>`;
  }).join('');

  const usedIn = SYMBOL_COLORS.filter((c) => ORDER[c].includes(id))
    .map((c) => `${chip(c)} ${ORDER[c].indexOf(id) + 1}番目`).join('　');

  return `
    <section class="sheet module-head">
      <h2 class="sheet__title">${mod.name}</h2>
      <dl class="facts facts--compact">
        <div><dt>見るもの</dt><dd><strong>${mod.looks}</strong> だけ</dd></div>
        <div><dt>操作</dt><dd>${mod.operation}</dd></div>
        <div><dt>出番</dt><dd>${usedIn}</dd></div>
      </dl>
      <p class="hint">表は上から順に確認し、<strong>最初に当てはまったもの</strong>を実行する。</p>
    </section>
    ${mod.symbolTable ? symbolTable() : ''}
    ${groups}`;
}

// 記号表：番号（1〜12）と段（3つずつ）
function symbolTable() {
  const rows = [];
  for (let r = 0; r < SYMBOL_IDS.length / 3; r++) {
    const cells = SYMBOL_IDS.slice(r * 3, r * 3 + 3).map((id) => `
      <div class="symtable__cell"><span class="symtable__no">${symbolNo(id)}</span>${symbolSvg(id, 44)}</div>`).join('');
    rows.push(`<div class="symtable__row"><span class="symtable__row-label">${r + 1}段</span>${cells}</div>`);
  }
  return `
    <section class="sheet">
      <h2 class="sheet__title">記号表</h2>
      <p class="lead">爆弾側に記号の形を説明してもらい、この表から探す。<strong>同じ段の記号は仲間</strong>。</p>
      <div class="symtable">${rows.join('')}</div>
    </section>`;
}

// ---------- 画面の切り替え ----------
// ---------- サーバとつなぐ（名前の入力・ランキング・ミスの知らせ） ----------
// 開始前は「基本」だけ見られる。ゲームが始まると「順番」以降も開く。
// サーバにつながっていないときは、そのことを知らせたうえで、ふつうのマニュアルとして全部見られる。
const live = { connected: false, lost: false, phase: 'idle', mistakes: 0, names: null, finalRemaining: null, ranking: [], last: null, error: '' };
let ws = null;
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isLocked = () => live.connected && live.phase === 'idle';

// 入力中の名前（画面を書き直しても消えないように覚えておく）
const draft = {
  bomb: localStorage.getItem('name.bomb') ?? '',
  manual: localStorage.getItem('name.manual') ?? '',
};

const RETRY_MS = 2000;       // 切れたあと、つなぎ直すまでの時間
const NO_REPLY_MS = 4000;    // これだけ待っても返事がなければ、切れたとみなす
let retryTimer = null;
let replyTimer = null;

function connect() {
  clearTimeout(retryTimer);
  const sock = new WebSocket(`ws://${location.host}${WS_PATH}`);
  ws = sock;
  waitReply(); // 別の Wi-Fi にいると、失敗したことにもなかなか気づけないので、時間で区切る
  // sock !== ws は、もう使っていない古い接続からの知らせなので無視する
  sock.onopen = () => { if (sock === ws) { send({ type: 'hello', role: 'manual' }); live.connected = true; live.lost = false; onLiveChange(true); } };
  sock.onclose = () => { if (sock === ws) lost(); };
  sock.onmessage = (e) => {
    if (sock !== ws) return;
    clearTimeout(replyTimer);
    const msg = JSON.parse(e.data);
    if (msg.type === 'state') {
      const phaseChanged = msg.phase !== live.phase;
      Object.assign(live, { phase: msg.phase, mistakes: msg.mistakes, names: msg.names, finalRemaining: msg.finalRemaining });
      if (phaseChanged) live.error = '';
      onLiveChange(phaseChanged);
    }
    if (msg.type === 'ranking') { live.ranking = msg.list; live.last = msg.last; renderRank(); renderStatus(); }
    if (msg.type === 'result' && !msg.ok) flashMiss();
    if (msg.type === 'error') { live.error = msg.message; renderEntry(); }
  };
}

function waitReply() {
  clearTimeout(replyTimer);
  replyTimer = setTimeout(lost, NO_REPLY_MS);
}

// 切れたとき：画面で知らせて、少し待ってからつなぎ直す
function lost() {
  clearTimeout(replyTimer);
  const old = ws;
  ws = null;
  old?.close();
  const changed = live.connected || !live.lost;
  live.connected = false;
  live.lost = true;
  if (changed) onLiveChange(true);
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, RETRY_MS);
}

// スマホの画面をつけた・ほかのアプリから戻った・Wi-Fi が戻ったとき：すぐに確かめる
function checkNow() {
  if (document.visibilityState !== 'visible') return;
  if (ws?.readyState === 1) { send({ type: 'hello', role: 'manual' }); waitReply(); } // 返事がなければつなぎ直す
  else if (!ws) connect();
}
document.addEventListener('visibilitychange', checkNow);
window.addEventListener('pageshow', (e) => { if (e.persisted) checkNow(); });
window.addEventListener('online', checkNow);

function flashMiss() {
  navigator.vibrate?.([200, 80, 200]); // Android だけ。iPhone のブラウザは振動できない
  document.body.classList.remove('is-miss');
  void document.body.offsetWidth;
  document.body.classList.add('is-miss');
}

function onLiveChange(phaseChanged) {
  renderStatus();
  renderTabs();
  if (isLocked() && currentTab() !== 'basics') { location.hash = 'basics'; return; }
  if (phaseChanged) renderEntry();
}

function renderStatus() {
  const el = document.getElementById('live');
  if (!live.connected) {
    el.textContent = live.lost ? '⚠ サーバにつながっていません' : '';
    el.className = 'live live--lost';
    return;
  }
  const marks = Array.from({ length: MAX_MISTAKES }, (_, i) => (i < live.mistakes ? '✕' : '・')).join('');
  const text = {
    idle: '開始前：名前を入れてスタート',
    playing: `プレイ中　ミス ${marks}`,
    cleared: `解除成功！　残り ${fmtTime(live.finalRemaining ?? 0)}${live.last ? `（${live.last}位）` : ''}`,
    exploded: '爆発…',
  }[live.phase];
  el.textContent = text;
  el.className = `live live--${live.phase}`;
}

function renderTabs() {
  tabsEl.querySelectorAll('.tab').forEach((a) => {
    const locked = isLocked() && a.dataset.tab !== 'basics';
    a.classList.toggle('is-locked', locked);
    if (locked) a.setAttribute('aria-disabled', 'true'); else a.removeAttribute('aria-disabled');
  });
}

// 「基本」ページの上：名前の入力とスタート（開始前）、遊んでいる2人（プレイ中）
function renderEntry() {
  const el = document.getElementById('entry');
  if (!el) return;
  if (!live.connected) {
    el.innerHTML = !live.lost ? '' : `<section class="sheet sheet--live">
      <h2 class="sheet__title">サーバにつながっていません</h2>
      <p class="lead">スマホが <strong>Mac と同じ Wi-Fi</strong> につながっているか確かめてください。</p>
      <p class="hint">自動でつなぎ直しています。つながると、ここに名前の入力が出ます。出ないときは、ページを再読み込みしてください。</p></section>`;
    return;
  }
  if (live.phase === 'playing') {
    const n = live.names;
    el.innerHTML = `<section class="sheet sheet--live"><h2 class="sheet__title">プレイ中</h2>
      <p class="lead">${n ? `爆弾役 <strong>${esc(n.bomb)}</strong> ／ 指示役 <strong>${esc(n.manual)}</strong>` : 'がんばって！'}</p>
      <p class="hint">「<a class="mod-link" href="#order">順番</a>」から始めよう。</p></section>`;
    return;
  }
  const done = live.phase === 'cleared' || live.phase === 'exploded';
  el.innerHTML = `<section class="sheet sheet--live">
    <h2 class="sheet__title">${done ? 'もう一度遊ぶ' : 'プレイヤー'}</h2>
    <form id="entry-form" class="entry">
      <label>爆弾役の名前<input name="bomb" maxlength="${NAME_MAX}" required autocomplete="off" value="${esc(draft.bomb)}"></label>
      <label>指示役（あなた）の名前<input name="manual" maxlength="${NAME_MAX}" required autocomplete="off" value="${esc(draft.manual)}"></label>
      <button type="submit" class="start-btn">スタート</button>
      ${live.error ? `<p class="entry__error">${esc(live.error)}</p>` : ''}
      <p class="hint">スタートすると「順番」以降のページが開きます。爆弾側の準備ができてから押してください。</p>
    </form></section>`;
  const form = document.getElementById('entry-form');
  form.addEventListener('input', (e) => {
    draft[e.target.name] = e.target.value;
    localStorage.setItem(`name.${e.target.name}`, e.target.value);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const bomb = draft.bomb.trim(), manual = draft.manual.trim();
    if (!bomb || !manual) return;
    live.error = '';
    send({ type: 'names', bomb, manual });
    send({ type: 'start' });
  });
}

function renderRank() {
  const el = document.getElementById('rank');
  if (!el) return;
  if (!live.connected) { el.innerHTML = ''; return; }
  const rows = live.ranking.map((r, i) => `<tr class="${live.last === i + 1 ? 'is-last' : ''}">
      <th>${i + 1}</th><td>${esc(r.bomb)} ＆ ${esc(r.manual)}</td><td class="num">${fmtTime(r.remaining)}</td><td class="num">${'✕'.repeat(r.mistakes)}</td></tr>`).join('');
  el.innerHTML = `<section class="sheet"><h2 class="sheet__title">ランキング（残り時間の多い順）</h2>
    ${rows ? `<div class="table-wrap"><table class="rank"><thead><tr><th>位</th><th>ペア</th><th>残り</th><th>ミス</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<p class="lead">まだ記録がありません。最初のクリアを目指そう！</p>'}</section>`;
}

const currentTab = () => {
  const id = location.hash.slice(1);
  return TABS.some((t) => t.id === id) ? id : 'basics';
};

const tabsEl = document.getElementById('tabs');
const pageEl = document.getElementById('page');

tabsEl.innerHTML = TABS.map((t) => `<a class="tab" href="#${t.id}" data-tab="${t.id}">${t.label}</a>`).join('');

function render() {
  let current = currentTab();
  if (isLocked() && current !== 'basics') current = 'basics';
  pageEl.innerHTML = current === 'basics' ? basicsPage()
    : current === 'order' ? orderPage()
    : modulePage(current);
  tabsEl.querySelectorAll('.tab').forEach((a) => {
    const on = a.dataset.tab === current;
    a.classList.toggle('is-active', on);
    if (on) { a.setAttribute('aria-current', 'page'); a.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
    else a.removeAttribute('aria-current');
  });
  renderTabs();
  renderEntry();
  renderRank();
  window.scrollTo(0, 0);
}

// 鍵のかかったタブは押しても開かない
tabsEl.addEventListener('click', (e) => {
  if (e.target.closest('.tab.is-locked')) e.preventDefault();
});

window.addEventListener('hashchange', render);
render();
connect();
