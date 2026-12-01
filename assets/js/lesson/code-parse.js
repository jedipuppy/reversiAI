// 生徒のコードから、評価盤（eval_board）と係数（Factor_...）を読み取る。
//   読み取れないとき・同じ名前が何度も出てくるとき（授業で教える if 文で表を切り替える書き方など）は、
//   { ok: false, reason } を返す。呼び出し側は、その場合コードを書き換えず、読み取り専用にする。
//   書き換えるときは、数字の部分だけを置き換える（コメント・空白・並び方はそのまま）。

const FULLWIDTH = /[０-９－，．＋；（）［］｛｝＝]/;
const NUM = /-?\d+(?:\.\d+)?/y;

export function lineOf(code, index) {
  let n = 1;
  for (let i = 0; i < index && i < code.length; i++) if (code[i] === "\n") n++;
  return n;
}

// 全角の数字や記号が入っていたら、最初の位置を返す（コメントや文字列の中は見ない）
export function findFullWidth(code) {
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === "/" && code[i + 1] === "/") {
      while (i < code.length && code[i] !== "\n") i++;
    } else if (c === "/" && code[i + 1] === "*") {
      const e = code.indexOf("*/", i + 2);
      i = e < 0 ? code.length : e + 2;
    } else if (c === '"' || c === "'" || c === "`") {
      i++;
      while (i < code.length && code[i] !== c && code[i] !== "\n") i += code[i] === "\\" ? 2 : 1;
      i++;
    } else if (FULLWIDTH.test(c)) {
      return { index: i, char: c, line: lineOf(code, i) };
    } else i++;
  }
  return null;
}

// "eval_board = [ ... ]" の6×6の表を読む。成功: { ok: true, matrix, cells: [{ from, to, value }] }（cells は行ごとに36個）
export function findEvalBoard(code, size = 6) {
  const re = /\beval_board\s*=\s*\[/g;
  const opens = [];
  let m;
  while ((m = re.exec(code))) opens.push(m.index + m[0].length - 1);
  if (opens.length === 0) return { ok: false, reason: "none" };
  if (opens.length > 1) return { ok: false, reason: "multiple", count: opens.length };

  const rows = [];
  let row = null;
  let depth = 0;
  let i = opens[0];
  while (i < code.length) {
    const c = code[i];
    if (c === "\n" || c === " " || c === "\t" || c === "\r" || c === "\u3000" || c === ",") {
      i++;
    } else if (c === "/" && code[i + 1] === "/") {
      while (i < code.length && code[i] !== "\n") i++;
    } else if (c === "/" && code[i + 1] === "*") {
      const e = code.indexOf("*/", i + 2);
      if (e < 0) return { ok: false, reason: "unterminated" };
      i = e + 2;
    } else if (c === "[") {
      depth++;
      if (depth === 2) row = [];
      else if (depth > 2) return { ok: false, reason: "shape" };
      i++;
    } else if (c === "]") {
      if (depth === 2) {
        rows.push(row);
        row = null;
      }
      depth--;
      i++;
      if (depth === 0) break;
    } else {
      NUM.lastIndex = i;
      const nm = NUM.exec(code);
      if (nm && depth === 2) {
        row.push({ from: i, to: i + nm[0].length, value: Number(nm[0]) });
        i += nm[0].length;
      } else {
        const fw = FULLWIDTH.test(c);
        return { ok: false, reason: fw ? "fullwidth" : "unexpected", index: i, char: c, line: lineOf(code, i) };
      }
    }
  }
  if (depth !== 0) return { ok: false, reason: "unterminated" };
  if (rows.length !== size || rows.some((r) => r.length !== size)) {
    return { ok: false, reason: "shape", rows: rows.length, cols: rows.map((r) => r.length) };
  }
  const cells = rows.flat();
  return { ok: true, matrix: rows.map((r) => r.map((c) => c.value)), cells, from: opens[0], to: i };
}

// "let Factor_NumOfDiscs = 1;" のような、数字ひとつの変数を探す。同じ名前への代入が複数あるときは multiple。
export function findNumberVar(code, name) {
  const all = new RegExp(String.raw`\b${name}\s*=(?!=)`, "g");
  const count = (code.match(all) || []).length;
  if (count === 0) return { ok: false, reason: "none" };
  if (count > 1) return { ok: false, reason: "multiple", count };
  const re = new RegExp(String.raw`\b${name}\s*=\s*(-?\d+(?:\.\d+)?)(?![\w.])`);
  const m = re.exec(code);
  if (!m) return { ok: false, reason: "unexpected" };
  const from = m.index + m[0].length - m[1].length;
  return { ok: true, value: Number(m[1]), from, to: from + m[1].length };
}

// 数字の欄に入力された文字を、数にする。全角の数字・マイナス・小数点も受け付ける。読めなければ NaN。
export function parseNumberInput(text) {
  const s = String(text)
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[－−ー‐―]/g, "-")
    .replace(/[．。]/g, ".")
    .replace(/[\s\u3000]+/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

export function formatNumber(v) {
  return String(Math.round(v * 100) / 100);
}

// 数字の置き換えを、後ろから順に適用する。changes = [{ from, to, value }]
export function applyChanges(code, changes) {
  const sorted = [...changes].sort((a, b) => b.from - a.from);
  let out = code;
  for (const c of sorted) out = out.slice(0, c.from) + formatNumber(c.value) + out.slice(c.to);
  return out;
}
