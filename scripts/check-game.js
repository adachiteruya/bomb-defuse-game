// ゲーム進行（server/game.js）のチェック
// 時計を自由に進められる偽の時計で、クリア・ミス・爆発・時間切れ・開始条件を試す
// 実行: npm run check-game
import { Game } from '../server/game.js';
import { matchRule, ORDER, TIME_LIMIT_SEC, PENALTY_SEC, MAX_MISTAKES } from '../shared/rules.js';

let failures = 0;
const check = (cond, label) => { if (!cond) { failures++; console.error('NG:', label); } };

// 偽の時計と、起きたことの記録
function setup() {
  let t = 1_000_000;
  const log = { changes: 0, results: [], timers: [] };
  const game = new Game({
    now: () => t,
    events: {
      onChange: () => { log.changes++; },
      onResult: (ok) => log.results.push(ok),
      onTimer: (r) => log.timers.push(r),
    },
  });
  const advance = (ms) => { t += ms; game.tick(); };
  return { game, log, advance };
}

// 今のモジュールの正解を、Arduino が送る submit の形で作る
function correctSubmit(game) {
  const id = game.currentModule;
  const ans = matchRule(id, game.bomb, game.remaining).rule.answer(game.bomb);
  return { presses: ans.presses ?? [], dial: ans.dial ?? ans.symbol ?? 1, wires: ans.wires ?? [] };
}
// 必ず不正解になる submit（今のモジュールの正解をわざと外す）
function wrongSubmit(game) {
  const s = correctSubmit(game);
  const id = game.currentModule;
  if (id === 'button') return { ...s, presses: [...s.presses, 'L', 'L', 'L'] };
  if (id === 'wire') return { ...s, wires: s.wires.length === 4 ? [] : ['red', 'blue', 'yellow', 'white'] };
  return { ...s, dial: (s.dial % 4) + 1 };
}
const ready = (game) => { game.setBombConnected(true); game.setPulledWires([]); };

// ---------- 開始の条件 ----------
{
  const { game } = setup();
  check(game.start() !== null && game.phase === 'idle', '爆弾がつながっていないと始まらない');
  game.setBombConnected(true);
  check(game.start() !== null, 'ワイヤーの状態が届く前は始まらない');
  game.setPulledWires(['blue']);
  check(game.start() !== null, 'ワイヤーが抜けていると始まらない');
  game.setPulledWires([]);
  check(game.start() === null && game.phase === 'playing', '条件がそろえば始まる');
  check(game.start() !== null, 'プレイ中にもう一度は始まらない');
  check(game.remaining === TIME_LIMIT_SEC, '開始時の残り時間');
}

// ---------- 正解を3回でクリア（ランダムな爆弾で何度も） ----------
for (let i = 0; i < 300; i++) {
  const { game, log } = setup();
  ready(game);
  game.start();
  const order = ORDER[game.bomb.symbolColor];
  for (let k = 0; k < 3; k++) {
    check(game.currentModule === order[k], `順番どおりのモジュール ${k + 1}番目`);
    game.submit(correctSubmit(game));
  }
  check(game.phase === 'cleared' && game.solved === 3 && game.mistakes === 0, '3つ正解でクリア');
  check(log.results.join() === 'true,true,true', '正解の結果が3回届く');
  check(game.submit(correctSubmit({ ...game, currentModule: 'dial', remaining: 0, bomb: game.bomb })) !== null, 'クリア後の submit は受け付けない');
}

// ---------- ミスで10秒減り、3回で爆発 ----------
for (let i = 0; i < 100; i++) {
  const { game, log, advance } = setup();
  ready(game);
  game.start();
  advance(5000); // 残り 175
  const before = game.remaining;
  game.submit(wrongSubmit(game));
  check(game.mistakes === 1 && game.remaining === before - PENALTY_SEC, 'ミスで10秒減る');
  check(game.solved === 0 && game.phase === 'playing', 'ミスしても同じモジュールのまま');
  check(log.timers.at(-1) === before - PENALTY_SEC, 'ミスのあとすぐ timer が届く');
  game.submit(correctSubmit(game));
  check(game.solved === 1, 'ミスのあと正解すれば進む');
  for (let k = 1; k < MAX_MISTAKES; k++) game.submit(wrongSubmit(game));
  check(game.phase === 'exploded' && game.mistakes === MAX_MISTAKES, '3回ミスで爆発');
}

// ---------- 時間切れ ----------
{
  const { game, log, advance } = setup();
  ready(game);
  game.start();
  for (let k = 0; k < TIME_LIMIT_SEC - 1; k++) advance(1000);
  check(game.remaining === 1 && game.phase === 'playing', '残り1秒ではまだプレイ中');
  advance(999);
  check(game.phase === 'playing', '残り0.001秒でもまだプレイ中（切り上げで1）');
  advance(1);
  check(game.phase === 'exploded', '0秒で爆発');
  check(log.timers.length === TIME_LIMIT_SEC + 1 && log.timers[0] === TIME_LIMIT_SEC && log.timers.at(-1) === 0, `timer は ${TIME_LIMIT_SEC}〜0 を1回ずつ`);
  check(game.submit(correctSubmit({ currentModule: 'dial', bomb: game.bomb, remaining: 0 })) !== null, '爆発後の submit は受け付けない');
}

// ---------- ミスの減点で時間切れになる ----------
{
  const { game, advance } = setup();
  ready(game);
  game.start();
  advance((TIME_LIMIT_SEC - 8) * 1000); // 残り 8 秒
  game.submit(wrongSubmit(game));
  check(game.remaining === 0, '残り8秒でミスすると0秒');
  advance(0);
  check(game.phase === 'exploded', 'そのまま爆発');
}

// ---------- リセットと爆弾の切断 ----------
{
  const { game } = setup();
  ready(game);
  game.start();
  game.reset();
  check(game.phase === 'idle' && game.bomb === null && game.remaining === null, 'リセットで開始前に戻る');
  game.setBombConnected(false);
  check(!game.ready.bomb && !game.ready.wires, '爆弾が切れたら開始できない状態になる');
  check(game.start() !== null, '爆弾が切れていると始まらない');
}

// ---------- 名前とクリアの時間（ランキング用） ----------
{
  const { game, advance } = setup();
  ready(game);
  check(game.setNames({ bomb: 'たろう', manual: 'はなこ' }) === null && game.names.bomb === 'たろう', '開始前は名前を決められる');
  game.start();
  check(game.setNames({ bomb: 'x', manual: 'y' }) !== null && game.names.bomb === 'たろう', 'プレイ中は名前を変えられない');
  advance(30_000);
  for (let k = 0; k < 3; k++) game.submit(correctSubmit(game));
  check(game.phase === 'cleared' && game.finalRemaining === TIME_LIMIT_SEC - 30, 'クリアしたときの残り秒数を覚える');
  advance(20_000);
  check(game.finalRemaining === TIME_LIMIT_SEC - 30, 'クリアのあと時間がたっても残り秒数は変わらない');
  game.reset();
  check(game.finalRemaining === null && game.names.bomb === 'たろう', 'リセットしても名前は残る');
}

console.log(failures === 0 ? 'OK: ゲーム進行のチェックに通りました' : `NG: ${failures} 件の問題`);
process.exit(failures === 0 ? 0 : 1);
