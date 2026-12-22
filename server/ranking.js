// ランキングの保存（Mac の data/ranking.json に残す）
// - 参加者の名前が入るので、data/ は .gitignore で公開しない
// - 記録は全部残し、送るときに上位だけを切り出す
import fs from 'node:fs';
import path from 'node:path';
import { sortRanking } from '../shared/protocol.js';

export class Ranking {
  constructor(file) {
    this.file = file;
    this.list = [];
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(data)) this.list = sortRanking(data);
    } catch {
      // まだファイルがない（最初の起動）か、読めないときは空から始める
    }
  }

  // 記録を足して、その記録の順位（1始まり）を返す
  add(record) {
    const entry = { ...record, at: Date.now() };
    this.list = sortRanking([...this.list, entry]);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.list, null, 2));
    return this.list.indexOf(entry) + 1;
  }

  // ランキングを空にする。念のため、消す前の記録を data/ranking-backup-日時.json に残す
  clear() {
    if (this.list.length) {
      const d = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`; // Mac の時刻で
      const backup = path.join(path.dirname(this.file), `ranking-backup-${stamp}.json`);
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(backup, JSON.stringify(this.list, null, 2));
      this.backup = backup;
    }
    this.list = [];
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, '[]');
  }
}
