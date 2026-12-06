// 大会の参加者の取り込み（画面に依存しない部分）：貼り付けた「名前＋共有リンク」の行、.js ファイル、名前の整え方。
// リンクやファイルから来る名前・コードは、信用しない（長さを制限し、画面には textContent だけで出す）。
import { MAX_CODE_CHARS, normalizeNewlines, decodeShare } from "../lesson/share.js";
import { isOldStyle, OLD_STYLE_MESSAGE } from "../lesson/code-parse.js";
import { t } from "../i18n.js";

export const MAX_ENTRIES = 40;
export const MAX_NAME_CHARS = 24;
const PAYLOAD_RE = /(?:#ai=)?(1[zp]\.[A-Za-z0-9_-]+)/;

// 名前を整える：制御文字を除き、空白をつめて、長さを制限する
export function sanitizeName(name, fallback = t("参加者")) {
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
        problems.push({ line: i + 1, text: line.slice(0, 40), reason: t("共有リンク（#ai=…）が見つかりません") });
        return;
      }
      if (entries.length >= maxEntries) {
        problems.push({ line: i + 1, text: line.slice(0, 40), reason: t("参加者は、最大{max}人までです", { max: maxEntries }) });
        return;
      }
      // リンクより前の部分が、名前。URL の部分（http…）は、名前に入れない。
      let before = line.slice(0, m.index).replace(/https?:\/\/\S*$/i, "");
      before = before.replace(/[\s,，:：;；\t　]+$/g, "");
      entries.push({ name: sanitizeName(before, t("参加者{n}", { n: entries.length + 1 })), payload: m[1] });
    });
  return { entries, problems };
}

// .js ファイルの中身から、AIのコードを作る。{ ok: true, code } か { ok: false, reason }
export function codeFromFile(text) {
  const src = normalizeNewlines(text);
  if (src.length > MAX_CODE_CHARS) return { ok: false, reason: t("ファイルが大きすぎます（{max}文字まで）", { max: MAX_CODE_CHARS }) };
  if (src.trim() === "") return { ok: false, reason: t("ファイルが空です") };
  if (isOldStyle(src)) return { ok: false, reason: OLD_STYLE_MESSAGE };
  return { ok: true, code: src };
}

// リンクの符号を、参加者に変える。{ ok: true, code } か { ok: false, reason }
export async function codeFromPayload(payload) {
  const d = await decodeShare(payload);
  if (!d.ok) return { ok: false, reason: d.message };
  if (d.code.trim() === "") return { ok: false, reason: t("コードが空です") };
  const code = normalizeNewlines(d.code);
  if (isOldStyle(code)) return { ok: false, reason: OLD_STYLE_MESSAGE };
  return { ok: true, code };
}
