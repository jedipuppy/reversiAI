// 英語版：辞書の抜け・日本語の混じり、日本語版と英語版でコードが同じこと、英語のページが日本語のページと同じ形であること。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { jpStrings } from "../tools/i18n-inventory.mjs";
import { EN } from "../assets/js/i18n-en.js";
import { SAMPLE_CODE, SAMPLE_CODE_8 } from "../assets/js/engine/samples.js";
import { MISSION_CODES } from "../assets/js/lesson/missions.js";

const root = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const read = (p) => readFileSync(join(root, p), "utf8");
const JP = /[぀-ヿ一-鿿＀-￯]/;

function walk(d, acc = []) {
  for (const f of readdirSync(join(root, d))) {
    const p = `${d}/${f}`;
    if (statSync(join(root, p)).isDirectory()) walk(p, acc);
    else if (p.endsWith(".js") && !/weights|models|i18n-en|\.en\.js/.test(p)) acc.push(p);
  }
  return acc;
}
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
// 「//」のコメントを取って、空の行を捨てる（日本語版と英語版の違いは、コメントだけのはず）
const stripComments = (code) =>
  code.split(/\r?\n/).map((l) => l.replace(/\/\/.*$/, "").trimEnd()).filter((l) => l.trim() !== "").join("\n");

test("コードの中の日本語の文字列は、全部、英語の辞書にある", () => {
  const ALLOW = new Set(["・", "日本語で見る"]); // 区切りの記号と、国旗ボタンの名前（英語のページでも日本語のまま）
  const missing = [];
  for (const f of walk("assets/js")) {
    for (const s of jpStrings(read(f))) if (!(s.text in EN) && !ALLOW.has(s.text)) missing.push(`${f}:${s.line} ${s.text.slice(0, 60)}`);
  }
  assert.deepEqual(missing, []);
});

test("辞書の英語に、日本語は混じっていない。{名前} は、日本語と英語で同じ", () => {
  const keys = Object.keys(EN);
  assert.ok(keys.length >= 400, `辞書が小さすぎる: ${keys.length}`);
  for (const k of keys) {
    const v = EN[k];
    assert.equal(typeof v, "string", k);
    assert.ok(v.trim() !== "", `空の英語: ${k}`);
    // 将棋の「＜＞」のような、記号だけは、日本語として数えない
    assert.ok(!JP.test(v.replace(/[＜＞＋＝]/g, "")), `日本語が混じっている: ${k} → ${v}`);
    const ja = new Set(placeholders(k));
    for (const p of placeholders(v)) assert.ok(ja.has(p), `{${p}} が日本語にない: ${k}`);
    // 英語で言い方を変えて、{名前} を使わない文だけ、許す（ミッションの目標の文には、相手の名前がもう入っている）
    if (!k.startsWith("目標：{goal}")) for (const p of ja) assert.ok(placeholders(v).includes(p), `{${p}} が英語にない: ${k}`);
  }
});

test("辞書のキー（日本語）は、どこかで使われている", () => {
  const all = walk("assets/js").map(read).join("\n");
  const unused = Object.keys(EN).filter((k) => !all.includes(k.split("{")[0].slice(0, 12)));
  assert.deepEqual(unused.slice(0, 5), []);
});

test("テンプレートの英語版は、コメント以外、日本語版と同じ", () => {
  for (const [ja, en] of [["othello-AI.js", "othello-AI.en.js"], ["othello-AI-8.js", "othello-AI-8.en.js"]]) {
    const a = read(`assets/js/${ja}`), b = read(`assets/js/${en}`);
    assert.equal(stripComments(b), stripComments(a), en);
    assert.ok(!JP.test(b), `${en} に日本語が残っている`);
  }
});

// 英語のページと同じように、<html lang="en"> のつもりで、サンプルとミッションのコードを取り出す
const enData = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `globalThis.document = { documentElement: { lang: "en" } };
       const s = await import("./assets/js/engine/samples.js");
       const m = await import("./assets/js/lesson/missions.js");
       console.log(JSON.stringify({ s6: s.SAMPLE_CODE, s8: s.SAMPLE_CODE_8, m: m.MISSION_CODES,
         titles: [6, 8].map((n) => m.missionsFor(n).map((x) => [x.title, x.goal, x.story, x.hints]))}));`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);

test("サンプルのコードは、英語版でも、コメント以外は日本語版と同じ（コメントは英語）", () => {
  for (const [name, ja, en] of [["6×6", SAMPLE_CODE, enData.s6], ["8×8", SAMPLE_CODE_8, enData.s8]]) {
    assert.deepEqual(Object.keys(en), Object.keys(ja));
    for (const id of Object.keys(ja)) {
      assert.equal(stripComments(en[id]), stripComments(ja[id]), `${name} ${id}`);
      assert.ok(!JP.test(en[id]), `${name} ${id} の英語版に日本語が残っている`);
    }
  }
});

test("ミッションのコードと文章は、英語版でも、コメント以外は同じ・日本語は残らない", () => {
  for (const size of [6, 8]) {
    for (const id of Object.keys(MISSION_CODES[size])) {
      assert.equal(stripComments(enData.m[size][id]), stripComments(MISSION_CODES[size][id]), `${size} ${id}`);
      assert.ok(!JP.test(enData.m[size][id]), `${size} ${id} の英語版に日本語が残っている`);
    }
  }
  for (const rows of enData.titles) {
    for (const r of rows) assert.ok(!JP.test(JSON.stringify(r)), `ミッションの文に日本語が残っている: ${JSON.stringify(r).slice(0, 60)}`);
  }
});

// ---- ページ ----
const PAGES = [
  ["index.html", "en/index.html"],
  ["tournament.html", "en/tournament.html"],
  ["lab.html", "en/lab.html"],
  ...["index", "operation", "ai-mechanism", "evaluation", "improveAI", "strength", "complex", "thinking", "ai-thinking", "tournament"].map((n) => [`instruction/${n}.html`, `en/instruction/${n}.html`]),

  ["worksheet.html", "en/worksheet.html"],
];
// タグの並びと、id・class・ボタンの名前以外の目印
const shape = (html) =>
  [...html.matchAll(/<([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)].map((m) => {
    const id = (m[2].match(/\sid="([^"]*)"/) || [])[1] || "";
    const cls = (m[2].match(/\sclass="([^"]*)"/) || [])[1] || "";
    return `${m[1].toLowerCase()}#${id}.${cls}`;
  });

test("英語のページは、日本語のページと、同じ形（タグ・id・class）", () => {
  for (const [ja, en] of PAGES) {
    const a = shape(read(ja)), b = shape(read(en));
    // 国旗ボタンは、スクリプトが足すので、ページには書かない
    assert.deepEqual(b, a, `${en} の形が ${ja} と違う`);
  }
});

test("英語のページに、日本語は混じっていない（記号と国旗ボタンの名前を除く）", () => {
  for (const [, en] of PAGES) {
    const html = read(en).replace(/<!--[\s\S]*?-->/g, "").replace(/[＜＞＋＝]/g, "").replace(/>日本語版</g, "><"); // 日本語のページへ戻るリンクの名前だけは、日本語のまま
    const m = html.match(new RegExp(`.{0,20}${JP.source}.{0,20}`));
    assert.ok(!m, `${en} に日本語: ${m && m[0]}`);
    assert.match(read(en), /<html lang="en">/, `${en} の lang`);
  }
  for (const [ja] of PAGES) assert.match(read(ja), /<html lang="ja">/, `${ja} の lang`);
});

const BASE = "https://accel-kitchen.com/app/reversiAI/";
const pageUrl = (rel, en) => BASE + (en ? "en/" : "") + rel.replace(/(^|\/)index\.html$/, "$1");

test("日本語と英語のページは、hreflang で、おたがいを指している", () => {
  for (const [ja, en] of PAGES) {
    for (const [p, isEn] of [[ja, false], [en, true]]) {
      const html = read(p);
      const tags = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]);
      assert.deepEqual(
        tags,
        [["ja", pageUrl(ja, false)], ["en", pageUrl(ja, true)], ["x-default", pageUrl(ja, false)]],
        `${p} の hreflang`,
      );
      assert.equal(isEn, /<html lang="en">/.test(html), p);
    }
  }
});

test("英語のページから、言語の切り替え（日本語のページ）に行ける", () => {
  for (const [ja, en] of PAGES.filter(([p]) => p !== "worksheet.html")) { // ワークシートは、ナビがない（切り替えリンクは、道具のならびに書いてある）
    for (const p of [ja, en]) assert.match(read(p), /lang-switch\.js/, `${p} に lang-switch.js`);
  }
});

test("日本語のページのスクリプト（国旗ボタンなど）のファイルがある", () => {
  for (const [ja] of [...PAGES, ["example/index.html"]]) {
    for (const m of read(ja).matchAll(/<script[^>]*\ssrc="([^"#]+)"/g)) {
      if (/^https?:/.test(m[1])) continue;
      assert.ok(existsSync(join(root, dirname(ja), m[1].split("?")[0])), `${ja}: 見つからない ${m[1]}`);
    }
  }
});

test("英語のページのリンク・画像・スクリプトのファイルがある", () => {
  for (const [, en] of PAGES) {
    const html = read(en);
    for (const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      const u = m[1];
      if (/^(https?:|mailto:|data:)/.test(u)) continue;
      const file = join(root, dirname(en), u.split("?")[0]);
      assert.ok(existsSync(file), `${en}: 見つからない ${u}`);
    }
  }
});

test("英語の使い方のページの <b class=\"ui\"> は、英語の画面にある名前", () => {
  const ui = [...walk("assets/js").map(read), ...["index", "tournament", "lab"].map((n) => read(`en/${n}.html`)), ...Object.values(EN).join("\n")].join("\n");
  const enUi = ui + "\n" + Object.values(EN).join("\n");
  let count = 0;
  for (const [, en] of PAGES.slice(3)) {
    for (const m of read(en).matchAll(/<b class="ui">([^<]+)<\/b>/g)) {
      count++;
      const name = m[1].replace(/&amp;/g, "&");
      assert.ok(enUi.includes(name), `${en}: 画面に見つからない名前「${name}」`);
    }
  }
  assert.ok(count >= 30, `確認した名前が少なすぎる: ${count}`);
});

test("英語の使い方のページに載せたコードは、日本語のページと、コメント以外同じ", () => {
  let blocks = 0;
  const re = /<pre class="sample-code[^"]*">([^<]*)<\/pre>/g;
  for (const [ja, en] of PAGES.slice(3)) {
    const a = [...read(ja).matchAll(re)].map((m) => m[1]);
    const b = [...read(en).matchAll(re)].map((m) => m[1]);
    assert.equal(b.length, a.length, `${en}: コードの数`);
    a.forEach((code, i) => {
      blocks++;
      assert.equal(stripComments(b[i]), stripComments(code), `${en} ブロック${i + 1}`);
    });
  }
  assert.equal(blocks, 4);
});

// ---- 先生用ガイド（図の記号を、ア〜カから ●■▲◆★♠ に替えたので、形の比べっこはしない）
test("英語の先生用ガイド：日本語は、切り替えリンク以外に混じらない。画像とリンクがある。hreflang がある", () => {
  const en = read("en/teacher-guide.html");
  assert.match(en, /<html lang="en">/);
  const body = en.replace(/<!--[\s\S]*?-->/g, "").replace(/<a[^>]*class="lang-link"[^>]*>[\s\S]*?<\/a>/g, "").replace(/[＜＞＋＝※]/g, "").replace(/\stitle="日本語[^"]*"/g, "");
  const m = body.match(new RegExp(`.{0,30}${JP.source}.{0,30}`));
  assert.ok(!m, `en/teacher-guide.html に日本語: ${m && m[0]}`);
  for (const mm of en.matchAll(/(?:href|src)="([^"#]+)"/g)) {
    const u = mm[1];
    if (/^(https?:|mailto:|data:)/.test(u)) continue;
    assert.ok(existsSync(join(root, "en", u.split("?")[0])), `en/teacher-guide.html: 見つからない ${u}`);
  }
  // 画面の名前（class="ui"）は、英語の画面にある名前
  const pool = [Object.values(EN).join("\n"), ...["index", "tournament", "lab"].map((n) => read(`en/${n}.html`))].join("\n");
  let names = 0;
  for (const mm of en.matchAll(/<(?:b|span)[^>]*class="ui"[^>]*>([^<]+)</g)) {
    names++;
    assert.ok(pool.includes(mm[1].replace(/&amp;/g, "&")), `en/teacher-guide.html: 画面に見つからない名前「${mm[1]}」`);
  }
  assert.ok(names >= 15, `確認した名前が少なすぎる: ${names}`);
  for (const p of ["teacher-guide.html", "en/teacher-guide.html"]) {
    const tags = [...read(p).matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((x) => [x[1], x[2]]);
    assert.deepEqual(tags, [["ja", pageUrl("teacher-guide.html", false)], ["en", pageUrl("teacher-guide.html", true)], ["x-default", pageUrl("teacher-guide.html", false)]], p);
  }
});

// ---- 英語の単数・複数 {n:win|wins}
test("英語の文の {n:単数|複数} は、数に合わせて切り替わる。{n} は、日本語の文にもある", () => {
  for (const [ja, en] of Object.entries(EN)) {
    for (const m of en.matchAll(/\{(\w+):[^|{}]*\|[^{}]*\}/g)) {
      assert.ok(placeholders(ja).includes(m[1]), `${m[1]} が日本語にない: ${ja}`);
      assert.ok(placeholders(en).includes(m[1]), `数 {${m[1]}} が、英語の文に出ていない: ${en}`);
    }
  }
  const out = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `globalThis.document = { documentElement: { lang: "en" } };
         const { t } = await import("./assets/js/i18n.js");
         const k = "{w}勝 {d}分 {l}敗（{g}局）　得点の割合 {rate}（クリアは {pass} 以上）";
         console.log(JSON.stringify([t(k, { w: 1, d: 0, l: 2, g: 3, rate: "50%", pass: "55%" }), t(k, { w: 2, d: 1, l: 1, g: 1, rate: "50%", pass: "55%" })]));`,
      ],
      { cwd: root, encoding: "utf8" },
    ),
  );
  assert.equal(out[0], "1 win, 0 draws, 2 losses (3 games). Score rate 50% (to clear: 55% or more)");
  assert.equal(out[1], "2 wins, 1 draw, 1 loss (1 game). Score rate 50% (to clear: 55% or more)");
});
