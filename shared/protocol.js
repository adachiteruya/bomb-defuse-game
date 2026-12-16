// 通信メッセージの形式（spec.md 6.2）
// - サーバ・記号画面・マニュアルが共通で使う。Arduino は同じ形の JSON を自分で組み立てる
// - 「役ごとに見えてよい情報だけを送る」ための組み立て関数もここに置く
import { WIRE_COLORS } from './rules.js';

export const WS_PATH = '/ws';

export const ROLES = ['bomb', 'screen', 'manual'];
export const PHASES = ['idle', 'playing', 'cleared', 'exploded'];

// 機器 → サーバ で受け付ける type と、送ってよい役
export const CLIENT_TYPES = {
  hello:  null,          // 誰でも
  submit: ['bomb'],
  wires:  ['bomb'],      // 抜けているワイヤーが変わったとき（開始前のチェックに使う）
  start:  ['screen'],
  reset:  ['screen'],
};

// 残り秒数：終了時刻から切り上げで計算する（始まった瞬間は TIME_LIMIT_SEC、0 で爆発）
export function remainingSec(endAt, now) {
  return Math.max(0, Math.ceil((endAt - now) / 1000));
}

// ---------- 機器 → サーバ のメッセージを確かめる ----------
// 正しければ { ok: true, msg }、だめなら { ok: false, error } を返す
export function parseClientMessage(text, role) {
  let msg;
  try { msg = JSON.parse(text); } catch { return { ok: false, error: 'JSON として読めません' }; }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return { ok: false, error: 'type がありません' };
  if (!(msg.type in CLIENT_TYPES)) return { ok: false, error: `知らない type です: ${msg.type}` };

  if (msg.type === 'hello') {
    return ROLES.includes(msg.role) ? { ok: true, msg } : { ok: false, error: `role が正しくありません: ${msg.role}` };
  }
  const allowed = CLIENT_TYPES[msg.type];
  if (!role) return { ok: false, error: '先に hello を送ってください' };
  if (!allowed.includes(role)) return { ok: false, error: `${role} は ${msg.type} を送れません` };

  if (msg.type === 'submit') {
    const { presses, dial, wires } = msg;
    if (!Array.isArray(presses) || !presses.every((p) => p === 'L' || p === 'R')) return { ok: false, error: 'presses は "L" か "R" の配列にしてください' };
    if (!Number.isInteger(dial) || dial < 1 || dial > 4) return { ok: false, error: 'dial は 1〜4 の整数にしてください' };
    if (!isWireList(wires)) return { ok: false, error: `wires は ${WIRE_COLORS.join(' / ')} の配列（重複なし）にしてください` };
  }
  if (msg.type === 'wires' && !isWireList(msg.pulled)) {
    return { ok: false, error: `pulled は ${WIRE_COLORS.join(' / ')} の配列（重複なし）にしてください` };
  }
  return { ok: true, msg };
}

// ワイヤーの色の配列か（重複なし）
const isWireList = (w) => Array.isArray(w) && w.every((c) => WIRE_COLORS.includes(c)) && new Set(w).size === w.length;

// submit を judge() に渡す入力に変える（記号モジュールはダイヤルの目盛りを選んだ位置として使う）
export function submitToInput(moduleId, submit) {
  const input = { presses: submit.presses, dial: submit.dial, wires: submit.wires };
  if (moduleId === 'symbol') input.symbol = submit.dial;
  return input;
}

// ---------- サーバ → 機器 のメッセージを組み立てる ----------
// game = { phase, bomb: generateState() の結果, solved: 解除した数, mistakes, endAt,
//          ready: { bomb: 爆弾がつながっているか, wires: ワイヤーが全部刺さっているか } }
export function stateFor(role, game, now = Date.now()) {
  const base = { type: 'state', phase: game.phase, mistakes: game.mistakes };
  const b = game.bomb;
  switch (role) {
    case 'bomb':
      return b
        ? { ...base, serial: b.serial, leds: b.leds, remaining: game.endAt ? remainingSec(game.endAt, now) : null }
        : base;
    case 'screen':
      // 開始前は、始められるかどうか（爆弾の接続・ワイヤー）を知らせる
      return b
        ? { ...base, symbols: b.symbols, symbolColor: b.symbolColor, solved: game.solved, ready: game.ready }
        : { ...base, ready: game.ready };
    case 'manual':
      return base; // 指示役には爆弾の情報を送らない
    default:
      throw new Error(`unknown role: ${role}`);
  }
}

export const timerMessage = (game, now = Date.now()) => ({ type: 'timer', remaining: remainingSec(game.endAt, now) });
export const resultMessage = (ok, game) => ({ type: 'result', ok, mistakes: game.mistakes });
export const errorMessage = (message) => ({ type: 'error', message });

// どの役に timer を送るか
export const TIMER_ROLES = ['bomb', 'screen'];
