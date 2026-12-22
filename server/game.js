// ゲームの進行（Issue #10）
// - 開始・判定・ミス・タイマー・クリア／爆発を管理する
// - 通信は扱わない。何か起きたら events のコールバックを呼ぶので、index.js がそれを各機器へ送る
// - 時計（now）と乱数（rand）を外から渡せるので、チェック用スクリプトで時間を進めて試せる
import {
  generateState, judge, ORDER, TIME_LIMIT_SEC, PENALTY_SEC, MAX_MISTAKES,
} from '../shared/rules.js';
import { remainingSec, submitToInput } from '../shared/protocol.js';

const STEPS = 3; // 解除するモジュールの数

export class Game {
  constructor({ now = () => Date.now(), rand = Math.random, events = {} } = {}) {
    this.now = now;
    this.rand = rand;
    // onChange(): 段階・ミス・進み具合が変わった / onResult(ok): 判定した / onTimer(remaining): 残り秒数が変わった
    this.events = { onChange() {}, onResult() {}, onTimer() {}, ...events };
    this.phase = 'idle';
    this.bomb = null;
    this.solved = 0;
    this.mistakes = 0;
    this.endAt = null;
    this.ready = { bomb: false, wires: false };
    this.lastRemaining = null;
    this.names = null;          // { bomb, manual }：遊ぶ2人の名前（ランキング用）。リセットしても残す
    this.finalRemaining = null; // クリアしたときの残り秒数
  }

  // 名前を決める（プレイ中は変えない）
  setNames(names) {
    if (this.phase === 'playing') return 'プレイ中は名前を変えられません';
    this.names = { bomb: names.bomb, manual: names.manual };
    this.events.onChange();
    return null;
  }

  // 今解除すべきモジュール（プレイ中だけ）
  get currentModule() {
    return this.phase === 'playing' ? ORDER[this.bomb.symbolColor][this.solved] : null;
  }

  get remaining() {
    return this.endAt ? remainingSec(this.endAt, this.now()) : null;
  }

  // 爆弾の接続とワイヤーの状態（開始できるかどうか）
  setBombConnected(connected) {
    this.ready = { ...this.ready, bomb: connected, wires: connected && this.ready.wires };
    this.events.onChange();
  }

  setPulledWires(pulled) {
    const wires = pulled.length === 0;
    if (wires !== this.ready.wires) {
      this.ready = { ...this.ready, wires };
      this.events.onChange();
    }
  }

  // 開始。始められないときは理由の文字列を返す（始められたら null）
  start() {
    if (this.phase === 'playing') return 'すでにプレイ中です';
    if (!this.ready.bomb) return '爆弾（Arduino）がつながっていません';
    if (!this.ready.wires) return 'ワイヤーが抜けています。全部刺してから始めてください';
    this.bomb = generateState(this.rand);
    this.solved = 0;
    this.mistakes = 0;
    this.endAt = this.now() + TIME_LIMIT_SEC * 1000;
    this.finalRemaining = null;
    this.phase = 'playing';
    this.lastRemaining = null;
    this.events.onChange();
    this.tick();
    return null;
  }

  reset() {
    this.phase = 'idle';
    this.bomb = null;
    this.solved = 0;
    this.mistakes = 0;
    this.endAt = null;
    this.finalRemaining = null;
    this.lastRemaining = null;
    this.events.onChange();
  }

  // 確定ボタンの入力を判定する。プレイ中でなければ理由の文字列を返す
  submit(msg) {
    if (this.phase !== 'playing') return 'プレイ中ではありません';
    if (this.tick()) return 'プレイ中ではありません'; // ちょうど時間切れ
    const moduleId = this.currentModule;
    const { ok } = judge(moduleId, this.bomb, submitToInput(moduleId, msg), this.remaining);
    if (ok) {
      this.solved += 1;
      if (this.solved >= STEPS) {
        this.finalRemaining = this.remaining;
        this.phase = 'cleared';
      }
    } else {
      this.mistakes += 1;
      this.endAt -= PENALTY_SEC * 1000;
      if (this.mistakes >= MAX_MISTAKES) this.phase = 'exploded';
    }
    this.events.onResult(ok);
    this.events.onChange();
    if (this.phase === 'playing') this.tick();
    return null;
  }

  // 時計を進める（index.js が短い間隔で呼ぶ）。時間切れで爆発したら true を返す
  tick() {
    if (this.phase !== 'playing') return false;
    const r = this.remaining;
    if (r !== this.lastRemaining) {
      this.lastRemaining = r;
      this.events.onTimer(r);
    }
    if (r <= 0) {
      this.phase = 'exploded';
      this.events.onChange();
      return true;
    }
    return false;
  }

  // protocol.js の stateFor() に渡す形
  snapshot() {
    return {
      phase: this.phase, bomb: this.bomb, solved: this.solved, mistakes: this.mistakes,
      endAt: this.endAt, ready: this.ready, names: this.names, finalRemaining: this.finalRemaining,
    };
  }
}
