// 「使い方」のページ：書いてあるボタンの名前が、実際の画面にあること、載せたコードが動くこと、リンク切れがないこと。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { runAI } from "../assets/js/ai-core.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { E, randomPosition } from "./helpers.mjs";

const root = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const read = (p) => readFileSync(join(root, p), "utf8");
const PAGES = ["operation", "ai-mechanism", "evaluation", "improveAI", "tournament", "thinking", "ai-thinking", "strength", "complex"].map((n) => `instruction/${n}.html`);

// 画面の文字が入っているファイルを全部つなげる
function uiText() {
  const files = ["index.html", "tournament.html", "lab.html", "assets/js/app.js", "assets/js/tournament/page.js", "assets/js/ml/lab-page.js"];
  for (const d of ["assets/js/lesson"]) for (const f of readdirSync(join(root, d))) files.push(`${d}/${f}`);
  return files.map(read).join("\n");
}

test("ページに書いた『画面の名前』（class=ui）は、実際の画面にある", () => {
  const ui = uiText();
  let count = 0;
  for (const p of PAGES) {
    const html = read(p);
    for (const m of html.matchAll(/<b class="ui">([^<]+)<\/b>/g)) {
      count++;
      assert.ok(ui.includes(m[1]), `${p}: 画面に見つからない名前「${m[1]}」`);
    }
  }
  assert.ok(count >= 30, `確認した名前が少なすぎる: ${count}`);
});

test("ページに載せたコードは、そのまま動いて、必ず打てる手を返す", () => {
  let blocks = 0;
  for (const p of PAGES) {
    const html = read(p);
    for (const m of html.matchAll(/<pre class="sample-code[^"]*">([^<]*)<\/pre>/g)) {
      blocks++;
      const code = m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      const rng = mulberry32(blocks);
      for (let k = 0; k < 25; k++) {
        const pos = randomPosition(rng, 4 + Math.floor(rng() * 28));
        if (pos.over) continue;
        const r = runAI({ kind: "code", code, board: pos.board, turn: pos.turn, seed: k });
        assert.ok(r.move, `${p} ブロック${blocks}: 手が返らない`);
        assert.ok(E.legalMoves(pos.board, pos.turn).includes(r.move[0] * 6 + r.move[1]), `${p} ブロック${blocks}: 打てない場所`);
      }
    }
  }
  assert.equal(blocks, 4); // 開放度・相手の手の数と確定石・読み切り・先読み
});

test("リンク先のファイルがある（使い方のページ）", () => {
  for (const p of [...PAGES, "instruction/index.html"]) {
    const html = read(p);
    for (const m of html.matchAll(/href="([^"#]+)"/g)) {
      const href = m[1];
      if (/^https?:/.test(href)) continue;
      let target = join(root, "instruction", href.split("?")[0]); // 「?v=…」は、ファイル名に入れない
      if (/\/$/.test(href) || href === "./") target = join(target, "index.html"); // 「../」「./」は、フォルダの index.html
      assert.ok(existsSync(target), `${p}: リンク先がない ${href}`);
    }
  }
});

test("使い方の一覧に、『準備中』が残っていない。すべてのページへのリンクがある", () => {
  const idx = read("instruction/index.html");
  assert.ok(!idx.includes("準備中"));
  for (const p of PAGES) assert.ok(idx.includes(`href="${p.split("/")[1]}"`), `一覧にリンクがない: ${p}`);
  assert.ok(!/href=""/.test(idx));
});

test("写真・図：ファイルがある。説明の文（alt）と、大きさ（width・height）が書いてある", () => {
  let count = 0;
  for (const p of [...PAGES, "instruction/index.html"]) {
    const html = read(p);
    for (const m of html.matchAll(/<img\b[^>]*>/g)) {
      count++;
      const tag = m[0];
      const src = /\ssrc="([^"]+)"/.exec(tag)?.[1];
      assert.ok(src, `${p}: src がない ${tag}`);
      assert.ok(existsSync(join(root, "instruction", src)), `${p}: 画像がない ${src}`);
      assert.ok(/\swidth="\d+"/.test(tag) && /\sheight="\d+"/.test(tag), `${p}: width・height がない ${src}`);
      const alt = /\salt="([^"]*)"/.exec(tag);
      assert.ok(alt, `${p}: alt がない ${src}`);
      // 一覧のカードの見出し画像（飾り）だけ、alt は空でよい
      if (!/class="thumb"[^>]*>\s*<img\b[^>]*\ssrc="/.test(html.slice(Math.max(0, m.index - 80), m.index + tag.length))) {
        assert.ok(alt[1].trim().length >= 10, `${p}: alt が短い ${src}`);
      }
    }
  }
  assert.ok(count >= 30, `写真・図の数が少ない: ${count}`);
});

test("使い方のページは、どれも、同じ上のメニュー（ナビ）で、『使い方』が選ばれている", () => {
  const nav = (p) => /<nav\b[\s\S]*?<\/nav>/.exec(read(p))[0].replace(/\s+/g, " ");
  const base = nav("instruction/index.html");
  assert.ok(/nav-item active">\s*<a class="nav-link" href=".\/">使い方</.test(base));
  for (const p of PAGES) assert.equal(nav(p), base, `${p}: ナビがちがう`);
});

test("使い方の各ページに、見出し（h1）が1つあり、<title> にページ名が入っている", () => {
  for (const p of [...PAGES, "instruction/index.html"]) {
    const html = read(p);
    assert.equal((html.match(/<h1>/g) || []).length, 1, `${p}: h1 は1つ`);
    const h1 = /<h1>([^<]+)<\/h1>/.exec(html)[1];
    const title = /<title>([^<]+)<\/title>/.exec(html)[1];
    if (p !== "instruction/index.html") assert.ok(title.includes(h1.slice(0, 4)), `${p}: title「${title}」に、見出し「${h1}」の頭が入っていない`);
  }
});
