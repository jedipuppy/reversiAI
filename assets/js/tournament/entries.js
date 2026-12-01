// 大会の参加者の取り込み（画面に依存しない部分）：貼り付けた「名前＋共有リンク」の行、.js ファイル、名前の整え方。
// リンクやファイルから来る名前・コードは、信用しない（長さを制限し、画面には textContent だけで出す）。
import { MAX_CODE_CHARS, normalizeNewlines, decodeShare } from "../lesson/share.js";

export const MAX_ENTRIES = 40;
export const MAX_NAME_CHARS = 24;
const PAYLOAD_RE = /(?:#ai=)?(1[zp]\.[A-Za-z0-9_-]+)/;

// 名前を整える：制御文字を除き、空白をつめて、長さを制限する
export function sanitizeName(name, fallback = "参加者") {
  const s = String(name ?? "")
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "")
    .replace(/[\s　]+/g, " ")
    .trim();
  const cut = Array.from(s).slice(0, MAX_NAME_CHARS).join("");
  return cut || fallback;
}

// 同じ名前が重なったら、(2)、(3) を付ける
export function uniqueNames(names) {
  const seen = new Map();
  return names.map((n) => {
    const k = seen.get(n) || 0;
    seen.set(n, k + 1);
    return k === 0 ? n : `${n}(${k + 1})`;
  });
}

// 貼り付けた文章を、行ごとに読む。「名前 リンク」「名前,リンク」「名前<タブ>リンク」「リンクだけ」のどれでもよい。
// 戻り値: { entries: [{ name, payload }], problems: [{ line, text, reason }] }
export function parseEntryLines(text, { maxEntries = MAX_ENTRIES } = {}) {
  const entries = [];
  const problems = [];
  String(text ?? "")
    .split(/\r\n|\r|\n/)
    .forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      const m = PAYLOAD_RE.exec(line);
      if (!m) {
        problems.push({ line: i + 1, text: line.slice(0, 40), reason: "共有リンク（#ai=…）が見つかりません" });
        return;
      }
      if (entries.length >= maxEntries) {
        problems.push({ line: i + 1, text: line.slice(0, 40), reason: `参加者は、最大${maxEntries}人までです` });
        return;
      }
      // リンクより前の部分が、名前。URL の部分（http…）は、名前に入れない。
      let before = line.slice(0, m.index).replace(/https?:\/\/\S*$/i, "");
      before = before.replace(/[\s,，:：;；\t　]+$/g, "");
      entries.push({ name: sanitizeName(before, `参加者${entries.length + 1}`), payload: m[1] });
    });
  return { entries, problems };
}

// 昔の登録の形（AI/*.js：othello_AI.名前 = function(board, turn) { … }）なら、中身だけを取り出す。そうでなければ、そのまま。
export function unwrapLegacy(code) {
  const m = /^\s*othello_AI\.[A-Za-z0-9_]+\s*=\s*function\s*\(\s*board\s*,\s*turn\s*\)\s*\{([\s\S]*)\}\s*$/.exec(code);
  return m ? m[1] : code;
}

// .js ファイルの中身から、AIのコードを作る。{ ok: true, code } か { ok: false, reason }
export function codeFromFile(text) {
  const t = normalizeNewlines(text);
  if (t.length > MAX_CODE_CHARS) return { ok: false, reason: `ファイルが大きすぎます（${MAX_CODE_CHARS}文字まで）` };
  if (t.trim() === "") return { ok: false, reason: "ファイルが空です" };
  return { ok: true, code: unwrapLegacy(t) };
}

// リンクの符号を、参加者に変える。{ ok: true, code } か { ok: false, reason }
export async function codeFromPayload(payload) {
  const d = await decodeShare(payload);
  if (!d.ok) return { ok: false, reason: d.message };
  if (d.code.trim() === "") return { ok: false, reason: "コードが空です" };
  return { ok: true, code: normalizeNewlines(d.code) };
}
