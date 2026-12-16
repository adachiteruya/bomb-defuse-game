// WebSocket 接続の確認スケッチ（Issue #9 の最初の一歩）
// - 研究室の Wi-Fi につなぎ、Mac のサーバへ WebSocket で接続して bomb として hello を送る
// - サーバから届いた state / timer をシリアルモニタに出し、残り秒数を LED マトリクスに表示する
// - 15 秒ごとに ping を送り、45 秒返事がなければ切れたとみなしてつなぎ直す
// - 10 秒ごとに「接続時間・受信数・つなぎ直した回数・電波の強さ」を出す（長時間つないで安定性を見る）
// 必要なライブラリ: ArduinoHttpClient, ArduinoJson, ArduinoGraphics
// 使い方: wifi_check と同じ arduino_secrets.h をこのフォルダに置く
#include <WiFiS3.h>
#include <ArduinoHttpClient.h>
#include <ArduinoJson.h>
#include "ArduinoGraphics.h"
#include "Arduino_LED_Matrix.h"
#include "arduino_secrets.h"

WiFiClient wifi;
WebSocketClient ws(wifi, SERVER_HOST, SERVER_PORT);
ArduinoLEDMatrix matrix;

unsigned long connectedAt = 0;   // 今の接続が始まった時刻
unsigned long lastRx = 0;        // 最後に何か届いた時刻
unsigned long lastPing = 0;
unsigned long lastReport = 0;
unsigned long rxCount = 0;       // 受け取ったメッセージの数
int reconnects = -1;             // つなぎ直した回数（最初の接続は数えない）
bool wsUp = false;

// LED マトリクスに短い文字を止めて表示する（流さないので通信を止めない）
void showText(const String& text) {
  matrix.beginDraw();
  matrix.clear();
  matrix.stroke(0xFFFFFFFF);
  matrix.textFont(Font_4x6);
  matrix.beginText(0, 1, 0xFFFFFF);
  matrix.print(text);
  matrix.endText();
  matrix.endDraw();
}

void sendText(const String& text) {
  ws.beginMessage(TYPE_TEXT);
  ws.print(text);
  ws.endMessage();
  Serial.print("→ ");
  Serial.println(text);
}

bool connectWiFi() {
  if (WiFi.status() == WL_CONNECTED && WiFi.localIP() != IPAddress(0, 0, 0, 0)) return true;
  Serial.print("Wi-Fi に接続中: ");
  Serial.println(SECRET_SSID);
  showText("W..");
  unsigned long start = millis();
  while (WiFi.begin(SECRET_SSID, SECRET_PASS) != WL_CONNECTED) {
    if (millis() - start > 30000) return false;
    delay(3000);
  }
  start = millis();
  while (WiFi.localIP() == IPAddress(0, 0, 0, 0) && millis() - start < 15000) delay(500);
  Serial.print("OK: IPv4 アドレス ");
  Serial.print(WiFi.localIP());
  Serial.print("  電波の強さ ");
  Serial.print(WiFi.RSSI());
  Serial.println("dBm");
  return true;
}

bool connectWS() {
  Serial.print("サーバに WebSocket で接続中: ws://");
  Serial.print(SERVER_HOST);
  Serial.print(":");
  Serial.print(SERVER_PORT);
  Serial.println("/ws");
  showText("S..");
  ws.stop();
  if (ws.begin("/ws") != 0) {
    Serial.println("NG: 接続できませんでした（Mac で npm start しているか、SERVER_HOST が合っているか）");
    return false;
  }
  Serial.println("OK: WebSocket でつながりました");
  connectedAt = lastRx = lastPing = millis();
  reconnects++;
  sendText("{\"type\":\"hello\",\"role\":\"bomb\"}");
  sendText("{\"type\":\"wires\",\"pulled\":[]}"); // まだ配線がないので、全部刺さっていることにする
  showText("OK");
  return true;
}

void handleMessage(const String& text) {
  JsonDocument doc;
  if (deserializeJson(doc, text)) {
    Serial.print("? 読めないメッセージ: ");
    Serial.println(text);
    return;
  }
  const char* type = doc["type"] | "";
  if (strcmp(type, "timer") == 0) {
    int r = doc["remaining"];
    showText(String(r));
    if (r % 10 == 0) { Serial.print("← timer 残り "); Serial.println(r); } // 毎秒出すと多いので10秒ごと
    return;
  }
  Serial.print("← ");
  Serial.println(text);
  if (strcmp(type, "state") == 0) {
    const char* phase = doc["phase"] | "";
    if (strcmp(phase, "playing") != 0) showText(strcmp(phase, "cleared") == 0 ? "CLR" : strcmp(phase, "exploded") == 0 ? "BOM" : "OK");
  }
}

void report() {
  Serial.print("[状態] 接続 ");
  Serial.print(wsUp ? (millis() - connectedAt) / 1000 : 0);
  Serial.print("秒  受信 ");
  Serial.print(rxCount);
  Serial.print("件  つなぎ直し ");
  Serial.print(reconnects < 0 ? 0 : reconnects);
  Serial.print("回  電波 ");
  Serial.print(WiFi.RSSI());
  Serial.print("dBm  起動から ");
  Serial.print(millis() / 1000);
  Serial.println("秒");
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {}
  delay(2000);
  Serial.println("===== WebSocket 接続の確認スタート =====");
  matrix.begin();
}

void loop() {
  // つながっていなければ、Wi-Fi → WebSocket の順につなぎ直す
  if (!wsUp) {
    if (!connectWiFi()) { Serial.println("NG: Wi-Fi につながりません。5秒後にもう一度"); showText("WNG"); delay(5000); return; }
    wsUp = connectWS();
    if (!wsUp) { showText("SNG"); delay(3000); return; }
  }

  // 届いたメッセージを読む。ping の返事（pong）はライブラリが中で読み捨てて 0 を返すので、
  // 「何か届いていたか」は parseMessage() の前に確かめ、pong も「生きている」印として数える
  bool arrived = wifi.available() >= 2;
  int size = ws.parseMessage();
  if (arrived) lastRx = millis();
  if (size > 0 && ws.messageType() == TYPE_TEXT) {
    rxCount++;
    handleMessage(ws.readString());
  }

  unsigned long now = millis();
  if (now - lastPing > 15000) {
    ws.beginMessage(TYPE_PING);
    ws.print("k"); // 中身のある ping を送ると、サーバが同じ中身の pong を返す
    ws.endMessage();
    lastPing = now;
  }
  if (!ws.connected() || now - lastRx > 45000) {
    Serial.println(ws.connected() ? "!! 45秒返事がないので切れたとみなします" : "!! 接続が切れました");
    ws.stop();
    wsUp = false;
    showText("...");
    return;
  }
  if (now - lastReport > 10000) { report(); lastReport = now; }
}
