// 大会の参加者の取り込みと、Worker につなぐ部品（偽の Runner で確かめる）。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { engine } from "../assets/js/game.js";
import { encodeShare, MAX_CODE_CHARS } from "../assets/js/lesson/share.js";
import { runAI } from "../assets/js/ai-core.js";
import { nested } from "./helpers.mjs";
import {
  sanitizeName, uniqueNames, parseEntryLines, unwrapLegacy, codeFromFile, codeFromPayload, MAX_ENTRIES, MAX_NAME_CHARS,
} from "../assets/js/tournament/entries.js";
import { moveToIdx, createWorkerPlayer } from "../assets/js/tournament/player.js";

const template = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8");

test("名前：制御文字を除き、空白をつめ、長さを制限する。空なら、代わりの名前", () => {
  assert.equal(sanitizeName("  たなか   くん "), "たなか くん");
  assert.equal(sanitizeName("a\u0000b‮C"), "abC");
  assert.equal(Array.from(sanitizeName("あ".repeat(100))).length, MAX_NAME_CHARS);
  assert.equal(sanitizeName("   ", "参加者3"), "参加者3");
  assert.equal(sanitizeName(undefined), "参加者");
  // HTML のような文字列も、ただの文字（画面には textContent だけで出す）
  assert.equal(sanitizeName("<img src=x onerror=alert(1)>"), "<img src=x onerror=alert(1)>".slice(0, MAX_NAME_CHARS));
});

test("名前の重なり：(2)、(3) を付ける", () => {
  assert.deepEqual(uniqueNames(["a", "b", "a", "a", "b"]), ["a", "b", "a(2)", "a(3)", "b(2)"]);
});

test("貼り付けた行：名前＋リンクの、いろいろな区切り方。リンクだけでもよい", async () => {
  const p1 = await encodeShare("let a = 1;", { compress: true });
  const p2 = await encodeShare("let b = 2;", { compress: false });
  const url = (p) => `https://accel-kitchen.com/app/reversiAI/index.html#ai=${p}`;
  const text = [
    `たろう ${url(p1)}`,
    `はなこ,${url(p2)}`,
    `ゆうき\t${url(p1)}`,
    `みらい： ${url(p2)}`,
    url(p1),
    `${p2}`,
    "",
    "   ",
    "これはリンクではない",
  ].join("\n");
  const { entries, problems } = parseEntryLines(text);
  assert.deepEqual(entries.map((e) => e.name), ["たろう", "はなこ", "ゆうき", "みらい", "参加者5", "参加者6"]);
  assert.equal(entries[0].payload, p1);
  assert.equal(entries[1].payload, p2);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].line, 9);
  // 取り出した符号は、コードに戻る
  const c = await codeFromPayload(entries[1].payload);
  assert.deepEqual(c, { ok: true, code: "let b = 2;" });
});

test("参加者の数の上限。上限を超えた行は、問題として知らせる", () => {
  const lines = [];
  for (let i = 0; i < MAX_ENTRIES + 3; i++) lines.push(`n${i} 1p.AAAA`);
  const { entries, problems } = parseEntryLines(lines.join("\n"));
  assert.equal(entries.length, MAX_ENTRIES);
  assert.equal(problems.length, 3);
  assert.match(problems[0].reason, /最大/);
});

test("昔の登録の形（AI/*.js）は、中身を取り出して、そのまま動く。普通のコードは、そのまま", () => {
  for (const f of ["AIsample1.js", "AIsample3.js", "AI3.js"]) {
    const raw = readFileSync(new URL(`../AI/${f}`, import.meta.url), "utf8");
    const body = unwrapLegacy(raw);
    assert.notEqual(body, raw, f + ": 外側の関数がはずれる");
    assert.ok(!/^\s*othello_AI\./.test(body));
    const board = nested(engine.initialBoard());
    const res = runAI({ kind: "code", code: body, board, turn: 1, seed: 1 });
    assert.ok(res.move, f + ": 手が返る");
    assert.ok(engine.flipsAt(engine.initialBoard(), res.move[0] * 6 + res.move[1], 1) > 0);
  }
  assert.equal(unwrapLegacy(template), template);
});

test("ファイル：大きすぎる・空のものは断る。改行は LF にそろう", () => {
  assert.equal(codeFromFile("x".repeat(MAX_CODE_CHARS + 1)).ok, false);
  assert.equal(codeFromFile("  \n ").ok, false);
  assert.equal(codeFromFile("a\r\nb").code, "a\nb");
});

test("手の座標：範囲の外は、別のマスに化けずに、断る", () => {
  assert.equal(moveToIdx([1, 2]), 8);
  assert.equal(moveToIdx([0, 8]), -1, "x*6+y だと C2 になってしまう値");
  assert.equal(moveToIdx([0, 6]), -1);
  assert.equal(moveToIdx([-1, 3]), -1);
  assert.equal(moveToIdx([2.5, 1]), -1);
  assert.equal(moveToIdx(["1", 2]), -1);
  assert.equal(moveToIdx(null), -1);
  assert.equal(moveToIdx([1]), -1);
  assert.equal(moveToIdx([5, 5]), 35);
});

function fakeRunner(script) {
  return { calls: [], cancelled: 0, disposed: 0, async run(req) { this.calls.push(req); return script(req); }, cancel() { this.cancelled++; }, dispose() { this.disposed++; } };
}
const entry = { id: "e1", name: "x", kind: "code", code: "let a = 1;" };
const ctx = { board: engine.initialBoard(), turn: 1, seed: 5 };

test("player：Worker の結果を、審判の言葉に直す（時間切れ・エラー・座標・中止・読み込み失敗）", async () => {
  const cases = [
    [{ ok: true, move: [1, 2], evals: [] }, { ok: true, idx: 8 }],
    [{ ok: true, move: null, evals: null }, { ok: false, kind: "error" }],
    [{ ok: true, move: [0, 8] }, { ok: false, kind: "illegal" }],
    [{ ok: false, kind: "timeout", message: "t" }, { ok: false, kind: "timeout" }],
    [{ ok: false, kind: "syntax", message: "s" }, { ok: false, kind: "error" }],
    [{ ok: false, kind: "exception", message: "e" }, { ok: false, kind: "error" }],
    [{ ok: false, kind: "crash", message: "c" }, { ok: false, kind: "error" }],
    [{ ok: false, kind: "cancelled" }, { ok: false, kind: "cancelled" }],
  ];
  for (const [workerResult, expected] of cases) {
    const p = createWorkerPlayer(entry, { makeRunner: () => fakeRunner(() => workerResult) });
    const got = await p.chooseMove(ctx);
    assert.equal(got.ok, expected.ok, JSON.stringify(workerResult));
    if (expected.idx !== undefined) assert.equal(got.idx, expected.idx);
    if (expected.kind) assert.equal(got.kind, expected.kind, JSON.stringify(workerResult));
  }
  // 読み込みの失敗：AIの失敗ではない。中止として返し、理由を loadError に残す
  const p = createWorkerPlayer(entry, { makeRunner: () => fakeRunner(() => ({ ok: false, kind: "load", message: "読み込めません" })) });
  assert.equal((await p.chooseMove(ctx)).kind, "cancelled");
  assert.equal(p.loadError, "読み込めません");
});

test("player：Worker への依頼は、盤・手番・種・コード。サンプルは名前だけ。abort と dispose を中継する", async () => {
  const r1 = fakeRunner(() => ({ ok: true, move: [1, 2] }));
  const p = createWorkerPlayer(entry, { makeRunner: () => r1 });
  await p.chooseMove(ctx);
  assert.equal(r1.calls[0].kind, "code");
  assert.equal(r1.calls[0].code, "let a = 1;");
  assert.equal(r1.calls[0].turn, 1);
  assert.equal(r1.calls[0].seed, 5);
  assert.equal(r1.calls[0].board[2][3], 1);
  p.abort();
  p.dispose();
  assert.equal(r1.cancelled, 1);
  assert.equal(r1.disposed, 1);
  const r2 = fakeRunner(() => ({ ok: true, move: [1, 2] }));
  const s = createWorkerPlayer({ id: "s", name: "AI3", kind: "sample", sampleName: "AI3" }, { makeRunner: () => r2 });
  await s.chooseMove(ctx);
  assert.equal(r2.calls[0].kind, "sample");
  assert.equal(r2.calls[0].name, "AI3");
  assert.equal(r2.calls[0].code, undefined);
});

test("player：制限時間は、Runner に渡される", () => {
  let got = null;
  createWorkerPlayer(entry, { timeoutMs: 1234, makeRunner: (t) => { got = t; return fakeRunner(() => ({})); } });
  assert.equal(got, 1234);
});
