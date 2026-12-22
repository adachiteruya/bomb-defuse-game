// 通信メッセージの形式のチェック
// - 正しいメッセージは通り、まちがったメッセージははじかれるか
// - 役ごとに、見えてはいけない情報が混ざっていないか
// - 残り秒数の計算と、submit から判定への変換が正しいか
// 実行: npm run check-protocol
import { generateState, judge, matchRule, TIME_LIMIT_SEC } from '../shared/rules.js';
import {
  parseClientMessage, stateFor, remainingSec, submitToInput, timerMessage, sortRanking, rankingMessage, RANKING_SIZE,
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
ok('{"type":"wires","pulled":["red","green"]}', 'bomb', 'wires');
ok('{"type":"wires","pulled":[]}', 'bomb', '空の wires');
ng('{"type":"wires","pulled":["white"]}', 'bomb', 'wires にない色');
ng('{"type":"wires","pulled":[]}', 'screen', 'screen が wires');
ng('こんにちは', 'bomb', 'JSON でない');
ng('{"role":"bomb"}', null, 'type がない');
ng('{"type":"hello","role":"timer"}', null, '知らない role');
ng('{"type":"start"}', null, 'hello の前');
ok('{"type":"start"}', 'manual', 'manual が start（スマホのスタートボタン）');
ng('{"type":"start"}', 'bomb', 'bomb が start');
ok('{"type":"names","bomb":"たろう","manual":"はなこ"}', 'manual', 'names');
ok('{"type":"clearRanking"}', 'screen', 'ランキングのリセット');
ng('{"type":"clearRanking"}', 'manual', 'スマホからはランキングをリセットできない');
ng('{"type":"clearRanking"}', 'bomb', 'bomb からはランキングをリセットできない');
ok('{"type":"names","bomb":" a ","manual":"b"}', 'screen', 'screen が names');
ng('{"type":"names","bomb":"","manual":"はなこ"}', 'manual', '空の名前');
ng('{"type":"names","bomb":"   ","manual":"はなこ"}', 'manual', '空白だけの名前');
ng('{"type":"names","bomb":"1234567890123","manual":"b"}', 'manual', '13文字の名前');
ng('{"type":"names","bomb":"a"}', 'manual', '片方だけ');
ng('{"type":"names","bomb":"a","manual":"b"}', 'bomb', 'bomb が names');
check(parseClientMessage('{"type":"names","bomb":" a ","manual":"b"}', 'manual').msg.bomb === 'a', '名前の前後の空白を取る');
ng('{"type":"submit","presses":["L"],"dial":1,"wires":[]}', 'screen', 'screen が submit');
ng('{"type":"submit","presses":["X"],"dial":1,"wires":[]}', 'bomb', 'presses に X');
ng('{"type":"submit","presses":[],"dial":5,"wires":[]}', 'bomb', 'dial が 5');
ng('{"type":"submit","presses":[],"dial":2,"wires":["white"]}', 'bomb', 'ない色のワイヤー');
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
check(Object.keys(manual).sort().join() === 'finalRemaining,mistakes,names,phase,type', 'manual には爆弾の情報を送らない（名前とクリアの時間だけ）');
check(bomb.remaining === TIME_LIMIT_SEC, `開始直後の残り時間は ${TIME_LIMIT_SEC}`);
check(Object.keys(stateFor('screen', { phase: 'idle', bomb: null, mistakes: 0, ready: {} })).sort().join() === 'mistakes,names,phase,ready,type', '開始前は記号を送らない');

// ---------- ランキング ----------
{
  const r = sortRanking([
    { bomb: 'a', manual: 'b', remaining: 50, mistakes: 0, at: 1 },
    { bomb: 'c', manual: 'd', remaining: 90, mistakes: 2, at: 2 },
    { bomb: 'e', manual: 'f', remaining: 90, mistakes: 1, at: 3 },
    { bomb: 'g', manual: 'h', remaining: 90, mistakes: 1, at: 4 },
  ]);
  check(r.map((x) => x.bomb).join('') === 'egca', 'ランキングは 残り時間 → ミス → 早い記録 の順');
  const many = Array.from({ length: 15 }, (_, i) => ({ bomb: 'x', manual: 'y', remaining: i, mistakes: 0, at: i }));
  check(rankingMessage(many).list.length === RANKING_SIZE, `ランキングは上位 ${RANKING_SIZE} 件だけ送る`);
}

// ---------- 残り秒数 ----------
check(remainingSec(now + 180000, now) === 180, '180.000 秒 → 180');
check(remainingSec(now + 179001, now) === 180, '179.001 秒 → 180（切り上げ）');
check(remainingSec(now + 179000, now) === 179, '179.000 秒 → 179');
check(remainingSec(now + 1, now) === 1, '0.001 秒 → 1');
check(remainingSec(now, now) === 0 && remainingSec(now - 5000, now) === 0, '時間切れ → 0');
check(timerMessage(game, now).remaining === TIME_LIMIT_SEC, 'timer メッセージ');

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
