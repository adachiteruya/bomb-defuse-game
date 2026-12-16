// 記号モジュールで使うオリジナルの記号（12個）
// - 解除マニュアルと、Mac の記号画面の両方がこのファイルの絵を使う
// - 絵は viewBox="0 0 40 40" の SVG の中身。線の色は currentColor（表示する側で色を決める）
// - 並び順がそのまま「記号表の番号」（1〜12）、3つずつが同じ「段」（仲間）になる

export const SYMBOLS = [
  // 1段目
  { id: 's1', svg: '<circle cx="20" cy="25" r="10"/><path d="M20 4v21"/>' },
  { id: 's2', svg: '<path d="M20 6 35 33H5z"/><circle cx="20" cy="24" r="2.5" fill="currentColor"/>' },
  { id: 's3', svg: '<path d="M6 26a8 8 0 0 1 14-8 8 8 0 0 0 14-8"/><path d="M6 32h28"/>' },
  // 2段目
  { id: 's4', svg: '<path d="M20 5 32 17 20 29 8 17z"/><path d="M20 29v7h8"/>' },
  { id: 's5', svg: '<path d="M5 24 12 12l8 12 8-12 7 12"/><path d="M8 32h24"/>' },
  { id: 's6', svg: '<path d="M26 5v19a8 8 0 0 1-16 0v-3"/><path d="M10 21l-4 4"/>' },
  // 3段目
  { id: 's7', svg: '<path d="M26 7a13 13 0 1 0 0 26 10 10 0 1 1 0-26z"/><circle cx="29" cy="20" r="2.5" fill="currentColor"/>' },
  { id: 's8', svg: '<path d="M8 30a12 12 0 0 0 24 0"/><path d="M20 6v28M10 12v14M30 12v14"/>' },
  { id: 's9', svg: '<path d="M20 20a3 3 0 1 1 3 3 7 7 0 1 1-8-8 11 11 0 1 1-9 13"/>' },
  // 4段目
  { id: 's10', svg: '<path d="M9 5h22L9 35h22z"/><path d="M13 20h14"/>' },
  { id: 's11', svg: '<path d="M4 20Q20 4 36 20 20 36 4 20z"/><path d="M20 8v24"/>' },
  { id: 's12', svg: '<path d="M8 8l12 8 12-8M8 18l12 8 12-8"/><path d="M20 30v6"/>' },
];

export const SYMBOL_IDS = SYMBOLS.map((s) => s.id);

// 記号表の番号（1〜12）と段（1〜4）
export const symbolNo = (id) => SYMBOL_IDS.indexOf(id) + 1;
export const symbolRow = (id) => Math.ceil(symbolNo(id) / 3);

// SVG 要素として返す（size は表示する大きさ px）
export function symbolSvg(id, size = 40) {
  const s = SYMBOLS.find((x) => x.id === id);
  return `<svg class="sym" viewBox="0 0 40 40" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s.svg}</svg>`;
}
