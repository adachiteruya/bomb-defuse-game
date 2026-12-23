# Stop Talking and Everybody Explodes

Web と Arduino を組み合わせた、2人協力型の爆弾解除ゲームです。
1人がスマートフォンで解除マニュアルを読んで指示を出し、もう1人が爆弾役の Arduino を操作して、制限時間内の解除を目指します。

## 構成

| デバイス | 役割 |
|---|---|
| Arduino UNO R4 WiFi（爆弾） | LEDマトリクスに4桁の数字、4色LEDで状態、7セグLEDで残り時間を表示。ボタン・ダイヤル・ワイヤーの操作を、確定ボタンでサーバへ送信 |
| Mac（サーバ・記号画面） | ゲームの進行管理、ランダムな状態の生成、正誤判定。画面は爆弾の一部として色付きの記号を4つ表示し、記号の色で解除順を示す |
| スマートフォン（指示役） | 解除マニュアルを表示。ミス時に振動・警告 |

3台を同じ Wi-Fi につなぎ、WebSocket でリアルタイムに通信します。

詳しい仕様は [spec.md](spec.md)、開発ルールは [CLAUDE.md](CLAUDE.md)、いまの進み具合は [PROGRESS.md](PROGRESS.md) にまとめています。

## ディレクトリ

```
shared/rules.js         ルール定義（マニュアル表示・正誤判定・状態生成の共通データ）
shared/symbols.js       記号モジュールの記号（SVG）
shared/protocol.js      通信メッセージの形式
web/manual/             解除マニュアル画面（スマホ向け）
web/symbols/            記号画面（Mac）
server/index.js         ゲームサーバ（ファイルの配信と WebSocket）
server/game.js          ゲームの進行
server/ranking.js       ランキングの保存
web/dev/                仮の爆弾（開発用）
arduino/bomb/           爆弾本体のスケッチ
arduino/hw_test/        配線の確認スケッチ
scripts/check-rules.js  ルールの総当たりチェック
scripts/check-protocol.js 通信メッセージのチェック
scripts/check-game.js   ゲーム進行のチェック
spec.md                 仕様書
PROGRESS.md             進捗メモ
CLAUDE.md               開発ルール
```

## 使い方

### はじめに（1回だけ）

```bash
npm install
```

### サーバを起動する

```bash
npm start
```

マニュアルや Arduino の接続先がターミナルに表示されます。ブラウザで http://localhost:8000/web/manual/ を開くとマニュアルが見られます。

### 本番の遊び方

1. `npm start` でサーバを起動し、表示される「Arduino の接続先」の IP アドレスを確かめる
2. `arduino/bomb/arduino_secrets.h.example` をコピーして `arduino_secrets.h` を作り、Wi-Fi の名前・パスワードと、1 の IP アドレスを書く（公開しない）
3. `arduino/bomb/bomb.ino` を Arduino に書き込む。ライブラリは ArduinoGraphics、ArduinoHttpClient、ArduinoJson を入れておく
4. Mac のブラウザで http://localhost:8000/web/symbols/ を開く（F キーで全画面）。「爆弾：つながっています」と出ればOK
5. 指示役はスマホで `http://<MacのIPアドレス>:8000/web/manual/` を開く
6. スマホの「基本」で爆弾役と指示役の名前を入れて「スタート」（Mac のスペースキーでも開始できる）。始まると「順番」以降のページが開く
7. クリアすると残り時間でランキングに載る（Mac の `data/ranking.json` に保存。公開しない）。R キーで最初の画面に戻る
8. ランキングを消すときは、記号画面の開始前の画面にある「ランキングをリセット」を押し、確認で OK を押す（消す前の記録は `data/ranking-backup-日時.json` に残る）

### Arduino なしで遊ぶ（開発用）

http://localhost:8000/web/dev/ を開くと、ブラウザが記号画面と爆弾の代わりになります。マニュアルを別のタブかスマホで開けば、ゲームを最初から最後まで試せます。
スマホから開くときは、同じ Wi-Fi につないで `http://<Macの名前>.local:8000/web/manual/` を開きます（Macの名前は `scutil --get LocalHostName` で確認できます）。

### ルールを確認する

`shared/rules.js` を変更したら、すべての状態で必ずどれかのルールに当てはまるかを確認します。

```bash
npm run check-rules
```

通信メッセージの形式（`shared/protocol.js`）やゲームの進行（`server/game.js`）を変更したら、まとめてチェックします。

```bash
npm run check
```

## ゲームの仕組み

- 爆弾の情報は爆弾役にしか見えない。指示役はマニュアルだけを見て、会話で解除する
- Mac の画面の記号の色（4色）で、4つのモジュールのうち3つを解く順番が決まる
- 各モジュールで見る情報は1つに固定（ボタン→4色LED、ダイヤル→4桁の数字、ワイヤー→LEDの点滅、記号→画面の記号）
- 記号の色によって、同じ情報でも「着眼点」が変わる（色を見るか個数を見るか、など）
- ミスすると残り時間が10秒減り、3回ミスするか時間切れで爆発

## ハードウェア（予定）

| ピン | 部品 |
|---|---|
| D2 / D3 / D4 / D5 | LED 赤 / 青 / 緑 / 黄 |
| D6 / D7 / D8 | 確定ボタン / 右ボタン / 左ボタン |
| D10 | 圧電スピーカー |
| A0 | 可変抵抗（ダイヤル） |
| A2 / A3 / A4 / A5 | 抜くワイヤー 赤 / 青 / 緑 / 黄 |
| D11 / D12 | 7セグLED（TM1637）CLK / DIO（残り時間） |

D9 は使用しません（開発に使っている基板で故障しているため）。A1 は空きです。
