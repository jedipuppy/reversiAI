// 生徒のコードから、評価盤（boardScore）と係数（Factor）を読み取る。
//   読み取れないとき・同じ名前が何度も出てくるとき（授業で教える if 文で表を切り替える書き方など）は、
//   { ok: false, reason } を返す。呼び出し側は、その場合コードを書き換えず、読み取り専用にする。
//   書き換えるときは、数字の部分だけを置き換える（コメント・空白・並び方はそのまま）。
//   「何回書かれているか」を数えるときは、コメントと文字列の中は数えない。

import { t } from "../i18n.js";
const FULLWIDTH = /[０-９－，．＋；（）［］｛｝＝]/;
const NUM = /-?\d+(?:\.\d+)?/y;

export function lineOf(code, index) {
  let n = 1;
  for (let i = 0; i < index && i < code.length; i++) if (code[i] === "\n") n++;
  return n;
}

// コメントと文字列の中身を、空白に置き換える（文字数と改行は、そのまま）。
// 位置（添字）が元のコードと同じなので、数えたあとで、元のコードの位置として使える。
export function maskCode(code) {
  const out = code.split("");
  const blank = (from, to) => {
    for (let k = from; k < to && k < out.length; k++) if (out[k] !== "\n" && out[k] !== "\r") out[k] = " ";
  };
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === "/" && code[i + 1] === "/") {
      let j = i;
      while (j < code.length && code[j] !== "\n") j++;
      blank(i, j);
      i = j;
    } else if (c === "/" && code[i + 1] === "*") {
      const e = code.indexOf("*/", i + 2);
      const j = e < 0 ? code.length : e + 2;
      blank(i, j);
      i = j;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < code.length && code[j] !== c && (code[j] !== "\n" || c === "`")) j += code[j] === "\\" ? 2 : 1;
      blank(i + 1, j);
      i = j + 1;
    } else i++;
  }
  return out.join("");
}

// 全角の数字や記号が入っていたら、最初の位置を返す（コメントや文字列の中は見ない）
export function findFullWidth(code) {
  const masked = maskCode(code);
  for (let i = 0; i < masked.length; i++) {
    if (FULLWIDTH.test(masked[i])) return { index: i, char: masked[i], line: lineOf(code, i) };
  }
  return null;
}

// open（"[" の位置）から始まる 6×6 の表を読む。成功: { ok: true, matrix, cells, from, to }
function parseTableAt(code, open, size) {
  const rows = [];
  let row = null;
  let depth = 0;
  let i = open;
  while (i < code.length) {
    const c = code[i];
    if (c === "\n" || c === " " || c === "\t" || c === "\r" || c === "　" || c === ",") {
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
  return { ok: true, matrix: rows.map((r) => r.map((c) => c.value)), cells, from: open, to: i };
}

function evalBoardOpens(code) {
  const masked = maskCode(code);
  const re = /\bboardScore\s*=\s*\[/g;
  const opens = [];
  let m;
  while ((m = re.exec(masked))) opens.push(m.index + m[0].length - 1);
  return opens;
}

// "boardScore = [ ... ]" の size×size（6×6 か 8×8）の表を読む（コメントの中は数えない）。
// 成功: { ok: true, matrix, cells: [{ from, to, value }]（size×size 個） }。表が複数あるときは { ok: false, reason: "multiple" }。
export function findEvalBoard(code, size = 6) {
  const opens = evalBoardOpens(code);
  if (opens.length === 0) return { ok: false, reason: "none" };
  if (opens.length > 1) return { ok: false, reason: "multiple", count: opens.length };
  return parseTableAt(code, opens[0], size);
}

// 表が複数あるとき用：書かれているすべての表（読めたもの）。読めない表が1つでもあれば { ok: false }。
export function findAllEvalBoards(code, size = 6) {
  const opens = evalBoardOpens(code);
  if (opens.length === 0) return { ok: false, reason: "none" };
  const tables = [];
  for (const o of opens) {
    const t = parseTableAt(code, o, size);
    if (!t.ok) return t;
    tables.push(t.matrix);
  }
  return { ok: true, tables };
}

// "let flipFactor = 1;" のような、数字ひとつの変数を探す。
// 同じ名前への代入が複数あるときは multiple（コメントの中の代入は数えない）。
export function findNumberVar(code, name) {
  const masked = maskCode(code);
  const all = new RegExp(String.raw`\b${name}\s*=(?!=)`, "g");
  const count = (masked.match(all) || []).length;
  if (count === 0) return { ok: false, reason: "none" };
  if (count > 1) return { ok: false, reason: "multiple", count };
  const re = new RegExp(String.raw`\b${name}\s*=\s*(-?\d+(?:\.\d+)?)(?![\w.])`);
  const m = re.exec(masked);
  if (!m) return { ok: false, reason: "unexpected" };
  const from = m.index + m[0].length - m[1].length;
  return { ok: true, value: Number(m[1]), from, to: from + m[1].length };
}

// 複数回代入されている変数用：書かれているすべての数字。数字ひとつでない代入（式など）があれば { ok: false }。
export function findAllNumberVars(code, name) {
  const masked = maskCode(code);
  const all = new RegExp(String.raw`\b${name}\s*=(?!=)`, "g");
  const count = (masked.match(all) || []).length;
  if (count === 0) return { ok: false, reason: "none" };
  const lit = new RegExp(String.raw`\b${name}\s*=\s*(-?\d+(?:\.\d+)?)(?![\w.])`, "g");
  const values = [];
  let m;
  while ((m = lit.exec(masked))) values.push(Number(m[1]));
  if (values.length !== count) return { ok: false, reason: "unexpected" };
  return { ok: true, values };
}

// 数字の欄に入力された文字を、数にする。全角の数字・マイナス・小数点も受け付ける。読めなければ NaN。
export function parseNumberInput(text) {
  const s = String(text)
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[－−ー‐―]/g, "-")
    .replace(/[．。]/g, ".")
    .replace(/[\s　]+/g, "");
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

// 古い書き方（return_arr、MovelistFunc など）のコードか。新しい書き方（function chooseMove がある）なら、false
const OLD_STYLE = /\breturn_arr\b|\bMovelistFunc\b|\bputStone\b|\bCountStone(All)?\b|\bEvalBoard\b|\bMinMax\b|\bAlphaBeta\b/;
export function isOldStyle(code) {
  return OLD_STYLE.test(maskCode(code)) && !/function\s+chooseMove\b/.test(code);
}
export const OLD_STYLE_MESSAGE = t("古い書き方のコードです（return_arr や MovelistFunc などを使っています）。新しい書き方に変わりました。「ひな形に戻す」を押して、新しいひな形から、書き直してください。");
