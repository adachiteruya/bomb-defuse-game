// 通信メッセージの形式のチェック
// - 正しいメッセージは通り、まちがったメッセージははじかれるか
// - 役ごとに、見えてはいけない情報が混ざっていないか
// - 残り秒数の計算と、submit から判定への変換が正しいか
// 実行: npm run check-protocol
import { generateState, judge, matchRule, TIME_LIMIT_SEC } from '../shared/rules.js';
import {
  parseClientMessage, stateFor, remainingSec, submitToInput, timerMessage,
} from '../shared/protocol.js';

let failures = 0;
const check = (cond, label) => { if (!cond) { failures++; console.error('NG:', label); } };

// ---------- 受け取るメッセージ ----------
const ok = (text, role, label) => check(parseClientMessage(text, role).ok, `通るはず: ${label}`);
const ng = (text, role, label) => check(!parseClientMessage(text, role).ok, `はじくはず: ${label}`);

ok('{"type":"hello","role":"bomb"}', null, 'hello');
ok('{"type":"submit","presses":["L","R"],"dial":3,"wires":["blue"]}', 'bomb', 'submit');
ok('{"type":"submit","presses":[],"dial":1,"wires":[]}', 'bomb', '空の submit');
ok('{"type":"start"}', 'screen', 'start');
ok('{"type":"wires","pulled":["red","white"]}', 'bomb', 'wires');
ok('{"type":"wires","pulled":[]}', 'bomb', '空の wires');
ng('{"type":"wires","pulled":["green"]}', 'bomb', 'wires にない色');
ng('{"type":"wires","pulled":[]}', 'screen', 'screen が wires');
ng('こんにちは', 'bomb', 'JSON でない');
ng('{"role":"bomb"}', null, 'type がない');
ng('{"type":"hello","role":"timer"}', null, '知らない role');
ng('{"type":"start"}', null, 'hello の前');
ng('{"type":"start"}', 'manual', 'manual が start');
ng('{"type":"submit","presses":["L"],"dial":1,"wires":[]}', 'screen', 'screen が submit');
ng('{"type":"submit","presses":["X"],"dial":1,"wires":[]}', 'bomb', 'presses に X');
ng('{"type":"submit","presses":[],"dial":5,"wires":[]}', 'bomb', 'dial が 5');
ng('{"type":"submit","presses":[],"dial":2,"wires":["green"]}', 'bomb', 'ない色のワイヤー');
ng('{"type":"submit","presses":[],"dial":2,"wires":["red","red"]}', 'bomb', 'ワイヤーの重複');

// ---------- 役ごとの情報 ----------
const now = 1_000_000;
const game = {
  phase: 'playing', bomb: generateState(), solved: 1, mistakes: 2, endAt: now + TIME_LIMIT_SEC * 1000,
  ready: { bomb: true, wires: true },
};
const bomb = stateFor('bomb', game, now);
const screen = stateFor('screen', game, now);
const manual = stateFor('manual', game, now);
const BOMB_ONLY = ['serial', 'leds', 'remaining'];
const SCREEN_ONLY = ['symbols', 'symbolColor', 'solved', 'ready'];

check(BOMB_ONLY.every((k) => k in bomb) && SCREEN_ONLY.every((k) => !(k in bomb)), 'bomb には爆弾の表示だけ');
check(SCREEN_ONLY.every((k) => k in screen) && BOMB_ONLY.every((k) => !(k in screen)), 'screen には記号だけ（残り時間は出さない）');
check(Object.keys(manual).sort().join() === 'mistakes,phase,type', 'manual には爆弾の情報を送らない');
check(bomb.remaining === TIME_LIMIT_SEC, '開始直後の残り時間は 180');
check(Object.keys(stateFor('screen', { phase: 'idle', bomb: null, mistakes: 0, ready: {} })).sort().join() === 'mistakes,phase,ready,type', '開始前は記号を送らない');

// ---------- 残り秒数 ----------
check(remainingSec(now + 180000, now) === 180, '180.000 秒 → 180');
check(remainingSec(now + 179001, now) === 180, '179.001 秒 → 180（切り上げ）');
check(remainingSec(now + 179000, now) === 179, '179.000 秒 → 179');
check(remainingSec(now + 1, now) === 1, '0.001 秒 → 1');
check(remainingSec(now, now) === 0 && remainingSec(now - 5000, now) === 0, '時間切れ → 0');
check(timerMessage(game, now).remaining === 180, 'timer メッセージ');

// ---------- submit → 判定 ----------
for (let i = 0; i < 2000; i++) {
  const s = generateState();
  for (const id of ['button', 'dial', 'wire', 'symbol']) {
    const ans = matchRule(id, s, 0).rule.answer(s);
    // 正解を Arduino が送る形に直す（記号はダイヤルで位置を選ぶ）
    const submit = {
      presses: ans.presses ?? [],
      dial: ans.dial ?? ans.symbol ?? 1,
      wires: ans.wires ?? [],
    };
    check(judge(id, s, submitToInput(id, submit), 0).ok, `${id} の正解 submit が正解になる`);
  }
}

console.log(failures === 0 ? 'OK: 通信メッセージのチェックに通りました' : `NG: ${failures} 件の問題`);
process.exit(failures === 0 ? 0 : 1);
