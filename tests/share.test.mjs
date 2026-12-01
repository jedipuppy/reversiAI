import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  encodeShare, decodeShare, payloadFromHash, buildShareUrl, createAutosave, chooseInitialCode, normalizeNewlines, getLocalStorage, MAX_CODE_CHARS, STORAGE_KEY,
} from "../assets/js/lesson/share.js";

const template = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8");

test("共有の符号：圧縮あり・なし、どちらも元のコードに戻る（日本語・全角・改行を含む）", async () => {
  const code = template + "\n// 全角の「２」と絵文字🙂と改行\r\n";
  for (const compress of [true, false]) {
    const enc = await encodeShare(code, { compress });
    assert.match(enc, compress ? /^1z\./ : /^1p\./);
    assert.match(enc, /^[A-Za-z0-9._-]+$/, "URL に入れても安全な文字だけ");
    const dec = await decodeShare(enc);
    assert.ok(dec.ok);
    assert.equal(dec.code, code);
  }
});

test("圧縮すると、ひな形はかなり短くなる", async () => {
  const z = await encodeShare(template, { compress: true });
  const p = await encodeShare(template, { compress: false });
  assert.ok(z.length < p.length * 0.7, `${z.length} vs ${p.length}`);
});

test("ハッシュから符号を取り出す", () => {
  assert.equal(payloadFromHash("#ai=1z.abc"), "1z.abc");
  assert.equal(payloadFromHash("ai=1p.x"), "1p.x");
  assert.equal(payloadFromHash("#other=1"), null);
  assert.equal(payloadFromHash(""), null);
});

test("壊れたリンク・形の違うリンクは、理由つきで断る", async () => {
  assert.equal((await decodeShare("hello")).reason, "format");
  assert.equal((await decodeShare("2z.abc")).reason, "format");
  assert.equal((await decodeShare("1z.***")).reason, "format");
  assert.equal((await decodeShare("1z.AAAA")).ok, false);
  assert.equal((await decodeShare("1p.")).ok, true); // 空のコード
  const bad = await decodeShare("1p./w"); // 不正な UTF-8
  assert.equal(bad.ok, false);
});

test("大きすぎるもの（長すぎるコード・展開すると巨大になるリンク）は、読み込まない", async () => {
  const long = "a".repeat(MAX_CODE_CHARS + 1);
  const r1 = await decodeShare(await encodeShare(long, { compress: false }));
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, "too-big");
  // 圧縮爆弾：同じ文字を大量に並べると、圧縮後は小さい
  const bomb = await (async () => {
    const bytes = new TextEncoder().encode("a".repeat(5_000_000));
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    const all = Buffer.concat(chunks);
    return "1z." + all.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  })();
  assert.ok(bomb.length < MAX_CODE_CHARS * 4, "圧縮後は、リンクの長さの上限に収まる");
  const r2 = await decodeShare(bomb);
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, "too-big");
  // リンクそのものが長すぎる
  assert.equal((await decodeShare("1p." + "A".repeat(MAX_CODE_CHARS * 4 + 1))).reason, "too-big");
});

test("共有リンクの組み立て", async () => {
  const url = await buildShareUrl("let a = 1;", "https://example.com/reversiAI/index.html");
  assert.match(url, /^https:\/\/example\.com\/reversiAI\/index\.html#ai=1[zp]\./);
  const dec = await decodeShare(payloadFromHash(new URL(url).hash));
  assert.equal(dec.code, "let a = 1;");
});

test("起動時のコードの選び方：共有リンク → 自動保存 → ひな形。保存があるときだけ、上書きを確認する", () => {
  const T = "template";
  const ok = { ok: true, code: "shared" };
  const never = () => assert.fail("確認は出ないはず");
  const yes = () => true;
  const no = () => false;
  assert.deepEqual(chooseInitialCode({ template: T, shared: null, saved: null, confirmOverwrite: never }), { code: T, from: "template" });
  assert.deepEqual(chooseInitialCode({ template: T, shared: null, saved: "mine", confirmOverwrite: never }), { code: "mine", from: "saved" });
  // 共有リンクがあり、保存がない・ひな形と同じ・共有と同じとき：確認なしで共有を読み込む
  assert.deepEqual(chooseInitialCode({ template: T, shared: ok, saved: null, confirmOverwrite: never }), { code: "shared", from: "shared" });
  assert.deepEqual(chooseInitialCode({ template: T, shared: ok, saved: T, confirmOverwrite: never }), { code: "shared", from: "shared" });
  assert.deepEqual(chooseInitialCode({ template: T, shared: ok, saved: "shared", confirmOverwrite: never }), { code: "shared", from: "shared" });
  // 保存してある自分のAIがあるとき：確認して、はい → 共有、いいえ → 自分のAIを残す
  assert.deepEqual(chooseInitialCode({ template: T, shared: ok, saved: "mine", confirmOverwrite: yes }), { code: "shared", from: "shared" });
  assert.deepEqual(chooseInitialCode({ template: T, shared: ok, saved: "mine", confirmOverwrite: no }), { code: "mine", from: "saved" });
  // 共有リンクが壊れているとき：保存・ひな形にもどる
  const broken = { ok: false, reason: "broken", message: "x" };
  assert.deepEqual(chooseInitialCode({ template: T, shared: broken, saved: "mine", confirmOverwrite: never }), { code: "mine", from: "saved" });
  assert.deepEqual(chooseInitialCode({ template: T, shared: broken, saved: null, confirmOverwrite: never }), { code: T, from: "template" });
});

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}

test("自動保存：ひな形のままなら保存しない（保存済みのものも消す）。変えたら保存する", () => {
  const st = fakeStorage();
  const a = createAutosave(st);
  assert.equal(a.load(), null);
  a.save(template, template);
  assert.equal(st._m.size, 0, "ひな形は保存しない");
  a.save("let a = 1;", template);
  assert.equal(a.load(), "let a = 1;");
  assert.ok(st._m.has(STORAGE_KEY));
  assert.match(STORAGE_KEY, /^kaduo\.reversiAI\./, "同じサイトのほかのページと混ざらない名前");
  a.save(template, template);
  assert.equal(a.load(), null, "ひな形に戻したら、保存も消える");
  a.save("x".repeat(MAX_CODE_CHARS + 1), template);
  assert.equal(a.load(), null, "大きすぎるものは保存しない");
});

test("自動保存：localStorage が使えなくても（例外）、何も起きない", () => {
  const broken = {
    getItem() { throw new Error("denied"); },
    setItem() { throw new Error("denied"); },
    removeItem() { throw new Error("denied"); },
  };
  const a = createAutosave(broken);
  assert.equal(a.load(), null);
  assert.equal(a.save("let a = 1;", template), false);
  assert.equal(a.clear(), false);
});

// 改行の文字は、バックスラッシュを使わずに作る（シェル経由で書くと、壊れやすいため）
const LF = String.fromCharCode(10);
const CR = String.fromCharCode(13);

test("改行コード：CRLF のひな形でも、LF にそろえれば、エディタの中身と一致する（ひな形のまま保存しない）", () => {
  const lf = "let a = 1;" + LF + "let b = 2;" + LF;
  const crlf = lf.split(LF).join(CR + LF);
  assert.notEqual(crlf, lf);
  assert.equal(normalizeNewlines(crlf), lf);
  assert.equal(normalizeNewlines("a" + CR + "b" + CR + LF + "c" + LF + "d"), ["a", "b", "c", "d"].join(LF));
  const st = fakeStorage();
  const a = createAutosave(st);
  a.save(lf, normalizeNewlines(crlf)); // エディタは LF、ひな形は CRLF で来たのを、そろえたもの
  assert.equal(st._m.size, 0, "ひな形のままは保存しない");
});

test("localStorage を取り出すだけで例外になる設定（Cookie 全ブロックなど）でも、null になり、自動保存は何も起きずに動く", () => {
  const throwing = () => {
    throw new DOMException("denied", "SecurityError");
  };
  assert.equal(getLocalStorage(throwing), null);
  assert.equal(getLocalStorage(() => undefined), null);
  const fake = { getItem() { return null; } };
  assert.equal(getLocalStorage(() => fake), fake);
  const a = createAutosave(getLocalStorage(throwing)); // storage が null
  assert.equal(a.load(), null);
  assert.equal(a.save("let a = 1;", "template"), false);
  assert.equal(a.clear(), false);
});
