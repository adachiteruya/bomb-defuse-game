// 記号画面（Issue #11）：screen の役でサーバにつなぎ、記号を記号の色で大きく出す
// 操作：スペース / Enter で開始、R でやり直し（開始前の画面に戻す）
import { COLORS, MAX_MISTAKES } from '../../shared/rules.js';
import { symbolSvg } from '../../shared/symbols.js';
import { WS_PATH } from '../../shared/protocol.js';

const $ = (id) => document.getElementById(id);
let ws = null;
let state = { phase: 'idle', mistakes: 0 };
let lastError = '';

function connect() {
  ws = new WebSocket(`ws://${location.host}${WS_PATH}`);
  ws.onopen = () => { ws.send(JSON.stringify({ type: 'hello', role: 'screen' })); setConn(true); };
  ws.onclose = () => { setConn(false); setTimeout(connect, 2000); };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'state') { const prev = state.phase; state = msg; lastError = ''; render(prev); }
    if (msg.type === 'result') onResult(msg.ok);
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
  if (phase === 'idle') {
    const r = state.ready ?? {};
    $('title').textContent = '爆弾解除';
    $('sub').textContent = lastError || '準備ができたら開始してください';
    $('ready').innerHTML = `
      <li class="${r.bomb ? 'ok' : 'ng'}">爆弾：${r.bomb ? 'つながっています' : 'つながっていません'}</li>
      <li class="${r.wires ? 'ok' : 'ng'}">ワイヤー：${r.wires ? '4本とも刺さっています' : '抜けています'}</li>`;
    $('hint').textContent = 'スペースキーで開始';
  } else if (phase === 'cleared') {
    $('title').textContent = '解除成功！';
    $('sub').textContent = `ミス ${mistakes} 回`;
    $('hint').textContent = 'R キーで最初の画面に戻る';
  } else if (phase === 'exploded') {
    $('title').textContent = '爆発…';
    $('sub').textContent = mistakes >= MAX_MISTAKES ? 'ミスが3回になりました' : '時間切れ';
    $('hint').textContent = 'R キーで最初の画面に戻る';
  }
  if (prevPhase === 'playing' && phase === 'cleared') sound('cleared');
  if (prevPhase === 'playing' && phase === 'exploded') sound('exploded');
}

document.addEventListener('keydown', (e) => {
  audio ??= new AudioContext(); // ブラウザは操作があるまで音を出せないので、キー操作で準備する
  if ((e.key === ' ' || e.key === 'Enter') && state.phase !== 'playing') { e.preventDefault(); send({ type: 'start' }); }
  if (e.key === 'r' || e.key === 'R') send({ type: 'reset' });
  if (e.key === 'f' || e.key === 'F') document.documentElement.requestFullscreen?.();
});

connect();
render('idle');
