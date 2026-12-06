// 自分のAIの共有リンクと、ブラウザへの自動保存（画面に依存しない部分）。
//
// 共有リンク：  ...index.html#ai=<符号>   符号 = "1z." + base64url(deflate-raw したUTF-8)  （圧縮できないブラウザでは "1p." + base64url(UTF-8)）
//   - リンクを開いても、自動では実行しない（エディタに読み込むだけ）。
//   - 読み込む大きさに上限がある（コードが長すぎるリンクや、展開すると巨大になるリンクは、読み込まない）。
//
// 自動保存：localStorage に、キーに名前の前置きを付けて保存する（同じサイトの、ほかのページと混ざらないように）。
//   ひな形のままのときは、保存しない（消す）。localStorage が使えなくても、何も起きない。

// 改行コードをそろえる（CRLF・CR → LF）。CodeMirror は LF で返すので、ひな形が CRLF のサーバーでも「ひな形のまま」を見分けられる。
import { t } from "../i18n.js";
export const normalizeNewlines = (s) => String(s).replace(/\r\n?/g, "\n");

export const MAX_CODE_CHARS = 20000;
export const SHARE_PREFIX = "ai=";
export const STORAGE_KEY = "kaduo.reversiAI.v2.code";
// 盤の大きさごとに、別のキーで保存する（6×6 用の評価表を、8×8 で読むと、評価表の行が足りずにエラーになるため）。6×6 は、これまでのキーのまま。
export const storageKeyFor = (size) => (size === 6 ? STORAGE_KEY : `${STORAGE_KEY}.${size}`);

const toBase64Url = (bytes) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (s) => {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b + "=".repeat((4 - (b.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function streamBytes(stream, maxBytes) {
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("too-big");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const canCompress = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

// コードを、リンクに入れる符号にする。compress: false で、圧縮なしにできる（テスト用・古いブラウザ用）。
export async function encodeShare(code, { compress = canCompress() } = {}) {
  const bytes = new TextEncoder().encode(code);
  if (compress && canCompress()) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return "1z." + toBase64Url(await streamBytes(stream, MAX_CODE_CHARS * 8));
  }
  return "1p." + toBase64Url(bytes);
}

// 符号をコードに戻す。{ ok: true, code } か { ok: false, reason, message }
export async function decodeShare(payload) {
  const bad = (reason, message) => ({ ok: false, reason, message });
  const m = /^1([zp])\.([A-Za-z0-9_-]*)$/.exec(String(payload || ""));
  if (!m) return bad("format", t("リンクの形が正しくありません"));
  if (m[2].length > MAX_CODE_CHARS * 4) return bad("too-big", t("リンクが長すぎます"));
  try {
    let bytes = fromBase64Url(m[2]);
    if (m[1] === "z") {
      if (!canCompress()) return bad("unsupported", t("このブラウザは、圧縮されたリンクを開けません"));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      bytes = await streamBytes(stream, MAX_CODE_CHARS * 4);
    }
    const code = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (code.length > MAX_CODE_CHARS) return bad("too-big", t("コードが長すぎます"));
    return { ok: true, code };
  } catch (e) {
    return bad(e && e.message === "too-big" ? "too-big" : "broken", e && e.message === "too-big" ? t("リンクを展開すると大きすぎます") : t("リンクが壊れています"));
  }
}

// location.hash（"#ai=..." など）から、符号を取り出す。なければ null。
export function payloadFromHash(hash) {
  const h = String(hash || "").replace(/^#/, "");
  return h.startsWith(SHARE_PREFIX) ? h.slice(SHARE_PREFIX.length) : null;
}

export async function buildShareUrl(code, base, opts) {
  return `${base}#${SHARE_PREFIX}${await encodeShare(code, opts)}`;
}

// 起動時に、エディタに入れるコードを決める。順番は「共有リンク → 自動保存 → ひな形」。
//   shared: decodeShare の結果か null、saved: 保存してあるコードか null、
//   confirmOverwrite: 保存してある自分のAIを、共有のAIで上書きしてよいか尋ねる関数（true なら上書き）。
//   戻り値: { code, from: "shared" | "saved" | "template" }
export function chooseInitialCode({ template, shared, saved, confirmOverwrite }) {
  if (shared && shared.ok) {
    const overwrites = saved && saved !== template && saved !== shared.code;
    if (overwrites && !confirmOverwrite()) return { code: saved, from: "saved" };
    return { code: shared.code, from: "shared" };
  }
  if (saved) return { code: saved, from: "saved" };
  return { code: template, from: "template" };
}

// localStorage を取り出す。Cookie やサイトのデータを全部ブロックする設定では、取り出すだけで例外が出るので、
// その場合は null を返す（createAutosave は、null でも、何も起きずに動く）。getter は、テスト用。
export function getLocalStorage(getter = () => window.localStorage) {
  try {
    return getter() || null;
  } catch (e) {
    return null;
  }
}

// ---- 自動保存（storage は localStorage。テストでは、偽物を渡す） ----
export function createAutosave(storage, key = STORAGE_KEY) {
  const safe = (fn, fallback) => {
    try {
      return fn();
    } catch (e) {
      return fallback;
    }
  };
  return {
    load: () => safe(() => storage.getItem(key), null),
    // ひな形のままのときは、保存しない（保存してあるものも消す）
    save(code, template) {
      return safe(() => {
        if (code === template || code.length > MAX_CODE_CHARS) storage.removeItem(key);
        else storage.setItem(key, code);
        return true;
      }, false);
    },
    clear: () => safe(() => (storage.removeItem(key), true), false),
  };
}
