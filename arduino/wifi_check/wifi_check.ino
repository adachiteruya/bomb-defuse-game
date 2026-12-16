// 本番用ネットワークの確認スケッチ（Issue #6）
// 1. 周りの Wi-Fi を探して一覧を出す（UNO R4 WiFi は 2.4GHz しか見えない）
// 2. arduino_secrets.h の Wi-Fi につなぎ、IPv4 アドレスを取れるか確かめる
// 3. Mac のサーバ（npm start）に TCP でつながるか確かめる（端末どうしで通信できるか）
// 結果はシリアルモニタ（115200bps）と、LEDマトリクスのスクロールで表示する。
//
// 使う前に: arduino_secrets.h.example をコピーして arduino_secrets.h を作り、中身を書き換える。
// 必要なライブラリ: ArduinoGraphics（ライブラリマネージャで入れる）

#include <WiFiS3.h>
#include "ArduinoGraphics.h"
#include "Arduino_LED_Matrix.h"
#include "arduino_secrets.h"

ArduinoLEDMatrix matrix;
String resultText = "...";

// LEDマトリクスに文字を1回流す
void scrollText(const String& text) {
  matrix.beginDraw();
  matrix.stroke(0xFFFFFFFF);
  matrix.textScrollSpeed(60);
  matrix.textFont(Font_5x7);
  matrix.beginText(0, 1, 0xFFFFFF);
  matrix.println(text);
  matrix.endText(SCROLL_LEFT);
  matrix.endDraw();
}

// WiFiS3 の暗号の種類（WiFiTypes.h の並びに合わせる）
const char* encName(int t) {
  switch (t) {
    case ENC_TYPE_WEP:             return "WEP";
    case ENC_TYPE_WPA:             return "WPA";
    case ENC_TYPE_WPA2:            return "WPA2";
    case ENC_TYPE_WPA2_ENTERPRISE: return "WPA2エンタープライズ（ID+パスワード方式。使えない）";
    case ENC_TYPE_WPA3:            return "WPA3";
    case ENC_TYPE_NONE:            return "なし（オープン）";
    case ENC_TYPE_AUTO:            return "自動";
    default:                       return "不明";
  }
}

void scanNetworks() {
  Serial.println("--- 見つかった Wi-Fi（2.4GHz のみ） ---");
  int n = WiFi.scanNetworks();
  if (n <= 0) { Serial.println("見つかりませんでした"); return; }
  for (int i = 0; i < n; i++) {
    Serial.print("  ");
    Serial.print(WiFi.SSID(i));
    Serial.print("  強さ ");
    Serial.print(WiFi.RSSI(i));
    Serial.print("dBm  暗号 ");
    Serial.print(encName(WiFi.encryptionType(i)));
    Serial.print("（");
    Serial.print(WiFi.encryptionType(i));
    Serial.println("）");
  }
}

bool connectWiFi() {
  Serial.print("Wi-Fi に接続中: ");
  Serial.println(SECRET_SSID);
  unsigned long start = millis();
  int status = WL_IDLE_STATUS;
  while (status != WL_CONNECTED && millis() - start < 30000) {
    status = WiFi.begin(SECRET_SSID, SECRET_PASS);
    Serial.print("  試した結果: ");
    Serial.println(status);
    if (status != WL_CONNECTED) delay(3000);
  }
  if (status != WL_CONNECTED) return false;

  // 接続直後は IP アドレスが 0.0.0.0 のことがあるので、少し待つ
  start = millis();
  while (WiFi.localIP() == IPAddress(0, 0, 0, 0) && millis() - start < 15000) delay(500);
  return WiFi.localIP() != IPAddress(0, 0, 0, 0);
}

// Mac のサーバに HTTP でアクセスし、最初の1行（例: HTTP/1.1 200 OK）を返す
String checkServer() {
  WiFiClient client;
  Serial.print("サーバに接続中: ");
  Serial.print(SERVER_HOST);
  Serial.print(":");
  Serial.println(SERVER_PORT);
  if (!client.connect(SERVER_HOST, SERVER_PORT)) return "";
  client.print(String("GET /web/manual/ HTTP/1.1\r\nHost: ") + SERVER_HOST + "\r\nConnection: close\r\n\r\n");
  unsigned long start = millis();
  while (!client.available() && millis() - start < 5000) delay(10);
  String line = client.readStringUntil('\n');
  client.stop();
  line.trim();
  return line;
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {}
  delay(2000); // シリアルモニタを開くのが遅れても最初の行が見えるように待つ
  Serial.println("===== Wi-Fi 確認スタート =====");
  matrix.begin();

  if (WiFi.status() == WL_NO_MODULE) {
    Serial.println("NG: Wi-Fi モジュールが見つかりません");
    resultText = "NO MODULE";
    return;
  }
  Serial.print("Wi-Fi ファームウェア: ");
  Serial.println(WiFi.firmwareVersion());
  // MAC アドレス（機器ごとの番号）。ネットワークに機器の登録が必要なときに使う
  byte mac[6];
  WiFi.macAddress(mac);
  Serial.print("MAC アドレス: ");
  for (int i = 0; i < 6; i++) {
    if (mac[i] < 16) Serial.print("0");
    Serial.print(mac[i], HEX);
    if (i < 5) Serial.print(":");
  }
  Serial.println();

  scanNetworks();

  if (!connectWiFi()) {
    Serial.println("NG: Wi-Fi につながらないか、IPv4 アドレスを取れませんでした");
    Serial.print("   状態コード: ");
    Serial.print(WiFi.status());
    Serial.println("（3=接続済みだがIPなし / 4=接続失敗 / 1=SSIDが見つからない）");
    Serial.print("   探した SSID: [");
    Serial.print(SECRET_SSID);
    Serial.println("]（前後に空白がないか確認）");
    Serial.println("   → SSID・パスワード、2.4GHz があるか、WPA2/WPA3 パーソナルかを確認");
    resultText = "WIFI NG";
    return;
  }
  IPAddress ip = WiFi.localIP();
  Serial.print("OK: IPv4 アドレス ");
  Serial.println(ip);
  Serial.print("    ゲートウェイ ");
  Serial.println(WiFi.gatewayIP());
  Serial.print("    サブネット   ");
  Serial.println(WiFi.subnetMask());
  Serial.print("    電波の強さ   ");
  Serial.print(WiFi.RSSI());
  Serial.println("dBm");

  String line = checkServer();
  if (line.startsWith("HTTP/1.1 200")) {
    Serial.println(String("OK: Mac のサーバにつながりました（") + line + "）");
    Serial.println("    → このネットワークは本番で使えます");
    resultText = ip.toString() + " OK";
  } else {
    if (line.length()) Serial.println(String("NG: 思った返事が来ません（") + line + "）");
    else Serial.println("NG: Mac のサーバにつながりません");
    Serial.println("   → Mac で npm start しているか、SERVER_HOST が Mac の IPv4 アドレスか、");
    Serial.println("     ネットワークが端末どうしの通信をふさいでいないかを確認");
    resultText = ip.toString() + " SRV NG";
  }
}

void loop() {
  scrollText("  " + resultText);
  delay(500);
}
