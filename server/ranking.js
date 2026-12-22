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
}
