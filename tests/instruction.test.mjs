// 「使い方」のページ：書いてあるボタンの名前が、実際の画面にあること、載せたコードが動くこと、リンク切れがないこと。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { runAI } from "../assets/js/ai-core.js";
import { toNested } from "../assets/js/engine/legacy.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { E, randomPosition } from "./helpers.mjs";

const root = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const read = (p) => readFileSync(join(root, p), "utf8");
const PAGES = ["tournament", "thinking", "ai-thinking", "strength", "complex"].map((n) => `instruction/${n}.php`);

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
        const r = runAI({ kind: "code", code, board: toNested(pos.board), turn: pos.turn, seed: k });
        assert.ok(r.move, `${p} ブロック${blocks}: 手が返らない`);
        assert.ok(E.legalMoves(pos.board, pos.turn).includes(r.move[0] * 6 + r.move[1]), `${p} ブロック${blocks}: 打てない場所`);
      }
    }
  }
  assert.equal(blocks, 3);
});

test("リンク先のファイルがある（使い方のページ）", () => {
  for (const p of [...PAGES, "instruction/index.php"]) {
    const html = read(p);
    for (const m of html.matchAll(/href="([^"#]+)"/g)) {
      const href = m[1];
      if (/^https?:/.test(href)) continue;
      const target = join(root, "instruction", href);
      assert.ok(existsSync(target), `${p}: リンク先がない ${href}`);
    }
  }
});

test("使い方の一覧に、『準備中』が残っていない。5ページすべてへのリンクがある", () => {
  const idx = read("instruction/index.php");
  assert.ok(!idx.includes("準備中"));
  for (const p of PAGES) assert.ok(idx.includes(`href="${p.split("/")[1]}"`), `一覧にリンクがない: ${p}`);
  assert.ok(!/href=""/.test(idx));
});
