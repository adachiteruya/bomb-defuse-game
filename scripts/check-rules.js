// ルールの総当たりチェック
// - どんな爆弾の状態でも、必ずどれかのルールに当てはまるか
// - 各ルールが実際に出てくるか（絶対に出ないルールがないか）と、その出やすさ
// - 正解の入力を judge に渡すと必ず正解になるか
// 実行: npm run check-rules
import {
  MODULES, MODULE_IDS, GROUP_OF, GROUP_COLORS, LED_COLORS, SYMBOL_COUNT, TIME_LIMIT_SEC,
  matchRule, judge, generateState,
} from '../shared/rules.js';
import { SYMBOL_IDS } from '../shared/symbols.js';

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

// 記号の並びを全列挙（12個から4個を選んで並べる = 11880 通り）
const symbolStates = [];
(function perm(prefix) {
  if (prefix.length === SYMBOL_COUNT) { symbolStates.push(prefix); return; }
  for (const id of SYMBOL_IDS) if (!prefix.includes(id)) perm([...prefix, id]);
})([]);

const SAMPLE = { serial: '4829', leds: null, symbols: ['s1', 's2', 's3', 's4'] };
let failures = 0;

for (const id of MODULE_IDS) {
  const mod = MODULES[id];
  for (const g of ['A', 'B']) {
    const symbolColor = GROUP_COLORS[g][0];
    const hits = new Array(mod.groups[g].rules.length).fill(0);
    let total = 0;
    // モジュールごとに関係する情報だけを全列挙し、ほかは固定して高速化
    const serials = id === 'dial' ? Array.from({ length: 10000 }, (_, i) => String(i).padStart(4, '0')) : [SAMPLE.serial];
    const leds = id === 'button' || id === 'wire' ? ledStates : [ledStates[0]];
    const syms = id === 'symbol' ? symbolStates : [SAMPLE.symbols];
    const t = TIME_LIMIT_SEC;

    for (const serial of serials) for (const l of leds) for (const symbols of syms) {
      const state = { serial, leds: l, symbols, symbolColor };
      const { index, rule } = matchRule(id, state, t);
      if (index < 0) { failures++; console.error('どのルールにも当てはまらない', id, g, state, t); continue; }
      hits[index]++; total++;
      // 正解を入れたら正解になるか
      const ans = rule.answer(state);
      const input = { ...ans };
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
  const symOk = s.symbols.length === SYMBOL_COUNT && new Set(s.symbols).size === SYMBOL_COUNT
    && s.symbols.every((id) => SYMBOL_IDS.includes(id));
  if (!/^\d{4}$/.test(s.serial) || litN < 1 || litN > 3 || blinkN > 2 || !symOk || !GROUP_OF[s.symbolColor]) {
    failures++; console.error('generateState が範囲外', s);
  }
}

console.log(failures === 0 ? '\nOK: すべてのチェックに通りました' : `\nNG: ${failures} 件の問題`);
process.exit(failures === 0 ? 0 : 1);
