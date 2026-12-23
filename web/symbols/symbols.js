// 記号画面（Issue #11）：screen の役でサーバにつなぎ、記号を記号の色で大きく出す
// 操作：スペース / Enter で開始、R でやり直し（開始前の画面に戻す）
import { COLORS, MAX_MISTAKES } from '../../shared/rules.js';
import { symbolSvg } from '../../shared/symbols.js';
import { WS_PATH } from '../../shared/protocol.js';

const $ = (id) => document.getElementById(id);
let ws = null;
let state = { phase: 'idle', mistakes: 0 };
let lastError = '';
let rank = { list: [], last: null };
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function connect() {
  ws = new WebSocket(`ws://${location.host}${WS_PATH}`);
  ws.onopen = () => { ws.send(JSON.stringify({ type: 'hello', role: 'screen' })); setConn(true); };
  ws.onclose = () => { setConn(false); setTimeout(connect, 2000); };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'state') { const prev = state.phase; state = msg; lastError = ''; render(prev); }
    if (msg.type === 'result') onResult(msg.ok);
    if (msg.type === 'ranking') { rank = msg; render(state.phase); }
    if (msg.type === 'error') { lastError = msg.message; render(state.phase); }
  };
}
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

function setConn(ok) {
  $('conn').textContent = ok ? '' : 'サーバに接続中…';
  $('conn').className = `conn ${ok ? 'ok' : 'ng'}`;
}

// ---------- 音（Mac から鳴らす。WebAudio で作るのでファイルは不要） ----------
let audio = null;
function sound(kind) {
  audio ??= new AudioContext();
  const t = audio.currentTime;
  const play = (freq, start, dur, type = 'square', vol = 0.15) => {
    const o = audio.createOscillator(); const g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t + start);
    g.gain.setValueAtTime(vol, t + start); g.gain.exponentialRampToValueAtTime(0.001, t + start + dur);
    o.connect(g).connect(audio.destination); o.start(t + start); o.stop(t + start + dur);
  };
  if (kind === 'ok') { play(880, 0, 0.12); play(1320, 0.12, 0.2); }
  if (kind === 'miss') { play(160, 0, 0.5, 'sawtooth', 0.25); }
  if (kind === 'cleared') { [523, 659, 784, 1047].forEach((f, i) => play(f, i * 0.13, 0.3, 'triangle', 0.2)); }
  if (kind === 'exploded') {
    // ノイズで爆発音
    const len = audio.sampleRate * 1.5;
    const buf = audio.createBuffer(1, len, audio.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = audio.createBufferSource(); const g = audio.createGain();
    g.gain.value = 0.8; src.buffer = buf; src.connect(g).connect(audio.destination); src.start();
    play(60, 0, 1.2, 'sine', 0.6);
  }
}

function onResult(ok) {
  sound(ok ? 'ok' : 'miss');
  if (!ok) {
    document.body.classList.remove('miss');
    void document.body.offsetWidth; // アニメーションをやり直す
    document.body.classList.add('miss');
  }
}

// ランキングの上位を表にする
function rankingTable(size) {
  const list = rank.list.slice(0, size);
  if (!list.length) return '';
  return `<h2>ランキング</h2><table>${list.map((r, i) => `
    <tr class="${rank.last === i + 1 && state.phase === 'cleared' ? 'is-last' : ''}"><th>${i + 1}</th>
      <td>${esc(r.bomb)} ＆ ${esc(r.manual)}</td><td class="num">${fmt(r.remaining)}</td><td class="miss">${'✕'.repeat(r.mistakes)}</td></tr>`).join('')}</table>`;
}

function render(prevPhase) {
  const { phase, mistakes = 0 } = state;
  $('mistakes').innerHTML = phase === 'idle' ? ''
    : Array.from({ length: MAX_MISTAKES }, (_, i) => `<span class="${i < mistakes ? 'x' : 'o'}">✕</span>`).join('');

  // 記号（プレイ中・終了後）
  const show = phase !== 'idle' && state.symbols;
  $('board').hidden = !show;
  if (show) {
    const color = COLORS[state.symbolColor].hex;
    $('symbols').innerHTML = state.symbols.map((id, i) =>
      `<div class="cell" style="color:${color}">${symbolSvg(id, 200)}<span class="num">${i + 1}</span></div>`).join('');
  }

  // 開始前・クリア・爆発の画面
  const ov = $('overlay');
  ov.hidden = phase === 'playing';
  ov.className = `overlay ${phase}`;
  $('ready').innerHTML = '';
  $('ranking').innerHTML = '';
  $('clear-ranking').hidden = true;
  const n = state.names;
  const pair = n ? `爆弾役 ${esc(n.bomb)} ／ 指示役 ${esc(n.manual)}` : '';
  if (phase === 'idle') {
    const r = state.ready ?? {};
    $('title').innerHTML = 'Stop Talking and<br>Everybody Explodes'; // ゲームの名前
    $('sub').innerHTML = lastError ? esc(lastError) : (pair || '指示役のスマホで名前を入れてスタート');
    $('ready').innerHTML = `
      <li class="${r.bomb ? 'ok' : 'ng'}">爆弾：${r.bomb ? 'つながっています' : 'つながっていません'}</li>
      <li class="${r.wires ? 'ok' : 'ng'}">ワイヤー：${r.wires ? '4本とも刺さっています' : '抜けています'}</li>`;
    $('hint').textContent = 'スマホのスタート、またはスペースキーで開始';
    $('ranking').innerHTML = rankingTable(5);
    $('clear-ranking').hidden = rank.list.length === 0;
  } else if (phase === 'cleared') {
    $('title').textContent = '解除成功！';
    $('sub').innerHTML = `${pair ? `${pair}<br>` : ''}残り <b>${fmt(state.finalRemaining ?? 0)}</b>　ミス ${mistakes} 回${rank.last ? `　<b class="rank-no">${rank.last} 位</b>` : ''}`;
    $('hint').textContent = 'R キーで最初の画面に戻る';
    $('ranking').innerHTML = rankingTable(5);
  } else if (phase === 'exploded') {
    $('title').textContent = '爆発…';
    $('sub').textContent = mistakes >= MAX_MISTAKES ? 'ミスが3回になりました' : '時間切れ';
    $('hint').textContent = 'R キーで最初の画面に戻る';
  }
  if (prevPhase === 'playing' && phase === 'cleared') sound('cleared');
  if (prevPhase === 'playing' && phase === 'exploded') sound('exploded');
}

// ランキングのリセット：まちがえて押しても消えないように確認する
$('clear-ranking').addEventListener('click', (e) => {
  e.currentTarget.blur(); // スペースキーでもう一度押されないように
  if (window.confirm('ランキングをリセットして本当によろしいですか？\n（今までの記録がすべて消えます）')) {
    send({ type: 'clearRanking' });
  }
});

document.addEventListener('keydown', (e) => {
  audio ??= new AudioContext(); // ブラウザは操作があるまで音を出せないので、キー操作で準備する
  if ((e.key === ' ' || e.key === 'Enter') && state.phase !== 'playing') { e.preventDefault(); send({ type: 'start' }); }
  if (e.key === 'r' || e.key === 'R') send({ type: 'reset' });
  if (e.key === 'f' || e.key === 'F') document.documentElement.requestFullscreen?.();
});

connect();
render('idle');
