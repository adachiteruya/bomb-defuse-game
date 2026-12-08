// ルールの総当たりチェック
// - どんな爆弾の状態・残り時間でも、必ずどれかのルールに当てはまるか
// - 各ルールが実際に出てくるか（絶対に出ないルールがないか）と、その出やすさ
// - 正解の入力を judge に渡すと必ず正解になるか
// 実行: npm run check-rules
import {
  MODULES, MODULE_IDS, GROUP_OF, GROUP_TIMERS, LED_COLORS, TIME_LIMIT_SEC,
  matchRule, judge, generateState,
} from '../shared/rules.js';

// generateState が作りうる LED の組み合わせを全列挙（1〜3個点灯、点滅は点灯中の0〜2個）
const ledStates = [];
for (let mask = 0; mask < 3 ** 4; mask++) {
  const leds = {};
  let m = mask;
  for (const c of LED_COLORS) { leds[c] = ['off', 'on', 'blink'][m % 3]; m = Math.floor(m / 3); }
  const litN = LED_COLORS.filter((c) => leds[c] !== 'off').length;
  const blinkN = LED_COLORS.filter((c) => leds[c] === 'blink').length;
  if (litN >= 1 && litN <= 3 && blinkN <= 2) ledStates.push(leds);
}

const secOnes = (t) => (t % 60) % 10;
let failures = 0;

for (const id of MODULE_IDS) {
  const mod = MODULES[id];
  for (const g of ['A', 'B']) {
    const timerColor = GROUP_TIMERS[g][0];
    const hits = new Array(mod.groups[g].rules.length).fill(0);
    let total = 0;
    // 数字に関係するのは dial だけなので、それ以外は数字を間引いて高速化
    const serials = id === 'dial' ? Array.from({ length: 10000 }, (_, i) => String(i).padStart(4, '0')) : ['4829'];
    const leds = id === 'dial' ? [ledStates[0]] : ledStates;
    const times = mod.timed ? Array.from({ length: TIME_LIMIT_SEC + 1 }, (_, i) => i) : [TIME_LIMIT_SEC];

    for (const serial of serials) for (const l of leds) for (const t of times) {
      const state = { serial, leds: l, timerColor };
      const { index, rule } = matchRule(id, state, t);
      if (index < 0) { failures++; console.error('どのルールにも当てはまらない', id, g, state, t); continue; }
      hits[index]++; total++;
      // 正解を入れたら正解になるか
      const ans = rule.answer(state);
      const input = { ...ans };
      if (id === 'light' && ans.secOnes !== undefined && secOnes(t) !== ans.secOnes) continue; // その瞬間は押せない
      if (!judge(id, state, input, t).ok) { failures++; console.error('正解が不正解になる', id, g, state, t); }
    }
    const dist = hits.map((h, i) => `${i + 1}:${((h / total) * 100).toFixed(1)}%`).join('  ');
    console.log(`${mod.name.padEnd(6, '　')} グループ${g}  ${dist}`);
    hits.forEach((h, i) => { if (h === 0) { failures++; console.error(`  ⚠ ルール${i + 1}は絶対に出ない`); } });
  }
}

// generateState が仕様どおりの状態を作るか
for (let i = 0; i < 5000; i++) {
  const s = generateState();
  const litN = LED_COLORS.filter((c) => s.leds[c] !== 'off').length;
  const blinkN = LED_COLORS.filter((c) => s.leds[c] === 'blink').length;
  if (!/^\d{4}$/.test(s.serial) || litN < 1 || litN > 3 || blinkN > 2 || !GROUP_OF[s.timerColor]) {
    failures++; console.error('generateState が範囲外', s);
  }
}

console.log(failures === 0 ? '\nOK: すべてのチェックに通りました' : `\nNG: ${failures} 件の問題`);
process.exit(failures === 0 ? 0 : 1);
