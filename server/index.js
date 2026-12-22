// Mac で動かすゲームサーバ（Issue #7）
// - express で web/ と shared/ を配信する（マニュアル・記号画面がここから読み込む）
// - /ws で WebSocket を受け付け、接続ごとに役（bomb / screen / manual）を覚える
// - ゲームの進行（開始・判定・タイマー）は game.js（Issue #10）
// 起動: npm start（DEBUG=1 npm start で、今のモジュールと正解をターミナルに出す）
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import {
  WS_PATH, ROLES, TIMER_ROLES, RANKING_ROLES, parseClientMessage, stateFor, errorMessage, rankingMessage,
} from '../shared/protocol.js';
import { matchRule, MODULES } from '../shared/rules.js';
import { Game } from './game.js';
import { Ranking } from './ranking.js';

const PORT = Number(process.env.PORT) || 8000;
// Mac の画面は爆弾役から見えるので、正解はふだん表示しない
const DEBUG = process.env.DEBUG === '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- ランキング ----------
// RANKING_FILE で保存先を変えられる（試すときに本番の記録を消さないため）
const ranking = new Ranking(process.env.RANKING_FILE || path.join(ROOT, 'data', 'ranking.json'));
let lastRank = null; // 直前にクリアした記録の順位

// クリアした瞬間に記録を残す
let prevPhase = 'idle';
function recordIfCleared() {
  if (game.phase === 'cleared' && prevPhase !== 'cleared') {
    const names = game.names ?? { bomb: 'ななし', manual: 'ななし' };
    lastRank = ranking.add({ bomb: names.bomb, manual: names.manual, remaining: game.finalRemaining, mistakes: game.mistakes });
    console.log(`[ランキング] ${names.bomb} ＆ ${names.manual}  残り ${game.finalRemaining} 秒  ${lastRank} 位`);
    sendToRoles(RANKING_ROLES, rankingMessage(ranking.list, lastRank));
  }
  if (game.phase === 'playing' && prevPhase !== 'playing') lastRank = null;
  prevPhase = game.phase;
}

// ---------- ゲームの進行 ----------
const game = new Game({
  events: {
    onChange: () => { broadcastState(); logProgress(); recordIfCleared(); },
    onResult: (ok) => {
      console.log(ok ? '[正解]' : `[ミス] ${game.mistakes}回目（残り ${game.remaining} 秒）`);
      for (const [ws, c] of clients) if (c.role) send(ws, { type: 'result', ok, mistakes: game.mistakes });
    },
    onTimer: (remaining) => sendToRoles(TIMER_ROLES, { type: 'timer', remaining }),
  },
});
setInterval(() => game.tick(), 100);

let lastLogged = '';
function logProgress() {
  const key = `${game.phase}/${game.solved}`;
  if (key === lastLogged) return;
  lastLogged = key;
  if (game.phase === 'playing') {
    console.log(`[進行] 解除 ${game.solved}/3`);
    if (DEBUG) {
      const id = game.currentModule;
      const { rule } = matchRule(id, game.bomb, game.remaining);
      console.log(`  DEBUG: 今は ${MODULES[id].name} → ${rule.then}  正解 ${JSON.stringify(rule.answer(game.bomb))}`);
    }
  } else {
    console.log(`[段階] ${game.phase}`);
  }
}

// ---------- HTTP（ファイルの配信） ----------
const app = express();
// ブラウザが古いファイルを使い続けないよう、毎回サーバに確かめさせる（ルールを変えたときにスマホが古いままにならないように）
const noCache = { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') };
app.use('/web', express.static(path.join(ROOT, 'web'), noCache));
app.use('/shared', express.static(path.join(ROOT, 'shared'), noCache));
app.get('/', (req, res) => res.redirect('/web/manual/'));

const server = http.createServer(app);

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, path: WS_PATH });
const clients = new Map(); // ws → { role, name }

const send = (ws, msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };

// 役ごとに中身を変えて全員へ送る（manual には爆弾の情報が入らない）
export function broadcastState() {
  const snap = game.snapshot();
  for (const [ws, c] of clients) if (c.role) send(ws, stateFor(c.role, snap));
}

const bombCount = () => [...clients.values()].filter((c) => c.role === 'bomb').length;

// 指定した役の機器へ同じメッセージを送る
export function sendToRoles(roles, msg) {
  for (const [ws, c] of clients) if (roles.includes(c.role)) send(ws, msg);
}

const label = (c) => c.role ?? '（役なし）';
const counts = () => ROLES.map((r) => `${r}:${[...clients.values()].filter((c) => c.role === r).length}`).join(' ');

wss.on('connection', (ws, req) => {
  const c = { role: null, addr: req.socket.remoteAddress };
  clients.set(ws, c);
  console.log(`[接続] ${c.addr}`);

  ws.on('message', (data) => {
    const parsed = parseClientMessage(String(data), c.role);
    if (!parsed.ok) {
      console.log(`[形式エラー] ${label(c)}: ${parsed.error}`);
      send(ws, errorMessage(parsed.error));
      return;
    }
    const msg = parsed.msg;
    switch (msg.type) {
      case 'hello':
        c.role = msg.role;
        console.log(`[hello] ${c.addr} → ${c.role}  （${counts()}）`);
        send(ws, stateFor(c.role, game.snapshot()));
        if (c.role === 'bomb') game.setBombConnected(true);
        if (RANKING_ROLES.includes(c.role)) send(ws, rankingMessage(ranking.list, lastRank));
        if (c.role === 'bomb' || c.role === 'screen') {
          if (game.phase === 'playing') send(ws, { type: 'timer', remaining: game.remaining });
        }
        break;
      case 'wires':
        game.setPulledWires(msg.pulled);
        break;
      case 'start': {
        const why = game.start();
        if (why) { console.log(`[開始できない] ${why}`); send(ws, errorMessage(why)); }
        break;
      }
      case 'names': {
        const why = game.setNames(msg);
        if (why) send(ws, errorMessage(why));
        else console.log(`[名前] 爆弾役 ${msg.bomb} ／ 指示役 ${msg.manual}`);
        break;
      }
      case 'clearRanking':
        if (game.phase === 'playing') { send(ws, errorMessage('プレイ中はランキングをリセットできません')); break; }
        {
          const count = ranking.list.length;
          ranking.clear();
          lastRank = null;
          console.log(`[ランキング] リセットしました（${count} 件${count ? `、消す前の記録は ${path.relative(ROOT, ranking.backup)}` : ''}）`);
          sendToRoles(RANKING_ROLES, rankingMessage(ranking.list, null));
        }
        break;
      case 'reset':
        game.reset();
        break;
      case 'submit': {
        const why = game.submit(msg);
        if (why) send(ws, errorMessage(why));
        break;
      }
      default:
        break;
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    if (c.role === 'bomb' && bombCount() === 0) game.setBombConnected(false);
    console.log(`[切断] ${label(c)} ${c.addr}  （${counts()}）`);
  });
});

// ---------- 起動 ----------
// 同じネットワークの機器からつなぐための IPv4 アドレスを表示する
function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

server.listen(PORT, () => {
  const host = os.hostname().replace(/\.local$/, '');
  console.log(`サーバを起動しました（ポート ${PORT}）`);
  console.log(`  記号画面:     http://localhost:${PORT}/web/symbols/`);
  console.log(`  マニュアル:   http://localhost:${PORT}/web/manual/`);
  console.log(`  スマホから:   http://${host}.local:${PORT}/web/manual/`);
  const ips = lanAddresses();
  if (ips.length) for (const ip of ips) console.log(`  Arduino の接続先: ws://${ip}:${PORT}${WS_PATH}`);
  else console.log('  ※ IPv4 アドレスが見つかりません（Arduino はつなげません）');
});
