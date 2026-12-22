// 爆弾本体のスケッチ（Issue #9・#5・#13・#4）
// - 研究室の Wi-Fi で Mac のサーバに WebSocket で接続し、bomb としてふるまう
// - 入力：左右ボタンの押した順番、ダイヤル（1〜4）、抜いたワイヤー。確定ボタンで submit を送る
// - 出力：4色LED（消灯・点灯・点滅）、7セグに残り時間、マトリクスに4桁の数字を流す、スピーカーで効果音
// - 正誤の判定と残り時間はサーバが持つ。Arduino は表示と入力の送信だけ
// ピンは spec.md 5.1 のとおり。D9 は使わない。
// 必要なライブラリ: ArduinoHttpClient, ArduinoJson, ArduinoGraphics
// 使い方: arduino_secrets.h.example をコピーして arduino_secrets.h を作る（公開しない）
#include <WiFiS3.h>
#include <ArduinoHttpClient.h>
#include <ArduinoJson.h>
#include "ArduinoGraphics.h"
#include "Arduino_LED_Matrix.h"
#include "arduino_secrets.h"

// ---------- ピン ----------
const int LED_PINS[4] = {2, 3, 4, 5};               // 赤 青 緑 黄
const char* LED_KEYS[4] = {"red", "blue", "green", "yellow"};
const int BTN_OK = 6, BTN_R = 7, BTN_L = 8;           // 確定 D6、右 D7、左 D8
const int BUZZER = 10;
const int DIAL = A0;
const int WIRE_PINS[4] = {A2, A3, A4, A5};          // 赤 青 緑 黄（LED と同じ並び）
const char* WIRE_KEYS[4] = {"red", "blue", "green", "yellow"};
const int SEG_CLK = 11, SEG_DIO = 12;

// ---------- ダイヤルの区間（Issue #4 で実測して決める） ----------
// 値が DIAL_EDGES[i] を超えたら次の目盛り。境目の前後 DIAL_HYST は前の目盛りのままにする（ふらつき防止）
int DIAL_EDGES[3] = {256, 512, 768};
const int DIAL_HYST = 20;
const bool DIAL_REVERSED = false;  // 右に回すと値が小さくなる配線なら true

// ---------- 状態 ----------
WiFiClient wifi;
WebSocketClient ws(wifi, SERVER_HOST, SERVER_PORT);
ArduinoLEDMatrix matrix;

String phase = "idle";
String serial4 = "";                  // 4桁の数字
char ledMode[4] = {'o', 'o', 'o', 'o'}; // o=消灯 n=点灯 b=点滅
int remaining = -1;                   // 残り秒数（-1 は不明）
unsigned long remainingAt = 0;        // remaining を受け取った時刻（間を自分で数える）

String presses = "";                  // 押した順番（"LRL" など）
int dialPos = 1;
bool wirePulled[4] = {false, false, false, false};

bool wsUp = false;
int lastBeepSec = -1;                 // 秒読みの音を最後に鳴らした秒
unsigned long lastRx = 0, lastPing = 0;

// ================= 7セグ（TM1637）=================
const uint8_t DIGITS[10] = {0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f};
const uint8_t SEG_DASH = 0x40;
void segDelay() { delayMicroseconds(5); }
void segStart() { pinMode(SEG_DIO, OUTPUT); digitalWrite(SEG_DIO, LOW); segDelay(); }
void segStop() {
  pinMode(SEG_DIO, OUTPUT); digitalWrite(SEG_DIO, LOW); segDelay();
  pinMode(SEG_CLK, INPUT); segDelay();
  pinMode(SEG_DIO, INPUT); segDelay();
}
void segWrite(uint8_t b) {
  for (int i = 0; i < 8; i++) {
    pinMode(SEG_CLK, OUTPUT); digitalWrite(SEG_CLK, LOW); segDelay();
    if (b & 1) pinMode(SEG_DIO, INPUT); else { pinMode(SEG_DIO, OUTPUT); digitalWrite(SEG_DIO, LOW); }
    segDelay();
    pinMode(SEG_CLK, INPUT); segDelay();
    b >>= 1;
  }
  pinMode(SEG_CLK, OUTPUT); digitalWrite(SEG_CLK, LOW); pinMode(SEG_DIO, INPUT); segDelay();
  pinMode(SEG_CLK, INPUT); segDelay();
  pinMode(SEG_CLK, OUTPUT); digitalWrite(SEG_CLK, LOW); segDelay();
}
uint8_t segLast[4] = {0xff, 0xff, 0xff, 0xff};
bool segLastColon = false;
void segShow(const uint8_t s[4], bool colon) {
  if (memcmp(s, segLast, 4) == 0 && colon == segLastColon) return; // 変わったときだけ送る
  memcpy(segLast, s, 4); segLastColon = colon;
  segStart(); segWrite(0x40); segStop();
  segStart(); segWrite(0xc0);
  for (int i = 0; i < 4; i++) segWrite(s[i] | (i == 1 && colon ? 0x80 : 0));
  segStop();
  segStart(); segWrite(0x88 | 4); segStop();
}
void segTime(int sec, bool colon) {
  if (sec < 0) { uint8_t d[4] = {SEG_DASH, SEG_DASH, SEG_DASH, SEG_DASH}; segShow(d, true); return; }
  int m = sec / 60, s = sec % 60;
  uint8_t d[4] = {(uint8_t)(m >= 10 ? DIGITS[m / 10] : 0), DIGITS[m % 10], DIGITS[s / 10], DIGITS[s % 10]};
  segShow(d, colon);
}
void segBlank() { uint8_t d[4] = {0, 0, 0, 0}; segShow(d, false); }

// ================= マトリクス =================
// 流す文字は1文字ずつ x をずらして描く（endText(SCROLL_LEFT) は終わるまで止まるので使わない）
String matText = "";
bool matScroll = false;
int matX = 12;
unsigned long matLast = 0;
const int MAT_STEP_MS = 90;

void matSet(const String& text, bool scroll) {
  if (text == matText && scroll == matScroll) return;
  matText = text; matScroll = scroll; matX = 12; matLast = 0;
  if (!scroll) {
    matrix.beginDraw(); matrix.clear(); matrix.stroke(0xFFFFFFFF); matrix.textFont(Font_4x6);
    matrix.beginText(0, 1, 0xFFFFFF); matrix.print(text); matrix.endText(); matrix.endDraw();
  }
}
void matUpdate() {
  if (!matScroll || millis() - matLast < MAT_STEP_MS) return;
  matLast = millis();
  matrix.beginDraw(); matrix.clear(); matrix.stroke(0xFFFFFFFF); matrix.textFont(Font_5x7);
  matrix.text(matText, matX, 1);
  matrix.endDraw();
  matX--;
  int width = matText.length() * 6;  // Font_5x7 は1文字およそ6ドット
  if (matX < -width) matX = 12;      // 流れきったら右端から繰り返す
}

// ================= 音 =================
void beep(int hz, int ms) { tone(BUZZER, hz, ms); }

// ================= 通信 =================
void sendText(const String& text) {
  if (!wsUp) return;
  ws.beginMessage(TYPE_TEXT); ws.print(text); ws.endMessage();
  Serial.print("→ "); Serial.println(text);
}
String pulledJson() {
  String s = "[";
  bool first = true;
  for (int i = 0; i < 4; i++) if (wirePulled[i]) { if (!first) s += ","; s += "\""; s += WIRE_KEYS[i]; s += "\""; first = false; }
  return s + "]";
}
void sendWires() { sendText("{\"type\":\"wires\",\"pulled\":" + pulledJson() + "}"); }
void sendSubmit() {
  String p = "[";
  for (unsigned i = 0; i < presses.length(); i++) { if (i) p += ","; p += "\""; p += presses[i]; p += "\""; }
  p += "]";
  sendText("{\"type\":\"submit\",\"presses\":" + p + ",\"dial\":" + String(dialPos) + ",\"wires\":" + pulledJson() + "}");
}

bool connectWiFi() {
  if (WiFi.status() == WL_CONNECTED && WiFi.localIP() != IPAddress(0, 0, 0, 0)) return true;
  Serial.print("Wi-Fi に接続中: "); Serial.println(SECRET_SSID);
  matSet("W..", false); segTime(-1, true);
  unsigned long start = millis();
  while (WiFi.begin(SECRET_SSID, SECRET_PASS) != WL_CONNECTED) {
    if (millis() - start > 30000) return false;
    delay(3000);
  }
  start = millis();
  while (WiFi.localIP() == IPAddress(0, 0, 0, 0) && millis() - start < 15000) delay(500);
  Serial.print("OK: "); Serial.print(WiFi.localIP()); Serial.print("  電波 "); Serial.print(WiFi.RSSI()); Serial.println("dBm");
  return true;
}

bool connectWS() {
  Serial.print("サーバに接続中: ws://"); Serial.print(SERVER_HOST); Serial.print(":"); Serial.print(SERVER_PORT); Serial.println("/ws");
  matSet("S..", false);
  ws.stop();
  if (ws.begin("/ws") != 0) { Serial.println("NG: サーバにつながりません"); return false; }
  Serial.println("OK: つながりました");
  wsUp = true;
  lastRx = lastPing = millis();
  sendText("{\"type\":\"hello\",\"role\":\"bomb\"}");
  sendWires();
  return true;
}

void applyState(JsonDocument& doc) {
  String newPhase = doc["phase"] | "idle";
  if (newPhase == "playing" && phase != "playing") { presses = ""; lastBeepSec = -1; }  // 新しいゲーム
  phase = newPhase;
  serial4 = doc["serial"] | "";
  JsonObject leds = doc["leds"];
  for (int i = 0; i < 4; i++) {
    const char* m = leds.isNull() ? "off" : (leds[LED_KEYS[i]] | "off");
    ledMode[i] = strcmp(m, "on") == 0 ? 'n' : strcmp(m, "blink") == 0 ? 'b' : 'o';
  }
  if (!doc["remaining"].isNull()) { remaining = doc["remaining"]; remainingAt = millis(); }
  if (phase == "idle") remaining = -1;
  if (phase == "exploded") beep(110, 1500);
  if (phase == "cleared") { beep(1760, 400); }
}

void handleMessage(const String& text) {
  JsonDocument doc;
  if (deserializeJson(doc, text)) return;
  const char* type = doc["type"] | "";
  if (strcmp(type, "timer") == 0) {
    remaining = doc["remaining"]; remainingAt = millis();
    return;
  }
  Serial.print("← "); Serial.println(text);
  if (strcmp(type, "state") == 0) applyState(doc);
  else if (strcmp(type, "result") == 0) {
    if (doc["ok"]) beep(1320, 200);
    else beep(180, 600);
  } else if (strcmp(type, "error") == 0) {
    beep(300, 100);
  }
}

// ================= 入力 =================
const int BTN_PINS[3] = {BTN_L, BTN_R, BTN_OK};
bool btnStable[3] = {false, false, false};
bool btnRaw[3] = {false, false, false};
unsigned long btnChanged[3] = {0, 0, 0};
const int DEBOUNCE_MS = 30;

// 押した瞬間（チャタリングを除いたあと）に true を返す
bool buttonPressed(int i) {
  bool raw = digitalRead(BTN_PINS[i]) == LOW;
  if (raw != btnRaw[i]) { btnRaw[i] = raw; btnChanged[i] = millis(); }
  if (raw != btnStable[i] && millis() - btnChanged[i] > DEBOUNCE_MS) {
    btnStable[i] = raw;
    return raw;
  }
  return false;
}

bool wireRaw[4];
unsigned long wireChanged[4];
void readWires() {
  bool changed = false;
  for (int i = 0; i < 4; i++) {
    bool out = digitalRead(WIRE_PINS[i]) == HIGH;  // 抜けていると HIGH
    if (out != wireRaw[i]) { wireRaw[i] = out; wireChanged[i] = millis(); }
    if (out != wirePulled[i] && millis() - wireChanged[i] > 80) {
      wirePulled[i] = out;
      changed = true;
      Serial.print("ワイヤー "); Serial.print(WIRE_KEYS[i]); Serial.println(out ? " を抜いた" : " を挿した");
      if (phase == "playing") beep(out ? 900 : 600, 60);
    }
  }
  if (changed) sendWires();
}

void readDial() {
  int v = analogRead(DIAL);
  if (DIAL_REVERSED) v = 1023 - v;
  // 今の目盛りから、遊びを越えたときだけ動かす
  while (dialPos < 4 && v > DIAL_EDGES[dialPos - 1] + DIAL_HYST) dialPos++;
  while (dialPos > 1 && v < DIAL_EDGES[dialPos - 2] - DIAL_HYST) dialPos--;
}

// ================= 表示の更新 =================
void updateOutputs() {
  bool blinkOn = (millis() / 400) % 2 == 0;
  bool playing = phase == "playing";
  for (int i = 0; i < 4; i++) {
    bool on = playing && (ledMode[i] == 'n' || (ledMode[i] == 'b' && blinkOn));
    digitalWrite(LED_PINS[i], on);
  }

  // 残り時間：サーバの timer が来ない間は自分で数える
  int shown = remaining;
  if (playing && remaining >= 0) {
    shown = remaining - (int)((millis() - remainingAt) / 1000);
    if (shown < 0) shown = 0;
    if (shown <= 10 && shown != lastBeepSec && shown > 0) { lastBeepSec = shown; beep(2000, 40); } // 残り10秒の秒読み
  }
  if (phase == "idle") segTime(-1, true);
  else if (phase == "exploded") { if (blinkOn) segTime(0, true); else segBlank(); }
  else segTime(shown, playing ? ((millis() - remainingAt) % 1000 < 500) : true);

  if (playing && serial4.length()) matSet("  " + serial4, true);
  else if (phase == "cleared") matSet("CLR", false);
  else if (phase == "exploded") matSet("BOM", false);
  else matSet("OK", false);
  matUpdate();
}

// ================= setup / loop =================
void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("===== 爆弾 起動 =====");
  for (int i = 0; i < 4; i++) pinMode(LED_PINS[i], OUTPUT);
  for (int i = 0; i < 3; i++) pinMode(BTN_PINS[i], INPUT_PULLUP);
  for (int i = 0; i < 4; i++) {
    pinMode(WIRE_PINS[i], INPUT_PULLUP);
    wirePulled[i] = wireRaw[i] = digitalRead(WIRE_PINS[i]) == HIGH;
    wireChanged[i] = 0;
  }
  pinMode(SEG_CLK, INPUT); pinMode(SEG_DIO, INPUT);
  matrix.begin();
  segTime(-1, true);
  readDial();
}

void loop() {
  if (!wsUp) {
    if (!connectWiFi()) { matSet("WNG", false); delay(3000); return; }
    if (!connectWS()) { matSet("SNG", false); delay(3000); return; }
  }

  // 受信（pong はライブラリが読み捨てて 0 を返すので、届いたかは先に見る）
  bool arrived = wifi.available() >= 2;
  int size = ws.parseMessage();
  if (arrived) lastRx = millis();
  if (size > 0 && ws.messageType() == TYPE_TEXT) handleMessage(ws.readString());

  unsigned long now = millis();
  if (now - lastPing > 15000) {
    ws.beginMessage(TYPE_PING); ws.print("k"); ws.endMessage();
    lastPing = now;
  }
  if (!ws.connected() || now - lastRx > 45000) {
    Serial.println("!! 切れたのでつなぎ直します");
    ws.stop(); wsUp = false;
    return;
  }

  // 入力
  readWires();
  readDial();
  if (buttonPressed(0)) { presses += "L"; beep(1500, 25); }
  if (buttonPressed(1)) { presses += "R"; beep(1500, 25); }
  if (buttonPressed(2)) {
    if (phase == "playing") {
      sendSubmit();
      presses = "";  // 確定したら押した記録を消す
    } else {
      beep(300, 100);
    }
  }
  if (phase != "playing") presses = "";

  updateOutputs();
}
