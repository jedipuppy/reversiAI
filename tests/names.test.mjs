// サンプルAIの呼び名：呼び名は engine/samples.js の1か所で決める。画面・教材に、古い呼び名（「AIサンプル1」など）が残っていないこと。
// 教材に書いた「Lv.1 ガブリ」のような呼び名が、いまの呼び名と一致していること（呼び名を変えたら、ここで、直す場所が分かる）。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SAMPLE_INFO, SAMPLE_NAMES, sampleLabel, sampleName } from "../assets/js/engine/samples.js";

const root = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function listFiles(dir, exts, out = []) {
  for (const f of readdirSync(join(root, dir))) {
    const p = `${dir}/${f}`;
    if (statSync(join(root, p)).isDirectory()) {
      if (!["node_modules", ".git", "codemirror", "tests", "tools", "models"].includes(f)) listFiles(p, exts, out);
    } else if (exts.some((e) => f.endsWith(e))) out.push(p);
  }
  return out;
}
const served = [
  ...["index.html", "tournament.html", "lab.html", "worksheet.html", "bench.html"].filter((f) => existsSync(join(root, f))),
  ...listFiles("instruction", [".html"]),
  ...listFiles("assets/js", [".js"]),
];

test("呼び名：6人、レベルは1〜6、名前は重ならず、画面に出せる長さ", () => {
  assert.equal(SAMPLE_NAMES.length, 6);
  assert.deepEqual(SAMPLE_NAMES.map((id) => SAMPLE_INFO[id].level), [1, 2, 3, 4, 5, 6]);
  assert.equal(new Set(SAMPLE_NAMES.map(sampleName)).size, 6);
  for (const id of SAMPLE_NAMES) {
    assert.ok(sampleLabel(id).length <= 24, `大会の名前の長さ（24文字）を超える: ${sampleLabel(id)}`);
    assert.ok(SAMPLE_INFO[id].idea.length > 0);
  }
  assert.equal(sampleLabel("AI1"), `Lv.1 ${SAMPLE_INFO.AI1.name}`);
});

test("画面・教材に、古い呼び名（AIサンプル＋数字、サンプル＋数字）が、残っていない", () => {
  const old = /AIサンプル|サンプル[1-6１-６]/;
  for (const f of served) {
    const text = readFileSync(join(root, f), "utf8");
    const m = old.exec(text);
    assert.ok(!m, `${f}: 古い呼び名「${m && m[0]}」が残っている`);
  }
});

test("教材に書いた「Lv.N 名前」は、いまの呼び名と一致する", () => {
  let found = 0;
  for (const f of served) {
    if (f.endsWith("i18n-en.js")) continue; // 英語の辞書は、tests/i18n.test.mjs で確かめる
    const text = readFileSync(join(root, f), "utf8");
    for (const m of text.matchAll(/Lv\.([1-6]) ([^\s」）、。（）「<]+)/g)) {
      found++;
      assert.equal(m[2], sampleName(`AI${m[1]}`), `${f}: 「${m[0]}」は、いまの呼び名「${sampleLabel(`AI${m[1]}`)}」と違う`);
    }
  }
  assert.ok(found >= 5, `確認した呼び名が少なすぎる: ${found}`);
});
