// 爆弾解除ゲームのルール定義（唯一の正解データ）
// - Web のマニュアル画面はこのファイルから表を描画する
// - 後で Mac のサーバも同じファイルを import して正誤判定に使う
// ブラウザ・Node どちらでも動く ES Module。

// ---------- 基本設定 ----------
export const TIME_LIMIT_SEC = 180;   // 制限時間 3分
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
export const TIMER_COLORS = ['red', 'blue', 'green', 'yellow'];

export const LIGHT_LEVELS = {
  dark:   '手で覆う',
  normal: '何もしない',
  bright: 'スマホのライトを当てる',
};
export const BUTTON_LABEL = { L: '左', R: '右' };

// タイマーの色 → 着眼点グループ
export const GROUP_OF = { red: 'A', green: 'A', blue: 'B', yellow: 'B' };
export const GROUP_TIMERS = { A: ['red', 'green'], B: ['blue', 'yellow'] };

// タイマーの色 → 解除する順番（4モジュールのうち3つ。各モジュールは1色で休み）
export const ORDER = {
  red:    ['button', 'dial', 'wire'],
  blue:   ['light', 'button', 'dial'],
  green:  ['wire', 'light', 'button'],
  yellow: ['dial', 'wire', 'light'],
};

// ---------- 状態を読むヘルパー ----------
// state = { serial: '4829', leds: { red: 'off'|'on'|'blink', ... }, timerColor: 'red' }
const lit = (s, c) => s.leds[c] !== 'off';
const blinking = (s, c) => s.leds[c] === 'blink';
const litCount = (s) => LED_COLORS.filter((c) => lit(s, c)).length;
const blinkColors = (s) => LED_COLORS.filter((c) => blinking(s, c));
const digits = (s) => s.serial.split('').map(Number);
const digitSum = (s) => digits(s).reduce((a, b) => a + b, 0);
const minutes = (t) => Math.floor(t / 60);
const secOnes = (t) => (t % 60) % 10;
const secTens = (t) => Math.floor((t % 60) / 10);

const ALWAYS = () => true;

// ---------- モジュール ----------
// rules は「上から順に判定し、最初に当てはまったものを実行」。
// test(state, t) : t は確定ボタンを押した瞬間の残り秒数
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

  light: {
    name: '光センサー',
    looks: '残り時間',
    operation: 'センサーの明るさを指定どおりにした状態で、確定ボタンを押す。判定は「確定ボタンを押した瞬間の残り時間」で行う。',
    timed: true,
    groups: {
      A: {
        focus: '残り時間の「分」',
        rules: [
          { if: '残り2分以上', then: '手で覆って、秒の一の位が 0 のときに確定',
            test: (s, t) => minutes(t) >= 2, answer: () => ({ light: 'dark', secOnes: 0 }) },
          { if: '残り1分以上', then: '何もせず、秒の一の位が 5 のときに確定',
            test: (s, t) => minutes(t) >= 1, answer: () => ({ light: 'normal', secOnes: 5 }) },
          { if: 'それ以外（1分未満）', then: 'スマホのライトを当てて、いつでも確定',
            test: ALWAYS, answer: () => ({ light: 'bright' }) },
        ],
      },
      B: {
        focus: '残り時間の「秒の十の位」（例: 1:47 → 4）',
        rules: [
          { if: '秒の十の位が 0', then: 'スマホのライトを当てて確定',
            test: (s, t) => secTens(t) === 0, answer: () => ({ light: 'bright' }) },
          { if: '秒の十の位が奇数', then: '手で覆って確定',
            test: (s, t) => secTens(t) % 2 === 1, answer: () => ({ light: 'dark' }) },
          { if: 'それ以外', then: '何もせずに確定',
            test: ALWAYS, answer: () => ({ light: 'normal' }) },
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
  return { serial, leds, timerColor: pick(TIMER_COLORS) };
}

// ---------- 判定 ----------
// 今のモジュールで当てはまるルールを返す
export function matchRule(moduleId, state, t) {
  const group = MODULES[moduleId].groups[GROUP_OF[state.timerColor]];
  const index = group.rules.findIndex((r) => r.test(state, t));
  return { index, rule: group.rules[index] };
}

// input = { presses: ['L','R'], dial: 1-4, light: 'dark'|'normal'|'bright', wires: ['blue'] }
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
    case 'light':  ok = input.light === ans.light && (ans.secOnes === undefined || secOnes(t) === ans.secOnes); break;
    case 'wire':   ok = sameSet(input.wires, ans.wires); break;
    default: throw new Error(`unknown module: ${moduleId}`);
  }
  return { ok, ruleIndex: index, expected: ans };
}
