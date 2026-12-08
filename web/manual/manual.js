// マニュアル画面：shared/rules.js の内容を表にして表示する
import {
  MODULES, MODULE_IDS, ORDER, TIMER_COLORS, GROUP_TIMERS, COLORS, LED_COLORS, WIRE_COLORS,
  LIGHT_LEVELS, TIME_LIMIT_SEC, PENALTY_SEC, MAX_MISTAKES,
} from '../../shared/rules.js';

const TABS = [
  { id: 'basics', label: '基本' },
  { id: 'order', label: '順番' },
  ...MODULE_IDS.map((id) => ({ id, label: MODULES[id].name.replace('センサー', '') })),
];

const chip = (color, text = COLORS[color].label) =>
  `<span class="chip chip--${color}"><span class="chip__dot" style="--c:${COLORS[color].hex}"></span>${text}</span>`;
const moduleLink = (id) => `<a class="mod-link" href="#${id}">${MODULES[id].name}</a>`;
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// ---------- 各ページ ----------
function basicsPage() {
  return `
    <section class="sheet">
      <h2 class="sheet__title">ゲームの流れ</h2>
      <ol class="steps">
        <li>Macの画面で<strong>タイマーの文字の色</strong>を確認し、「<a class="mod-link" href="#order">順番</a>」の表で解除する3つのモジュールと順番を決める。</li>
        <li>1つ目のモジュールのページを開き、そのページの「見るもの」だけを爆弾側に聞く。</li>
        <li>タイマーの色に合う表を<strong>上から順に</strong>確認し、最初に当てはまった操作を伝える。</li>
        <li>爆弾側は操作してから<strong>確定ボタン</strong>を押す。正解なら次のモジュールへ。</li>
        <li>3つすべて解除できたら成功。</li>
      </ol>
    </section>

    <section class="sheet">
      <h2 class="sheet__title">2人とも見えるもの</h2>
      <dl class="facts">
        <div><dt>タイマー（Macの画面）</dt>
          <dd>残り時間と<strong>文字の色</strong>（${TIMER_COLORS.map((c) => chip(c)).join(' ')}）。制限時間は ${fmtTime(TIME_LIMIT_SEC)}。</dd></div>
      </dl>
    </section>

    <section class="sheet">
      <h2 class="sheet__title">爆弾側にしか見えないもの</h2>
      <dl class="facts">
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
        <div><dt>ダイヤル</dt><dd>目盛り 1〜4。${moduleLink('dial')}で使う。</dd></div>
        <div><dt>光センサー</dt><dd>${Object.values(LIGHT_LEVELS).map((v) => `「${v}」`).join('・')}の3段階。${moduleLink('light')}で使う。</dd></div>
        <div><dt>ワイヤー</dt><dd>抜いて使う。${moduleLink('wire')}で使う。</dd></div>
        <div><dt>確定ボタン</dt><dd>どのモジュールでも、操作が終わったら最後に押す。</dd></div>
      </dl>
    </section>

    <section class="sheet sheet--warn">
      <h2 class="sheet__title">ミスしたとき</h2>
      <ul class="bullets">
        <li>残り時間が <strong>${PENALTY_SEC}秒</strong> 減り、このスマホが振動する。</li>
        <li><strong>${MAX_MISTAKES}回</strong>ミスするか、時間切れになると爆発。</li>
        <li>順番を間違えても、そのモジュールの操作としては不正解になる。</li>
      </ul>
    </section>`;
}

function orderPage() {
  const rows = TIMER_COLORS.map((c) => {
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
      <p class="lead">最初に<strong>Macのタイマーの文字の色</strong>を確認する。<br>その色の行の順に3つのモジュールを解除する。4つ目のモジュールは使わない（休み）。</p>
      <div class="table-wrap">
        <table class="order">
          <thead><tr><th scope="col">タイマー</th><th scope="col">1番目</th><th scope="col">2番目</th><th scope="col">3番目</th><th scope="col">休み</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
    <section class="sheet">
      <h2 class="sheet__title">タイマーの色は、各モジュールの表選びにも使う</h2>
      <p class="lead">${GROUP_TIMERS.A.map((c) => chip(c)).join(' ')} のときと ${GROUP_TIMERS.B.map((c) => chip(c)).join(' ')} のときで、同じものを見ても<strong>着眼点</strong>が変わる。</p>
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
        <h3 class="group__head">タイマーが ${GROUP_TIMERS[g].map((c) => chip(c)).join(' ')} のとき</h3>
        <p class="group__focus"><span class="label">着眼点</span>${grp.focus}</p>
        <ol class="rules">${rules}</ol>
      </section>`;
  }).join('');

  const usedIn = TIMER_COLORS.filter((c) => ORDER[c].includes(id))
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
    ${groups}`;
}

// ---------- 画面の切り替え ----------
const tabsEl = document.getElementById('tabs');
const pageEl = document.getElementById('page');

tabsEl.innerHTML = TABS.map((t) => `<a class="tab" href="#${t.id}" data-tab="${t.id}">${t.label}</a>`).join('');

function render() {
  const id = location.hash.slice(1);
  const current = TABS.some((t) => t.id === id) ? id : 'basics';
  pageEl.innerHTML = current === 'basics' ? basicsPage()
    : current === 'order' ? orderPage()
    : modulePage(current);
  tabsEl.querySelectorAll('.tab').forEach((a) => {
    const on = a.dataset.tab === current;
    a.classList.toggle('is-active', on);
    if (on) { a.setAttribute('aria-current', 'page'); a.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
    else a.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
render();
