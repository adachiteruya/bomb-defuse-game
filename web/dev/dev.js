// 仮の爆弾（開発用）：screen と bomb の2つの役でサーバにつなぐ
import { COLORS, LED_COLORS, WIRE_COLORS } from '../../shared/rules.js';
import { symbolSvg } from '../../shared/symbols.js';
import { WS_PATH } from '../../shared/protocol.js';

const $ = (id) => document.getElementById(id);
const fmt = (sec) => (sec == null ? '-:--' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);

function log(dir, role, msg) {
  const el = $('log');
  el.textContent = `${new Date().toLocaleTimeString()} ${dir} ${role.padEnd(6)} ${JSON.stringify(msg)}\n` + el.textContent;
}

// 役ごとに WebSocket をつなぐ（切れたら2秒後につなぎ直す）
function connect(role, onMessage, onOpen) {
  const api = { send: () => {} };
  const open = () => {
    const ws = new WebSocket(`ws://${location.host}${WS_PATH}`);
    api.send = (msg) => { if (ws.readyState === 1) { ws.send(JSON.stringify(msg)); log('→', role, msg); } };
    ws.onopen = () => { api.send({ type: 'hello', role }); onOpen?.(); };
    ws.onmessage = (e) => { const msg = JSON.parse(e.data); if (msg.type !== 'timer') log('←', role, msg); onMessage(msg); };
    ws.onclose = () => setTimeout(open, 2000);
  };
  open();
  return api;
}

// ---------- 爆弾の入力 ----------
const input = { presses: [], dial: 1, pulled: new Set() };

$('dial').append(...[1, 2, 3, 4].map((n) => {
  const l = document.createElement('label');
  l.innerHTML = `<input type="radio" name="dial" value="${n}" ${n === 1 ? 'checked' : ''}> ${n}`;
  l.querySelector('input').onchange = () => { input.dial = n; renderSelected(); };
  return l;
}));
$('wires').append(...WIRE_COLORS.map((c) => {
  const l = document.createElement('label');
  l.innerHTML = `<input type="checkbox" checked> <span style="color:${COLORS[c].hex}">${COLORS[c].label}</span>`;
  l.querySelector('input').onchange = (e) => {
    if (e.target.checked) input.pulled.delete(c); else input.pulled.add(c);
    bomb.send({ type: 'wires', pulled: [...input.pulled] });
  };
  return l;
}));
const renderPresses = () => { $('presses').textContent = input.presses.length ? input.presses.map((p) => (p === 'L' ? '左' : '右')).join(' → ') : '（なし）'; };
$('btnL').onclick = () => { input.presses.push('L'); renderPresses(); };
$('btnR').onclick = () => { input.presses.push('R'); renderPresses(); };
$('submit').onclick = () => {
  bomb.send({ type: 'submit', presses: input.presses, dial: input.dial, wires: [...input.pulled] });
  input.presses = []; // Arduino と同じく、確定したら押した記録を消す
  renderPresses();
};

// ---------- 爆弾（bomb） ----------
let localTimer = null;
let remaining = null;
const bomb = connect('bomb', (msg) => {
  if (msg.type === 'state') {
    $('serial').textContent = msg.serial ?? '----';
    $('leds').innerHTML = LED_COLORS.map((c) => `<div class="led ${msg.leds?.[c] ?? 'off'}" style="--c:${COLORS[c].hex}" title="${COLORS[c].label}"></div>`).join('');
    if (msg.phase !== 'playing') { clearInterval(localTimer); localTimer = null; }
    if (msg.remaining != null) setRemaining(msg.remaining);
  }
  if (msg.type === 'timer') setRemaining(msg.remaining);
  if (msg.type === 'result') {
    $('result').innerHTML = msg.ok ? '<b class="ok">正解</b>' : `<b class="ng">ミス（${msg.mistakes}回目）</b>`;
  }
  if (msg.type === 'error') $('result').innerHTML = `<span class="ng">${msg.message}</span>`;
}, () => bomb.send({ type: 'wires', pulled: [...input.pulled] }));

// Arduino と同じく、timer が届かない間は自分で1秒ずつ減らす
function setRemaining(r) {
  remaining = r;
  $('seg').textContent = fmt(r);
  clearInterval(localTimer);
  localTimer = setInterval(() => { if (remaining > 0) { remaining -= 1; $('seg').textContent = fmt(remaining); } }, 1000);
}

// ---------- 記号画面（screen） ----------
let symbols = [];
const PHASE_LABEL = { idle: '開始前', playing: 'プレイ中', cleared: 'クリア！', exploded: '爆発…' };
const screen = connect('screen', (msg) => {
  if (msg.type === 'state') {
    $('phase').textContent = PHASE_LABEL[msg.phase] ?? msg.phase;
    $('phase').className = `phase ${msg.phase === 'cleared' ? 'ok' : msg.phase === 'exploded' ? 'ng' : ''}`;
    $('solved').textContent = msg.solved ?? 0;
    $('mistakes').textContent = msg.mistakes;
    const r = msg.ready ?? {};
    $('ready').textContent = msg.phase === 'playing' ? '' : `爆弾: ${r.bomb ? '接続中' : '未接続'}　ワイヤー: ${r.wires ? '全部刺さっている' : '抜けている（または未確認）'}`;
    symbols = msg.symbols ?? [];
    const color = msg.symbolColor ? COLORS[msg.symbolColor].hex : '#888';
    $('symbols').innerHTML = symbols.map((id, i) => `
      <div class="sym-cell" data-pos="${i + 1}" style="color:${color}">${symbolSvg(id, 56)}<span>${i + 1}</span></div>`).join('');
    renderSelected();
  }
  if (msg.type === 'error') log('!', 'screen', msg);
});
function renderSelected() {
  document.querySelectorAll('.sym-cell').forEach((el) => el.classList.toggle('is-selected', Number(el.dataset.pos) === input.dial));
}

// 開始・リセットは screen の役で送る
$('start').onclick = () => screen.send({ type: 'start' });
$('reset').onclick = () => screen.send({ type: 'reset' });
