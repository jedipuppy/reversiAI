// 互換性：今の教材（assets/js/othello-AI.js）、AI/*.js、授業で教えている書き方が、そのまま動く。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { E, positionWithEmpties, randomPosition, nested } from "./helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { MovelistFunc } from "../assets/js/engine/legacy.js";
import { runAI, describeError } from "../assets/js/ai-core.js";

const template = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8");

function run(code, p, seed = 1) {
  return runAI({ kind: "code", code, board: nested(p.board), turn: p.turn, seed });
}
function assertValid(res, p, label) {
  assert.ok(res.move, `${label}: 手が返っていない`);
  const legal = MovelistFunc(nested(p.board), p.turn);
  assert.ok(legal.some(([x, y]) => x === res.move[0] && y === res.move[1]), `${label}: 打てない場所`);
  assert.ok(res.evals && res.evals.length === legal.length, `${label}: 評価値の数が合わない`);
}

test("教材のテンプレート（othello-AI.js）が、そのまま動く", () => {
  const rng = mulberry32(51);
  for (let i = 0; i < 40; i++) {
    const p = positionWithEmpties(rng, 1, 30);
    assertValid(run(template, p, i), p, "template");
  }
});

test("テンプレートの『発展的なヒント』（宣言なしの変数に分割代入）が、そのまま動く", () => {
  const code = template.replace(
    "let Factor_NumOfDiscs = 1;",
    "let Factor_NumOfDiscs = 1;\n[numBlack, numWhite, numSpace] = CountStone(board.copy());\nif (numSpace < 8) { Factor_NumOfDiscs = 3; }"
  );
  assert.notEqual(code, template);
  const rng = mulberry32(52);
  for (let i = 0; i < 20; i++) {
    const p = positionWithEmpties(rng, 1, 20);
    assertValid(run(code, p, i), p, "hint");
  }
});

test("AI/*.js（登録されたAIの形式）が、そのまま動く", () => {
  const dir = new URL("../AI/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".js"));
  assert.ok(files.length >= 7, "AI/ のファイルが見つからない");
  const rng = mulberry32(53);
  for (const f of files) {
    const code = readFileSync(new URL(f, dir), "utf8");
    const othello_AI = {};
    new Function("othello_AI", code)(othello_AI);
    const names = Object.keys(othello_AI);
    assert.equal(names.length, 1, f);
    for (let i = 0; i < 12; i++) {
      const p = positionWithEmpties(rng, 2, 28);
      const out = othello_AI[names[0]](nested(p.board), p.turn);
      const legal = MovelistFunc(nested(p.board), p.turn);
      assert.ok(legal.some(([x, y]) => x === out[0][0] && y === out[0][1]), `${f}: 打てない場所`);
      assert.equal(out[1].length, legal.length, `${f}: 評価値の数`);
    }
  }
});

test("書き方のいろいろ：宣言なしの変数、行末のコメント、直接 return、トップレベルの let return_arr", () => {
  const p = randomPosition(mulberry32(54), 8);
  const legal = MovelistFunc(nested(p.board), p.turn);
  const first = [legal[0][0], legal[0][1]];
  // 宣言なしの変数（strict モードだとエラーになる書き方）
  assert.deepEqual(run("x = 5; return_arr = [[" + first + "], [x]]; // 最後がコメント", p).move, first);
  // 直接 return
  assert.deepEqual(run("return [[" + first + "], [1]];", p).move, first);
  // トップレベルの let / const は、昔の eval と同じで、このコードの中だけで有効
  assert.deepEqual(run("let a = 1; const b = 2; return_arr = [[" + first + "], [a + b]];", p).evals, [3]);
  // 何も返さなければ move は null（呼び出し側がランダムな手に切り替える）
  assert.equal(run("let a = 1;", p).move, null);
  // board.copy() が使える。コピーを書き換えても、渡した盤は変わらない
  const code = "let b2 = board.copy(); b2[0][0] = 9; return_arr = [[" + first + "], [board[0][0]]];";
  assert.deepEqual(run(code, p).evals, [0]);
});

test("同じ種（seed）なら、乱数を使うAIも同じ結果になる", () => {
  const p = randomPosition(mulberry32(55), 10);
  const a = run(template, p, 777);
  const b = run(template, p, 777);
  const c = run(template, p, 778);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.evals, c.evals);
});

test("エラーの説明：文法のまちがい、存在しない名前、行番号", () => {
  const p = randomPosition(mulberry32(56), 8);
  let err;
  try {
    run("let a = [1, 2,, ;", p);
  } catch (e) {
    err = e;
  }
  assert.ok(err, "文法エラーが出るはず");
  const d1 = describeError(err);
  assert.equal(d1.kind, "syntax");
  assert.match(d1.message, /文法/);

  try {
    run("let a = 1;\nlet b = 2;\nfoo(a, b);", p);
  } catch (e) {
    err = e;
  }
  const d2 = describeError(err);
  assert.equal(d2.kind, "exception");
  assert.match(d2.message, /foo/);
  assert.equal(d2.line, 3, "エラーのあった行（3行目）が分かる");

  // 全角の数字や記号（よくある入力ミス）
  try {
    run("let a = １;", p);
  } catch (e) {
    err = e;
  }
  assert.equal(describeError(err).kind, "syntax");
});

test("サンプルAI（kind: sample）も runAI から呼べる。存在しない名前は説明つきのエラー", () => {
  const p = randomPosition(mulberry32(57), 12);
  for (const name of ["AI1", "AI2", "AI3", "AI4", "AI5"]) {
    const res = runAI({ kind: "sample", name, board: nested(p.board), turn: p.turn, seed: 3 });
    assertValid(res, p, name);
  }
  assert.throws(() => runAI({ kind: "sample", name: "AI99", board: nested(p.board), turn: p.turn }), /サンプルAI/);
});

test("AIが盤を書き換えても、呼び出し側の盤は変わらない（盤は複製して渡す前提）", () => {
  const p = randomPosition(mulberry32(58), 6);
  const board = nested(p.board);
  const snapshot = JSON.stringify(board);
  runAI({ kind: "code", code: "board[2][2] = 5; return_arr = null;", board: JSON.parse(snapshot), turn: p.turn });
  assert.equal(JSON.stringify(board), snapshot);
  assert.equal(E.count(p.board)[2] >= 0, true);
});
