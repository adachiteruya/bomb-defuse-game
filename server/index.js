// Mac で動かすゲームサーバ（Issue #7）
// - express で web/ と shared/ を配信する（マニュアル・記号画面がここから読み込む）
// - /ws で WebSocket を受け付け、接続ごとに役（bomb / screen / manual）を覚える
// - ゲームの進行（開始・判定・タイマー）は Issue #10 で game.js に実装する
// 起動: npm start
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import {
  WS_PATH, ROLES, parseClientMessage, stateFor, errorMessage,
} from '../shared/protocol.js';

const PORT = Number(process.env.PORT) || 8000;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- ゲームの状態（#10 で中身を作る） ----------
const game = { phase: 'idle', bomb: null, solved: 0, mistakes: 0, endAt: null };

// ---------- HTTP（ファイルの配信） ----------
const app = express();
app.use('/web', express.static(path.join(ROOT, 'web')));
app.use('/shared', express.static(path.join(ROOT, 'shared')));
app.get('/', (req, res) => res.redirect('/web/manual/'));

const server = http.createServer(app);

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, path: WS_PATH });
const clients = new Map(); // ws → { role, name }

const send = (ws, msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };

// 役ごとに中身を変えて全員へ送る（manual には爆弾の情報が入らない）
export function broadcastState() {
  for (const [ws, c] of clients) if (c.role) send(ws, stateFor(c.role, game));
}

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
        send(ws, stateFor(c.role, game));
        break;
      case 'start':
      case 'reset':
      case 'submit':
        // TODO(#10): ゲームの進行を実装する
        console.log(`[${msg.type}] ${label(c)}（まだ実装していません）`);
        send(ws, errorMessage(`${msg.type} はまだ実装していません（Issue #10）`));
        break;
      default:
        break;
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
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
  console.log(`  マニュアル:   http://localhost:${PORT}/web/manual/`);
  console.log(`  スマホから:   http://${host}.local:${PORT}/web/manual/`);
  const ips = lanAddresses();
  if (ips.length) for (const ip of ips) console.log(`  Arduino の接続先: ws://${ip}:${PORT}${WS_PATH}`);
  else console.log('  ※ IPv4 アドレスが見つかりません（Arduino はつなげません）');
});
