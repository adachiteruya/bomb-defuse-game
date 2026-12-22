// 配線の確認スケッチ（Issue #3・#4）
// 部品を1つずつつなぎながら、シリアルモニタ（115200）で動きを確かめる。Wi-Fi は使わない。
// - 0.3秒ごとに、ボタン・ワイヤー・ダイヤルの状態を1行で出す
// - ボタンを押すと、その色の LED と音で反応する（左=赤、右=青、確定=緑+黄）
// - ワイヤーを抜くと、その本数を7セグに出す。ダイヤルの値（0〜1023）も7セグに出す
// - 起動時に LED 4つ・7セグ・スピーカー・マトリクスを順に点ける（つながっていれば光る・鳴る）
// ピンは spec.md 5.1 のとおり。D9 は使わない。
#include "ArduinoGraphics.h"
#include "Arduino_LED_Matrix.h"

const int LED_PINS[4] = {2, 3, 4, 5};          // 赤 青 緑 黄
const char* LED_NAMES[4] = {"赤", "青", "緑", "黄"};
const int BTN_OK = 6, BTN_R = 7, BTN_L = 8;  // 確定 D6、右 D7、左 D8
const int BUZZER = 10;
const int DIAL = A0;
const int WIRE_PINS[4] = {A2, A3, A4, A5};     // 赤 青 緑 黄（LED と同じ並び）
const char* WIRE_NAMES[4] = {"赤", "青", "緑", "黄"};
const int SEG_CLK = 11, SEG_DIO = 12;

ArduinoLEDMatrix matrix;

// ---------- 7セグ（TM1637）をライブラリなしで動かす ----------
const uint8_t DIGITS[10] = {0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f};
void segDelay() { delayMicroseconds(5); }
void segStart() { pinMode(SEG_DIO, OUTPUT); digitalWrite(SEG_DIO, LOW); segDelay(); }
void segStop() {
  pinMode(SEG_DIO, OUTPUT); digitalWrite(SEG_DIO, LOW); segDelay();
  pinMode(SEG_CLK, INPUT); segDelay();   // INPUT にすると、モジュールの抵抗で HIGH になる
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
  pinMode(SEG_CLK, INPUT); segDelay();   // ACK を読み飛ばす
  pinMode(SEG_CLK, OUTPUT); digitalWrite(SEG_CLK, LOW); segDelay();
}
// 4桁を表示する（segs は各桁の点灯パターン）。colon=true で真ん中の「:」を点ける
void segShow(const uint8_t segs[4], bool colon) {
  segStart(); segWrite(0x40); segStop();               // 自動でアドレスを進める
  segStart(); segWrite(0xc0);
  for (int i = 0; i < 4; i++) segWrite(segs[i] | (i == 1 && colon ? 0x80 : 0));
  segStop();
  segStart(); segWrite(0x88 | 4); segStop();           // 表示オン、明るさ 4（0〜7）
}
void segNumber(int n) {
  uint8_t s[4];
  for (int i = 3; i >= 0; i--) { s[i] = DIGITS[n % 10]; n /= 10; }
  segShow(s, false);
}

// ---------- 入力 ----------
bool lastBtn[3] = {false, false, false};
const int BTN_PINS[3] = {BTN_L, BTN_R, BTN_OK};
const char* BTN_NAMES[3] = {"左", "右", "確定"};

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {}
  delay(1500);
  Serial.println("===== 配線の確認スタート =====");
  for (int i = 0; i < 4; i++) pinMode(LED_PINS[i], OUTPUT);
  for (int i = 0; i < 3; i++) pinMode(BTN_PINS[i], INPUT_PULLUP);
  for (int i = 0; i < 4; i++) pinMode(WIRE_PINS[i], INPUT_PULLUP);
  pinMode(SEG_CLK, INPUT); pinMode(SEG_DIO, INPUT);
  matrix.begin();

  // 出力の確認：LED を1つずつ → 7セグ 8888 → 音 → マトリクス
  for (int i = 0; i < 4; i++) {
    Serial.print("LED "); Serial.print(LED_NAMES[i]); Serial.println(" を点けます");
    digitalWrite(LED_PINS[i], HIGH); delay(400); digitalWrite(LED_PINS[i], LOW);
  }
  Serial.println("7セグに 88:88 を出します");
  uint8_t all[4] = {0x7f, 0x7f, 0x7f, 0x7f};
  segShow(all, true);
  Serial.println("スピーカーを鳴らします");
  tone(BUZZER, 880, 200); delay(250); tone(BUZZER, 1320, 200); delay(300);
  Serial.println("マトリクスに OK を出します");
  matrix.beginDraw(); matrix.stroke(0xFFFFFFFF); matrix.textFont(Font_4x6);
  matrix.beginText(0, 1, 0xFFFFFF); matrix.print("OK"); matrix.endText(); matrix.endDraw();
  Serial.println("ここからは入力の確認です（ボタンを押す・ワイヤーを抜く・ダイヤルを回す）");
}

unsigned long lastPrint = 0;
void loop() {
  // ボタン：押した瞬間に知らせる（ここではチャタリング対策は簡易的に 20ms 待つだけ）
  for (int i = 0; i < 3; i++) {
    bool pressed = digitalRead(BTN_PINS[i]) == LOW;
    if (pressed && !lastBtn[i]) {
      Serial.print(">> "); Serial.print(BTN_NAMES[i]); Serial.println("ボタンが押されました");
      tone(BUZZER, 660 + i * 220, 80);
      delay(20);
    }
    lastBtn[i] = pressed;
  }
  digitalWrite(LED_PINS[0], lastBtn[0]);
  digitalWrite(LED_PINS[1], lastBtn[1]);
  digitalWrite(LED_PINS[2], lastBtn[2]);
  digitalWrite(LED_PINS[3], lastBtn[2]);

  if (millis() - lastPrint > 300) {
    lastPrint = millis();
    int dial = analogRead(DIAL);
    int pulled = 0;
    Serial.print("ダイヤル "); Serial.print(dial);
    Serial.print("  ワイヤー ");
    for (int i = 0; i < 4; i++) {
      bool out = digitalRead(WIRE_PINS[i]) == HIGH;   // 抜けていると HIGH
      if (out) pulled++;
      Serial.print(WIRE_NAMES[i]); Serial.print(out ? ":抜 " : ":刺 ");
    }
    Serial.print(" ボタン ");
    for (int i = 0; i < 3; i++) { Serial.print(BTN_NAMES[i]); Serial.print(lastBtn[i] ? ":押 " : ":- "); }
    Serial.println();
    segNumber(dial);   // 7セグにダイヤルの値を出す
  }
}
