// 日本語・英語の切り替え。
//
// 表示する言語は、ページの <html lang="en"> で決まる（英語版のページは en/ に置いてある。日本語版は、lang="ja"）。
// Worker の中には、document がないので、Worker を作るときの URL に ?lang=en を付ける（withLang）。
// Node（試験）では、いつも日本語。なので、日本語の文字列は、1文字も変わらない。
//
// 使い方：t("日本語の文") → 英語のページでは、i18n-en.js の英語。辞書になければ、日本語のまま（試験が、抜けを見つける）。
//   文の中の数や名前は、{名前} で書いて、t("{n}局", { n: 3 }) のように渡す（日本語でも英語でも、同じように入る）。
import { EN } from "./i18n-en.js";

function detect() {
  try {
    if (typeof document !== "undefined" && document.documentElement) return /^en/i.test(document.documentElement.lang || "") ? "en" : "ja";
    if (typeof self !== "undefined" && self.location && typeof self.location.search === "string") {
      return new URLSearchParams(self.location.search).get("lang") === "en" ? "en" : "ja";
    }
  } catch (e) {
    /* そのまま日本語 */
  }
  return "ja";
}

export const LANG = detect();
export const isEnglish = LANG === "en";
// 数の表記（3桁ごとのカンマなど）
export const LOCALE = isEnglish ? "en-US" : "ja-JP";

export function t(key, vars) {
  let s = LANG === "en" && Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
  if (vars) {
    // 英語の単数・複数：{n:win|wins} は、n が 1 なら win、そうでなければ wins（日本語の文には、使わない）
    s = s.replace(/\{(\w+):([^|{}]*)\|([^{}]*)\}/g, (m, k, one, many) => (Object.prototype.hasOwnProperty.call(vars, k) ? (Number(vars[k]) === 1 ? one : many) : m));
    s = s.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m));
  }
  return s;
}

// 言語で、どちらかを選ぶ（辞書に入れるほどでもない、短いもの用）
export const pick = (ja, en) => (LANG === "en" ? en : ja);

// 文と文のあいだ（日本語は、あけない。英語は、1文字あける）
export const SP = LANG === "en" ? " " : "";

// Worker の URL に、言語を付ける（Worker の中でも、同じ言語で、エラーを出すため）
export function withLang(url) {
  if (LANG !== "en") return url;
  const u = new URL(url);
  u.searchParams.set("lang", "en");
  return u;
}
