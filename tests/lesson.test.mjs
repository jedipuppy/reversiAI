// 授業用のパネルの、画面に依存しない部分：コードの読み取り・書き換え、点数の内訳。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { E, positionWithEmpties, randomPosition, nested } from "./helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { runAI } from "../assets/js/ai-core.js";
import {
  findEvalBoard, findNumberVar, findFullWidth, parseNumberInput, applyChanges, lineOf,
} from "../assets/js/lesson/code-parse.js";
import { deriveBreakdown, dominantHint } from "../assets/js/lesson/breakdown.js";
import { symmetricIndices, cellColor } from "../assets/js/lesson/heatmap.js";
import { describeError } from "../assets/js/ai-core.js";

const template = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8");

test("テンプレートの評価表と係数を読み取れる（// のコメントが [ の直後にあっても）", () => {
  const t = findEvalBoard(template);
  assert.ok(t.ok);
  assert.equal(t.cells.length, 36);
  assert.deepEqual(t.matrix[0], [1, 1, 1, 1, 1, 1]);
  const f = findNumberVar(template, "Factor_NumOfDiscs");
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
  assert.ok(out.includes("//盤面のそれぞれの位置の価値を設定"));
});

test("授業のヒント（numSpace で係数を変える if 文）がある版：評価表は読めるが、係数は複数回代入されるので multiple", () => {
  const hint = template.replace(
    "let Factor_NumOfDiscs = 1;",
    "let Factor_NumOfDiscs = 1;\n[numBlack, numWhite, numSpace] = CountStone(board.copy());\nif (numSpace < 8) { Factor_NumOfDiscs = 3; }"
  );
  assert.ok(findEvalBoard(hint).ok);
  const f = findNumberVar(hint, "Factor_NumOfDiscs");
  assert.equal(f.ok, false);
  assert.equal(f.reason, "multiple");
});

test("評価表を if の中で書き換える版は、読み取り専用（multiple）", () => {
  const z = "[0,0,0,0,0,0]";
  const two = template + "\nif (numSpace < 8) { eval_board = [" + [z, z, z, z, z, z].join(",") + "]; }\n";
  const r = findEvalBoard(two);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "multiple");
});

test("AI/AIsample3.js（配列の中に全角の空白 U+3000 がある）も読める", () => {
  const code = readFileSync(new URL("../AI/AIsample3.js", import.meta.url), "utf8");
  assert.ok(code.includes("　"));
  const t = findEvalBoard(code);
  assert.ok(t.ok, JSON.stringify(t));
  assert.equal(t.matrix[0][0], 100);
  assert.equal(t.matrix[1][1], -50);
});

test("読み取れないとき：理由を返す（5行、数字以外、全角の数字、かっこ）", () => {
  const mk = (body) => "let eval_board = [" + body + "];";
  const row = "[1,1,1,1,1,1]";
  assert.equal(findEvalBoard(mk([row, row, row, row, row].join(","))).reason, "shape");
  assert.equal(findEvalBoard(mk([row, row, row, row, row, "[1,1,1,1,1,x]"].join(","))).reason, "unexpected");
  const fw = findEvalBoard(mk([row, row, row, row, row, "[1,1,１,1,1,1]"].join(",")));
  assert.equal(fw.reason, "fullwidth");
  assert.equal(fw.line, 1);
  assert.equal(findEvalBoard("let eval_board = [[1,2").reason, "unterminated");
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

// ---- 点数の内訳 ----
function evalsOf(source, p, seed) {
  const req = source.type === "sample"
    ? { kind: "sample", name: source.name, board: nested(p.board), turn: p.turn, seed }
    : { kind: "code", code: source.code, board: nested(p.board), turn: p.turn, seed };
  return runAI(req).evals;
}

test("内訳：テンプレートのAIの評価値は、盤面の点＋係数×返す石の数に分けられる", () => {
  const rng = mulberry32(81);
  const code = template
    .replace("[1, 1, 1, 1, 1, 1],\n    [1, 1, 1, 1, 1, 1],", "[5, -3, 1, 1, 1, 1],\n    [2, 1, 1, 1, 1, 7],")
    .replace("let Factor_NumOfDiscs = 1;", "let Factor_NumOfDiscs = -2;");
  for (let i = 0; i < 40; i++) {
    const p = positionWithEmpties(rng, 3, 30);
    const source = { type: "code", code };
    const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(source, p, i), source });
    assert.ok(r.ok, r.message);
    for (const row of r.rows) {
      const sum = row.parts.reduce((a, q) => a + q.value, 0);
      assert.ok(row.total - sum >= -1e-9 && row.total - sum < 0.1 + 1e-9);
      assert.equal(row.parts[1].label, "返す石の数×係数");
    }
  }
});

test("内訳：サンプルAI1〜4（序中盤）も、仕組みと評価値が合う", () => {
  const rng = mulberry32(82);
  for (const name of ["AI1", "AI2", "AI3", "AI4"]) {
    for (let i = 0; i < 25; i++) {
      const p = positionWithEmpties(rng, 14, 30); // AI4 の完全読み（11マス以下）の外
      const source = { type: "sample", name };
      const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(source, p, i), source });
      assert.ok(r.ok, name + ": " + r.message);
    }
  }
});

test("内訳：合計が合わないAI（式を変えた・乱数が大きい・終盤の完全読み・サンプルAI5）は、理由つきで出さない", () => {
  const rng = mulberry32(83);
  const p = positionWithEmpties(rng, 12, 28);
  const odd = template.replace("Factor_NumOfDiscs * movelist[i][2] +", "Factor_NumOfDiscs * movelist[i][2] * 3 +");
  let r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf({ type: "code", code: odd }, p, 1), source: { type: "code", code: odd } });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "mismatch");
  const noisy = template.replace("Math.random() * 0.1", "Math.random() * 5");
  r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf({ type: "code", code: noisy }, p, 1), source: { type: "code", code: noisy } });
  assert.equal(r.ok, false);
  const late = positionWithEmpties(rng, 3, 8);
  r = deriveBreakdown({ board: late.board, turn: late.turn, evals: evalsOf({ type: "sample", name: "AI4" }, late, 1), source: { type: "sample", name: "AI4" } });
  assert.equal(r.ok, false, "AI4 は空き11マス以下で完全読み");
  r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf({ type: "sample", name: "AI5" }, p, 1), source: { type: "sample", name: "AI5" } });
  assert.equal(r.ok, false);
  r = deriveBreakdown({ board: p.board, turn: p.turn, evals: null, source: { type: "code", code: template } });
  assert.equal(r.reason, "noeval");
});

test("内訳：if で係数を切り替えているコードは、出さない（multiple）", () => {
  const rng = mulberry32(84);
  const p = positionWithEmpties(rng, 12, 28);
  const hint = template.replace("let Factor_NumOfDiscs = 1;", "let Factor_NumOfDiscs = 1;\nif (turn == 1) { Factor_NumOfDiscs = 3; }");
  const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf({ type: "code", code: hint }, p, 1), source: { type: "code", code: hint } });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "multiple");
});

test("内訳：ひとこと（ほとんど1つの項目で手が決まっているとき）", () => {
  const rng = mulberry32(85);
  const code = template.replace("let Factor_NumOfDiscs = 1;", "let Factor_NumOfDiscs = -50;");
  let hinted = 0;
  for (let i = 0; i < 20; i++) {
    const p = positionWithEmpties(rng, 10, 26);
    const source = { type: "code", code };
    const r = deriveBreakdown({ board: p.board, turn: p.turn, evals: evalsOf(source, p, i), source });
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
  // 対称の関係は、どこから始めても同じ集まりになる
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
