// 爆弾解除ゲームのルール定義（唯一の正解データ）
// - Web のマニュアル画面はこのファイルから表を描画する
// - 後で Mac のサーバも同じファイルを import して正誤判定に使う
// ブラウザ・Node どちらでも動く ES Module。
import { SYMBOL_IDS, symbolNo, symbolRow } from './symbols.js';

// ---------- 基本設定 ----------
export const TIME_LIMIT_SEC = 240;   // 制限時間 4分（爆弾の7セグLEDに表示）
export const PENALTY_SEC = 10;       // ミス1回で減る秒数
export const MAX_MISTAKES = 3;       // この回数ミスすると爆発

export const COLORS = {
  red:    { label: '赤', hex: '#e5383b' },
  blue:   { label: '青', hex: '#2f6fde' },
  green:  { label: '緑', hex: '#2a9d4b' },
  yellow: { label: '黄', hex: '#e9b500' },
  white:  { label: '白', hex: '#f4f4f4' },
};
export const LED_COLORS = ['red', 'blue', 'green', 'yellow'];
export const WIRE_COLORS = ['red', 'blue', 'yellow', 'white'];
export const SYMBOL_COLORS = ['red', 'blue', 'green', 'yellow']; // Mac の画面の記号の色
export const SYMBOL_COUNT = 4;       // 画面に並べる記号の数

export const BUTTON_LABEL = { L: '左', R: '右' };

// 記号の色 → 着眼点グループ
export const GROUP_OF = { red: 'A', green: 'A', blue: 'B', yellow: 'B' };
export const GROUP_COLORS = { A: ['red', 'green'], B: ['blue', 'yellow'] };

// 記号の色 → 解除する順番（4モジュールのうち3つ。各モジュールは1色で休み）
export const ORDER = {
  red:    ['button', 'dial', 'wire'],
  blue:   ['symbol', 'button', 'dial'],
  green:  ['wire', 'symbol', 'button'],
  yellow: ['dial', 'wire', 'symbol'],
};

// ---------- 状態を読むヘルパー ----------
// state = {
//   serial: '4829',                                   // LEDマトリクスに流す4桁の数字
//   leds: { red: 'off'|'on'|'blink', ... },           // 4色LED
//   symbols: ['s3', 's10', 's5', 's7'],               // Mac の画面に左から並べる記号（位置 1〜4）
//   symbolColor: 'red',                               // 記号の色（順番と着眼点を決める）
// }
const lit = (s, c) => s.leds[c] !== 'off';
const blinking = (s, c) => s.leds[c] === 'blink';
const litCount = (s) => LED_COLORS.filter((c) => lit(s, c)).length;
const blinkColors = (s) => LED_COLORS.filter((c) => blinking(s, c));
const digits = (s) => s.serial.split('').map(Number);
const digitSum = (s) => digits(s).reduce((a, b) => a + b, 0);
// 記号: 位置は 1〜4（左から）
const symPos = (s, id) => s.symbols.indexOf(id) + 1;
const byNo = (s) => [...s.symbols].sort((a, b) => symbolNo(a) - symbolNo(b)); // 番号の小さい順
const rowCounts = (s) => {                 // 段ごとの記号の数 { 1: 2, 3: 1, ... }
  const c = {};
  for (const id of s.symbols) c[symbolRow(id)] = (c[symbolRow(id)] || 0) + 1;
  return c;
};
const rowSizes = (s) => Object.values(rowCounts(s)).sort((a, b) => b - a); // 例 [2,1,1]
const topRow = (s) => Math.min(...s.symbols.map(symbolRow)); // いちばん上の段（段の数字が小さいほど上）
const loners = (s) => s.symbols.filter((id) => rowCounts(s)[symbolRow(id)] === 1); // 仲間のいない記号（左から順）

const ALWAYS = () => true;

// ---------- モジュール ----------
// rules は「上から順に判定し、最初に当てはまったものを実行」。
// test(state, t) : t は確定ボタンを押した瞬間の残り秒数（今は使っていない）
// answer(state)  : 正解の入力（判定用）
export const MODULES = {
  button: {
    name: 'ボタン',
    looks: '4色LED',
    operation: '左右のボタンを指定された回数押してから、確定ボタンを押す。',
    groups: {
      A: {
        focus: '点灯しているLEDの「色」',
        rules: [
          { if: '赤と青が両方点灯している', then: '右を2回押す',
            test: (s) => lit(s, 'red') && lit(s, 'blue'), answer: () => ({ presses: ['R', 'R'] }) },
          { if: '黄が点灯している', then: '左を1回押す',
            test: (s) => lit(s, 'yellow'), answer: () => ({ presses: ['L'] }) },
          { if: '緑が消えている', then: '右を1回押す',
            test: (s) => !lit(s, 'green'), answer: () => ({ presses: ['R'] }) },
          { if: 'それ以外', then: '左を2回押す',
            test: ALWAYS, answer: () => ({ presses: ['L', 'L'] }) },
        ],
      },
      B: {
        focus: '点灯しているLEDの「個数」（点滅も1個と数える）',
        rules: [
          { if: '1個', then: '左を1回押す',
            test: (s) => litCount(s) === 1, answer: () => ({ presses: ['L'] }) },
          { if: '2個', then: '右を1回押す',
            test: (s) => litCount(s) === 2, answer: () => ({ presses: ['R'] }) },
          { if: 'それ以外（3個以上）', then: '左 → 右 の順に1回ずつ押す',
            test: ALWAYS, answer: () => ({ presses: ['L', 'R'] }) },
        ],
      },
    },
  },

  dial: {
    name: 'ダイヤル',
    looks: '4桁の数字',
    operation: 'ダイヤルを目盛り 1〜4 のどれかに合わせて、確定ボタンを押す。',
    groups: {
      A: {
        focus: '4桁の数字の「合計」（例: 4829 → 4+8+2+9 = 23）',
        rules: [
          { if: '合計が25以上', then: '目盛り 4',
            test: (s) => digitSum(s) >= 25, answer: () => ({ dial: 4 }) },
          { if: '合計が18以上', then: '目盛り 3',
            test: (s) => digitSum(s) >= 18, answer: () => ({ dial: 3 }) },
          { if: '合計が偶数', then: '目盛り 2',
            test: (s) => digitSum(s) % 2 === 0, answer: () => ({ dial: 2 }) },
          { if: 'それ以外', then: '目盛り 1',
            test: ALWAYS, answer: () => ({ dial: 1 }) },
        ],
      },
      B: {
        focus: '各桁の「大きさ」（左から1番目＝最初に流れてくる数字）',
        rules: [
          { if: '左から1番目が5以上', then: '目盛り 1',
            test: (s) => digits(s)[0] >= 5, answer: () => ({ dial: 1 }) },
          { if: '左から3番目が、左から2番目より大きい', then: '目盛り 3',
            test: (s) => digits(s)[2] > digits(s)[1], answer: () => ({ dial: 3 }) },
          { if: '4桁の中に 0 がある', then: '目盛り 4',
            test: (s) => digits(s).includes(0), answer: () => ({ dial: 4 }) },
          { if: 'それ以外', then: '目盛り 2',
            test: ALWAYS, answer: () => ({ dial: 2 }) },
        ],
      },
    },
  },

  wire: {
    name: 'ワイヤー',
    looks: 'LEDの点滅',
    operation: '指定された色の線をブレッドボードから抜いて、確定ボタンを押す。間違えた線を抜いたら、差し直してからやり直す。',
    groups: {
      A: {
        focus: '点滅しているLEDの「色」',
        rules: [
          { if: '点滅しているLEDがない', then: '白を抜く',
            test: (s) => blinkColors(s).length === 0, answer: () => ({ wires: ['white'] }) },
          { if: '赤が点滅している', then: '青を抜く',
            test: (s) => blinking(s, 'red'), answer: () => ({ wires: ['blue'] }) },
          { if: '2個以上点滅している', then: '黄を抜く',
            test: (s) => blinkColors(s).length >= 2, answer: () => ({ wires: ['yellow'] }) },
          { if: 'それ以外', then: '赤を抜く',
            test: ALWAYS, answer: () => ({ wires: ['red'] }) },
        ],
      },
      B: {
        focus: '点滅しているLEDの「個数」',
        rules: [
          { if: '0個', then: '赤を抜く',
            test: (s) => blinkColors(s).length === 0, answer: () => ({ wires: ['red'] }) },
          { if: '1個', then: '点滅しているLEDと同じ色の線を抜く（緑のときは白）',
            test: (s) => blinkColors(s).length === 1,
            answer: (s) => { const c = blinkColors(s)[0]; return { wires: [c === 'green' ? 'white' : c] }; } },
          { if: 'それ以外（2個以上）', then: '青と黄の2本を抜く',
            test: ALWAYS, answer: () => ({ wires: ['blue', 'yellow'] }) },
        ],
      },
    },
  },

  symbol: {
    name: '記号',
    looks: 'Macの画面の記号',
    operation: '画面に並んだ4つの記号から1つを選ぶ。ダイヤルを、選んだ記号の画面での位置（記号の下に出ている 1〜4）に合わせて、確定ボタンを押す。記号表の番号とは別なので注意。',
    symbolTable: true, // マニュアルに記号表を出す
    groups: {
      A: {
        focus: '記号表の「番号」',
        rules: [
          { if: '記号表の番号 1 の記号が画面にある', then: '4つのうち、記号表の番号がいちばん大きい記号を選ぶ',
            test: (s) => s.symbols.some((id) => symbolNo(id) === 1),
            answer: (s) => ({ symbol: symPos(s, byNo(s).at(-1)) }) },
          { if: 'それ以外', then: '4つのうち、記号表の番号がいちばん小さい記号を選ぶ',
            test: ALWAYS, answer: (s) => ({ symbol: symPos(s, byNo(s)[0]) }) },
        ],
      },
      B: {
        focus: '記号表の「段」（同じ段の記号は仲間）',
        rules: [
          { if: '同じ段の記号が3つある', then: '仲間外れの1つを選ぶ',
            test: (s) => rowSizes(s)[0] === 3, answer: (s) => ({ symbol: symPos(s, loners(s)[0]) }) },
          { if: '同じ段の記号が2つずつ、2組ある', then: '上の段の組のうち、左にあるほうを選ぶ',
            test: (s) => rowSizes(s)[0] === 2 && rowSizes(s)[1] === 2,
            answer: (s) => ({ symbol: symPos(s, s.symbols.find((id) => symbolRow(id) === topRow(s))) }) },
          { if: '同じ段の記号が2つある', then: '仲間のいない2つのうち、左にあるほうを選ぶ',
            test: (s) => rowSizes(s)[0] === 2, answer: (s) => ({ symbol: symPos(s, loners(s)[0]) }) },
          { if: 'それ以外（4つとも違う段）', then: '1段目の記号を選ぶ',
            test: ALWAYS, answer: (s) => ({ symbol: symPos(s, s.symbols.find((id) => symbolRow(id) === 1)) }) },
        ],
      },
    },
  },
};

export const MODULE_IDS = Object.keys(MODULES);

// ---------- ランダムな爆弾を作る ----------
export function generateState(rand = Math.random) {
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const shuffled = (arr) => arr.map((v) => [rand(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);

  const serial = Array.from({ length: 4 }, () => Math.floor(rand() * 10)).join('');
  const litN = 1 + Math.floor(rand() * 3);              // 1〜3個点灯
  const litSet = shuffled(LED_COLORS).slice(0, litN);
  const blinkN = Math.floor(rand() * Math.min(3, litN + 1)); // 0〜2個（点灯数まで）点滅
  const blinkSet = shuffled(litSet).slice(0, blinkN);
  const leds = Object.fromEntries(LED_COLORS.map((c) => [
    c, blinkSet.includes(c) ? 'blink' : litSet.includes(c) ? 'on' : 'off',
  ]));
  const symbols = shuffled(SYMBOL_IDS).slice(0, SYMBOL_COUNT);
  return { serial, leds, symbols, symbolColor: pick(SYMBOL_COLORS) };
}

// ---------- 判定 ----------
// 今のモジュールで当てはまるルールを返す
export function matchRule(moduleId, state, t) {
  const group = MODULES[moduleId].groups[GROUP_OF[state.symbolColor]];
  const index = group.rules.findIndex((r) => r.test(state, t));
  return { index, rule: group.rules[index] };
}

// input = { presses: ['L','R'], dial: 1-4, wires: ['blue'], symbol: 1-4 }
// t = 確定ボタンを押した瞬間の残り秒数
export function judge(moduleId, state, input, t) {
  const { index, rule } = matchRule(moduleId, state, t);
  const ans = rule.answer(state);
  const sameList = (a = [], b = []) => a.length === b.length && a.every((v, i) => v === b[i]);
  const sameSet = (a = [], b = []) => sameList([...a].sort(), [...b].sort());

  let ok;
  switch (moduleId) {
    case 'button': ok = sameList(input.presses, ans.presses); break;
    case 'dial':   ok = input.dial === ans.dial; break;
    case 'wire':   ok = sameSet(input.wires, ans.wires); break;
    case 'symbol': ok = input.symbol === ans.symbol; break;
    default: throw new Error(`unknown module: ${moduleId}`);
  }
  return { ok, ruleIndex: index, expected: ans };
}
