// 授業用のパネルの、画面に依存しない部分：コードの読み取り・書き換え、点数の内訳。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { E, positionWithEmpties } from "./helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { runAI, describeError } from "../assets/js/ai-core.js";
import { SAMPLE_CODE } from "../assets/js/engine/samples.js";
import {
  findEvalBoard, findNumberVar, findFullWidth, parseNumberInput, applyChanges, lineOf, isOldStyle,
} from "../assets/js/lesson/code-parse.js";
import { deriveBreakdown, dominantHint } from "../assets/js/lesson/breakdown.js";
import { symmetricIndices, cellColor } from "../assets/js/lesson/heatmap.js";

const template = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const FLIP = "const flipFactor = 1;";
const SCORE_LINE = "move.score = boardScore[move.row][move.col] + flipFactor * move.flips;";

test("テンプレートの評価表と係数を読み取れる（// のコメントが [ の直後にあっても）", () => {
  const t = findEvalBoard(template);
  assert.ok(t.ok);
  assert.equal(t.cells.length, 36);
  assert.deepEqual(t.matrix[0], [1, 1, 1, 1, 1, 1]);
  const f = findNumberVar(template, "flipFactor");
  assert.ok(f.ok);
  assert.equal(f.value, 1);
  assert.equal(template.slice(f.from, f.to), "1");
});

test("数字だけを置き換えて、コメントや空白、ほかの部分は変わらない", () => {
  const t = findEvalBoard(template);
  const out = applyChanges(template, [
    { from: t.cells[0].from, to: t.cells[0].to, value: 100 },
    { from: t.cells[8].from, to: t.cells[8].to, value: -20.5 },
  ]);
  const t2 = findEvalBoard(out);
  assert.ok(t2.ok);
  assert.equal(t2.matrix[0][0], 100);
  assert.equal(t2.matrix[1][2], -20.5);
  assert.equal(t2.matrix[2][2], 1);
  const strip = (c) => c.replace(/-?\d+(\.\d+)?/g, "#");
  assert.equal(strip(out), strip(template));
  assert.ok(out.includes("// 盤のそれぞれの場所の点数"));
});

test("係数を if で変える版（let にして、chooseMove の中で代入）：評価表は読めるが、係数は複数回代入されるので multiple", () => {
  const hint = template.replace(FLIP, "let flipFactor = 1;").replace("function chooseMove(game) {", "function chooseMove(game) {\n    if (game.empties < 8) { flipFactor = 3; }");
  assert.ok(findEvalBoard(hint).ok);
  const f = findNumberVar(hint, "flipFactor");
  assert.equal(f.ok, false);
  assert.equal(f.reason, "multiple");
});

test("評価表を if の中で書き換える版は、読み取り専用（multiple）", () => {
  const z = "[0,0,0,0,0,0]";
  const two = template.replace("const boardScore", "let boardScore").replace("function chooseMove(game) {", "function chooseMove(game) {\n    if (game.empties < 8) { boardScore = [" + [z, z, z, z, z, z].join(",") + "]; }");
  const r = findEvalBoard(two);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "multiple");
});

test("表の中に全角の空白（U+3000）があっても、読める", () => {
  const code = "const boardScore = [\n　[1, 2, 3, 4, 5, 6],\n  [1, 2, 3, 4, 5, 6],\n [1, 2, 3, 4, 5, 6],\n [1, 2, 3, 4, 5, 6],\n [1, 2, 3, 4, 5, 6],\n [1, 2, 3, 4, 5, 6]\n];";
  assert.ok(code.includes("　"));
  const t = findEvalBoard(code);
  assert.ok(t.ok, JSON.stringify(t));
  assert.equal(t.matrix[0][5], 6);
});

test("読み取れないとき：理由を返す（5行、数字以外、全角の数字、かっこ）", () => {
  const mk = (body) => "const boardScore = [" + body + "];";
  const row = "[1,1,1,1,1,1]";
  assert.equal(findEvalBoard(mk([row, row, row, row, row].join(","))).reason, "shape");
  assert.equal(findEvalBoard(mk([row, row, row, row, row, "[1,1,1,1,1,x]"].join(","))).reason, "unexpected");
  const fw = findEvalBoard(mk([row, row, row, row, row, "[1,1,１,1,1,1]"].join(",")));
  assert.equal(fw.reason, "fullwidth");
  assert.equal(fw.line, 1);
  assert.equal(findEvalBoard("const boardScore = [[1,2").reason, "unterminated");
  assert.equal(findEvalBoard("let a = 1;").reason, "none");
});

test("全角の文字の検出（コメントと文字列の中は見ない）", () => {
  assert.equal(findFullWidth("let a = 1; // １２３（コメント）\nlet s = '全角１';"), null);
  const f = findFullWidth("let a = 1;\nlet b = ２;\n");
  assert.deepEqual([f.char, f.line], ["２", 2]);
});

test("数字の入力：全角の数字・マイナス・小数点も受け付ける", () => {
  assert.equal(parseNumberInput("12"), 12);
  assert.equal(parseNumberInput("１２"), 12);
  assert.equal(parseNumberInput("－５０"), -50);
  assert.equal(parseNumberInput(" 3．5 "), 3.5);
  assert.ok(Number.isNaN(parseNumberInput("abc")));
  assert.ok(Number.isNaN(parseNumberInput("")));
  assert.ok(Number.isNaN(parseNumberInput("1e3")));
});

test("lineOf", () => {
  assert.equal(lineOf("a\nb\nc", 0), 1);
  assert.equal(lineOf("a\nb\nc", 4), 3);
});

test("古い書き方の検出：return_arr や MovelistFunc。新しい書き方（chooseMove がある）なら、そうでない", () => {
  assert.equal(isOldStyle("let eval_board = [[1]];\nreturn_arr = [[0, 0], []];"), true);
  assert.equal(isOldStyle("let movelist = MovelistFunc(board.copy(), turn);"), true);
  assert.equal(isOldStyle(template), false);
  assert.equal(isOldStyle("// return_arr は、もう使いません\nfunction chooseMove(game) { return bestMove(game.moves); }"), false);
  assert.equal(isOldStyle("function chooseMove(game) { /* MinMax */ return bestMove(game.moves); }"), false);
});

// ---- 点数の内訳 ----
// コードを動かして、手ごとの点数（game.moves の順）を取り出す
function evalsOf(code, p, seed) {
  const r = runAI({ kind: "code", code, board: p.board, turn: p.turn, seed });
  return r.scores ? r.scores.map((s) => s.score) : null;
}
const src = (code) => ({ type: "code", code });

test("内訳：テンプレートのAIの点数は、盤面の点＋係数×返す石の数に分けられる", () => {
  const rng = mulberry32(81);
  const code = template
    .replace("[1, 1, 1, 1, 1, 1],\n    [1, 1, 1, 1, 1, 1],", "[5, -3, 1, 1, 1, 1],\n    [2, 1, 1, 1, 1, 7],")
    .replace(FLIP, "const flipFactor = -2;");
  for (let i = 0; i < 40; i++) {
    const p = positionWithEmpties(rng, 3, 30);
    const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(code, p, i), source: src(code) });
    assert.ok(r.ok, r.message);
    for (const row of r.rows) {
      const sum = row.parts.reduce((a, q) => a + q.value, 0);
      assert.ok(Math.abs(row.total - sum) < 1e-9);
      assert.equal(row.parts[1].label, "返す石の数×係数");
    }
  }
});

test("内訳：サンプルAI1〜4（序中盤）も、仕組みと点数が合う", () => {
  const rng = mulberry32(82);
  for (const name of ["AI1", "AI2", "AI3", "AI4"]) {
    const code = SAMPLE_CODE[name];
    for (let i = 0; i < 25; i++) {
      const p = positionWithEmpties(rng, 14, 30); // AI4 の完全読み（11マス以下）の外
      const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(code, p, i), source: src(code) });
      assert.ok(r.ok, name + ": " + r.message);
    }
  }
});

test("内訳：開放度の項がある AI3 は、開放度×係数の欄も出る", () => {
  const rng = mulberry32(87);
  const code = SAMPLE_CODE.AI3;
  const p = positionWithEmpties(rng, 14, 30);
  const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(code, p, 1), source: src(code) });
  assert.ok(r.ok);
  assert.deepEqual(r.rows[0].parts.map((q) => q.label), ["盤面の点", "開放度×係数"]);
});

test("内訳：合計が合わないAI（式を変えた・乱数が入った・終盤の読み切り・サンプルAI5）は、理由つきで出さない", () => {
  const rng = mulberry32(83);
  const p = positionWithEmpties(rng, 12, 28);
  const odd = template.replace("flipFactor * move.flips", "flipFactor * move.flips * 3");
  let r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(odd, p, 1), source: src(odd) });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "mismatch");
  const noisy = template.replace("flipFactor * move.flips", "flipFactor * move.flips + Math.random() * 5");
  r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(noisy, p, 1), source: src(noisy) });
  assert.equal(r.ok, false);
  const late = positionWithEmpties(rng, 3, 8);
  r = deriveBreakdown({ board: late.board, turn: late.turn, evals: evalsOf(SAMPLE_CODE.AI4, late, 1), source: src(SAMPLE_CODE.AI4) });
  assert.equal(r.ok, false, "AI4 は空き11マス以下で読み切り");
  r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(SAMPLE_CODE.AI5, p, 1), source: src(SAMPLE_CODE.AI5) });
  assert.equal(r.ok, false);
  r = deriveBreakdown({ board: p.board, turn: p.turn, evals: null, source: src(template) });
  assert.equal(r.reason, "noeval");
});

test("内訳：授業の if の段階（空きマスの数で係数を 1 → 3 に切り替える）でも、実際に使われた係数で内訳が出る", () => {
  const rng = mulberry32(84);
  const hint = template.replace(FLIP, "let flipFactor = 1;").replace("function chooseMove(game) {", "function chooseMove(game) {\n    if (game.empties < 8) { flipFactor = 3; }");
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const p = positionWithEmpties(rng, 3, 20);
    const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(hint, p, i), source: src(hint) });
    assert.ok(r.ok, r.message);
    const empties = E.count(p.board)[2];
    const used = r.rows.map((row) => row.parts[1].value / E.flipsAt(p.board, row.idx, p.turn))[0];
    assert.equal(used, empties < 8 ? 3 : 1);
    seen.add(used);
  }
  assert.deepEqual([...seen].sort(), [1, 3], "両方の場合を確かめた");
});

test("内訳：評価表を if の中で書き換えるコードでも、実際に使われた表で内訳が出る。式の代入は、出さない", () => {
  const rng = mulberry32(86);
  const z = "[0,0,0,0,0,0]";
  const swapped = template.replace("const boardScore", "let boardScore").replace("function chooseMove(game) {", "function chooseMove(game) {\n    if (game.empties < 14) { boardScore = [" + [z, z, z, z, z, z].join(",") + "]; }");
  for (let i = 0; i < 20; i++) {
    const p = positionWithEmpties(rng, 8, 28);
    const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(swapped, p, i), source: src(swapped) });
    assert.ok(r.ok, r.message);
  }
  const expr = template.replace(FLIP, "let flipFactor = 1;\nflipFactor = flipFactor * 2;");
  const p = positionWithEmpties(rng, 8, 28);
  const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(expr, p, 1), source: src(expr) });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "unexpected");
});

test("コメントの中の古い表や係数は、数えない（複数あるとは見なさない）", () => {
  const z = "[0,0,0,0,0,0]";
  const commentedTable = "// boardScore = [" + [z, z, z, z, z, z].join(",") + "];\n" + template;
  const t = findEvalBoard(commentedTable);
  assert.ok(t.ok, JSON.stringify(t));
  assert.deepEqual(t.matrix[0], [1, 1, 1, 1, 1, 1]);
  const commentedHint = template.replace(FLIP, "const flipFactor = 1;\n//  空きが少ないときは flipFactor = 3; にする\n/* flipFactor = 5; */");
  const f = findNumberVar(commentedHint, "flipFactor");
  assert.ok(f.ok, JSON.stringify(f));
  assert.equal(f.value, 1);
  const inString = template.replace(FLIP, "const flipFactor = 1;\nconst msg = 'flipFactor = 9';");
  assert.ok(findNumberVar(inString, "flipFactor").ok);
  const out = applyChanges(commentedTable, [{ from: t.cells[0].from, to: t.cells[0].to, value: 42 }]);
  assert.equal(findEvalBoard(out).matrix[0][0], 42);
});

test("ひとこと：外れた1手に引きずられず、測った割合だけを言う", () => {
  const mk = (b, f) => ({ idx: 0, total: b + f, parts: [{ key: "board", label: "盤面の点", value: b }, { key: "flips", label: "返す石の数×係数", value: f }] });
  const rows = [mk(30, 0), mk(0, 6), mk(0, -6), mk(0, 4), mk(0, -4), mk(0, 2)];
  const result = { ok: true, rows, spread: null };
  const spread = {};
  for (const key of ["board", "flips"]) {
    const vs = rows.map((r) => r.parts.find((p) => p.key === key).value);
    const mean = vs.reduce((a, b) => a + b, 0) / vs.length;
    spread[key] = vs.reduce((a, v) => a + Math.abs(v - mean), 0) / vs.length;
  }
  result.spread = spread;
  const h = dominantHint(result);
  if (h) assert.doesNotMatch(h, /決まっ/);
});

test("内訳：ひとこと（ほとんど1つの項目で手が決まっているとき）", () => {
  const rng = mulberry32(85);
  const code = template.replace(FLIP, "const flipFactor = -50;");
  let hinted = 0;
  for (let i = 0; i < 20; i++) {
    const p = positionWithEmpties(rng, 10, 26);
    const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(code, p, i), source: src(code) });
    assert.ok(r.ok);
    const h = dominantHint(r);
    if (h) {
      hinted++;
      assert.match(h, /返す石の数×係数/);
    }
  }
  assert.ok(hinted > 10, "ひとことが出た局面: " + hinted);
});

test("対称な位置：角は4つ、辺は8つ、中央は4つ。どれも自分を含む", () => {
  assert.deepEqual(symmetricIndices(0), [0, 5, 30, 35]);
  assert.equal(symmetricIndices(1).length, 8); // B1
  assert.deepEqual(symmetricIndices(1), [1, 4, 6, 11, 24, 29, 31, 34]);
  assert.equal(symmetricIndices(14).length, 4); // C3
  for (let i = 0; i < 36; i++) assert.ok(symmetricIndices(i).includes(i));
  for (let i = 0; i < 36; i++) for (const j of symmetricIndices(i)) assert.deepEqual(symmetricIndices(j), symmetricIndices(i));
});

test("ヒートマップの色：0は紙の色、プラスは緑、マイナスはローズ、絶対値が大きいほど濃い", () => {
  assert.equal(cellColor(0, 10), "var(--paper)");
  assert.match(cellColor(5, 10), /110, 154, 124/);
  assert.match(cellColor(-5, 10), /215, 122, 149/);
  const alpha = (c) => Number(/, ([\d.]+)\)$/.exec(c)[1]);
  assert.ok(alpha(cellColor(10, 10)) > alpha(cellColor(2, 10)));
  assert.equal(cellColor(NaN, 10), "var(--paper)");
});

test("構文エラーの説明：全角の文字があれば、その行を教える（コメントの中の全角は無視）", () => {
  const code = "let a = 1; // コメントの全角\n\nlet b = ２;\n";
  let err;
  try { new Function(code); } catch (e) { err = e; }
  const d = describeError(err, code);
  assert.equal(d.kind, "syntax");
  assert.match(d.message, /3行目に、全角の「２」/);
  const d2 = describeError(err);
  assert.doesNotMatch(d2.message, /行目に、全角/);
});

test("SCORE_LINE が、テンプレートに、そのまま書いてある（このテストの置き換えの前提）", () => {
  assert.ok(template.includes(SCORE_LINE));
});
