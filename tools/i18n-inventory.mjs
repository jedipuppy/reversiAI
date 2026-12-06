// 日本語の文字列リテラル（コメントの外）の一覧を作る。英語版の「やることリスト」と、抜けの検査に使う。
//   使い方: node tools/i18n-inventory.mjs [ファイル…]   （なければ assets/js の全部）
//   出力: ファイル:行  文字列
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const JP = /[぀-ヿ一-鿿＀-￯]/;

// コメントを飛ばして、日本語の入った文字列を取り出す
export function jpStrings(src) {
  // コメントと文字列を分けて、文字列の中身だけ見る（テンプレートは、「`」から「`」まで、まるごと1つとして見る）
  const out = [];
  let i = 0, line = 1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "\n") { line++; i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") {
      const e = src.indexOf("*/", i + 2);
      const end = e < 0 ? n : e + 2;
      for (let k = i; k < end; k++) if (src[k] === "\n") line++;
      i = end;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      const text = src.slice(i + 1, j);
      if (JP.test(text)) out.push({ line, text });
      i = j + 1;
      continue;
    }
    if (c === "`") {
      // テンプレート：${ } の入れ子を数えて、閉じる「`」まで
      let j = i + 1, depth = 0, startLine = line;
      while (j < n) {
        const d = src[j];
        if (d === "\n") line++;
        if (depth === 0) {
          if (d === "\\") { j += 2; continue; }
          if (d === "`") break;
          if (d === "$" && src[j + 1] === "{") { depth = 1; j += 2; continue; }
        } else {
          if (d === "{") depth++;
          else if (d === "}") depth--;
          else if (d === '"' || d === "'") { // ${ } の中の文字列は、飛ばす（別に拾う）
            let k = j + 1;
            while (k < n && src[k] !== d && src[k] !== "\n") k += src[k] === "\\" ? 2 : 1;
            const t = src.slice(j + 1, k);
            if (JP.test(t)) out.push({ line, text: t });
            j = k;
          }
        }
        j++;
      }
      const text = src.slice(i + 1, j);
      // ${ } の中を除いた、外側の文字だけ
      let outer = "", dd = 0;
      for (let k = 0; k < text.length; k++) {
        if (dd === 0) { if (text[k] === "$" && text[k + 1] === "{") { dd = 1; outer += "${…}"; k++; } else outer += text[k]; }
        else { if (text[k] === "{") dd++; else if (text[k] === "}") dd--; }
      }
      if (JP.test(outer)) out.push({ line: startLine, text: outer });
      i = j + 1;
      continue;
    }
    i++;
  }
  return out;
}

function walk(dir, acc = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (p.endsWith(".js") && !/weights|models/.test(p)) acc.push(p);
  }
  return acc;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\\/g, "/").replace(/^([a-z]):/i, (m) => m) || process.argv[1]?.endsWith("i18n-inventory.mjs")) {
  const root = join(fileURLToPath(import.meta.url), "..", "..");
  const files = process.argv.length > 2 ? process.argv.slice(2) : walk(join(root, "assets", "js"));
  let total = 0;
  for (const f of files) {
    const rows = jpStrings(readFileSync(f, "utf8"));
    if (!rows.length) continue;
    total += rows.length;
    console.log(`## ${relative(root, f).replace(/\\/g, "/")}  (${rows.length})`);
    for (const r of rows) console.log(`  ${r.line}: ${r.text.replace(/\n/g, "⏎").slice(0, 140)}`);
  }
  console.log(`合計 ${total}`);
}
