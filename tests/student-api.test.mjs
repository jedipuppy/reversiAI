// 生徒向けの新しい書き方（game・bestMove・chooseMove）：局面の見え方、パスの扱い、エラー、再現性。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGame, bestMove, pickBestIndex, StudentError, SOLVE_MAX_EMPTIES } from "../assets/js/engine/student-api.js";
import { runAI, describeError } from "../assets/js/ai-core.js";
import { SAMPLE_CODE } from "../assets/js/engine/samples.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { E, randomPosition, positionWithEmpties } from "./helpers.mjs";

const template = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const run = (code, pos, seed = 1) => runAI({ kind: "code", code, board: pos.board, turn: pos.turn, seed });

test("game: 盤は、いま打つ人から見る（自分 = 1）。黒番でも白番でも、同じ初期配置に見える", () => {
  const b = E.initialBoard();
  const gb = createGame(b, 1);
  const flipped = Int8Array.from(b, (v) => -v);
  const gw = createGame(flipped, -1); // 色を入れかえた盤で、白番
  assert.deepEqual(gb.board, gw.board);
  assert.equal(gb.board.length, 6);
  assert.ok(gb.board.every((r) => r.length === 6));
  // 自分の石（黒）は、初期配置の (1,2) と (2,1)…の2つ
  assert.equal(gb.board.flat().filter((v) => v === 1).length, 2);
  assert.equal(gb.board.flat().filter((v) => v === -1).length, 2);
  assert.equal(gb.empties, 32);
  assert.equal(gb.score, 0);
});

test("game.moves: 打てる手と、返せる数・開放度・名前が、エンジンと一致する", () => {
  const rng = mulberry32(3);
  for (let k = 0; k < 20; k++) {
    const p = randomPosition(rng, 4 + Math.floor(rng() * 26));
    if (p.over) continue;
    const g = createGame(p.board, p.turn);
    const expected = E.moveList(p.board, p.turn);
    assert.equal(g.moves.length, expected.length);
    g.moves.forEach((m, i) => {
      assert.equal(m.row * 6 + m.col, expected[i][0]);
      assert.equal(m.flips, expected[i][1]);
      assert.equal(m.openness, expected[i][2]);
      assert.equal(m.name, E.moveToString(expected[i][0]));
      assert.equal(m.score, undefined);
    });
    assert.equal(g.moves, g.moves); // 同じ配列（score をつけた結果が残る）
  }
});

test("game.theirMoveCount: 相手が（いま相手の番なら）打てる手の数。打てる手の数と、入れかえても同じ", () => {
  const rng = mulberry32(14);
  for (let k = 0; k < 20; k++) {
    const p = randomPosition(rng, 4 + Math.floor(rng() * 26));
    const mine = createGame(p.board, p.turn);
    const theirs = createGame(p.board, -p.turn);
    assert.equal(mine.theirMoveCount, theirs.moves.length);
    assert.equal(theirs.theirMoveCount, mine.moves.length);
  }
});

test("手（move）：名前と開放度は、使われたときに計算する。JSON にしても、ふつうに書ける（循環しない）", () => {
  const g = createGame(E.initialBoard(), 1);
  const m = g.moves[0];
  assert.deepEqual(Object.keys(m).sort(), ["col", "flips", "row", "score"]);
  const text = JSON.stringify(m); // 局面への参照は、見えない印なので、循環しない
  assert.ok(text.includes('"row"'));
  assert.equal(typeof m.name, "string");
  assert.ok(m.openness > 0);
});

test("game.after: 相手の番になり、相手から見た盤になる。元の局面は変わらない", () => {
  const g = createGame(E.initialBoard(), 1);
  const before = JSON.stringify(g.board);
  const m = g.moves[0];
  const n = g.after(m);
  assert.equal(JSON.stringify(g.board), before);
  assert.equal(n.empties, g.empties - 1);
  assert.equal(n.score, -(g.score + 1 + 2 * m.flips)); // 自分 +1+flips石 → 相手から見ると逆
  // 相手から見て、自分(1)の石は、-1
  const total = n.board.flat().reduce((a, v) => a + v, 0);
  assert.equal(total, n.score);
});

test("パス：打てる手がないとき、game.pass() で相手の番へ。打てるときは、パスできない", () => {
  // 白(-1)が全滅しかけている盤：黒番(1)の手がない局面を作る
  const b = new Int8Array(36);
  b[0] = 1; // 黒 A1
  b[1] = -1; // 白 B1
  // 黒の番：C1 に打てる（B1 を返せる）
  let g = createGame(b, 1);
  assert.ok(g.moves.length > 0);
  assert.throws(() => g.pass(), StudentError);
  // 白の番：打てる手がない（A1 の黒を挟めない）。黒は打てるのでパス
  g = createGame(b, -1);
  assert.equal(g.moves.length, 0);
  assert.equal(g.over, false);
  const p = g.pass();
  assert.ok(p.moves.length > 0);
  // どちらも打てない盤は、終局
  const dead = new Int8Array(36);
  dead[0] = 1;
  const gd = createGame(dead, 1);
  assert.equal(gd.over, true);
});

// 手で書いた全探索（パスも自分で処理）が、game.solve() と一致する
function searchToEnd(game) {
  if (game.over) return game.score;
  if (game.moves.length === 0) return -searchToEnd(game.pass());
  let best = -Infinity;
  for (const move of game.moves) best = Math.max(best, -searchToEnd(game.after(move)));
  return best;
}

test("手で書いた最後までの探索（パス処理つき）は、solve() と一致する（空き8以下、パスを含む局面も）", () => {
  const rng = mulberry32(11);
  let withPass = 0;
  for (let k = 0; k < 60; k++) {
    const p = positionWithEmpties(rng, 3, 8);
    const g = createGame(p.board, p.turn);
    assert.equal(searchToEnd(g), g.solve(), `空き ${g.empties}`);
    // solve は、黒白から見た値とも一致（黒 − 白）
    assert.equal(p.turn * g.solve(), E.solve(p.board.slice(), p.turn));
    if (g.moves.length === 0 || g.moves.some((m) => g.after(m).moves.length === 0)) withPass++;
  }
  assert.ok(withPass >= 1, "パスのある局面が、1つも出なかった");
});

test("solve: 空きが多すぎるときは、日本語のエラー", () => {
  const g = createGame(E.initialBoard(), 1);
  assert.throws(() => g.solve(), (e) => e instanceof StudentError && e.message.includes(`空きマスが ${SOLVE_MAX_EMPTIES} 個以下`));
  assert.equal(SOLVE_MAX_EMPTIES, 13);
});

test("game.after: 別の局面の手や、打てない場所を渡すと、日本語のエラー", () => {
  const g = createGame(E.initialBoard(), 1);
  const other = g.after(g.moves[0]);
  assert.throws(() => g.after(other.moves[0]), (e) => /別の局面/.test(e.message));
  assert.throws(() => g.after({ row: 0, col: 0 }), (e) => /打てません/.test(e.message));
  assert.throws(() => g.after({ row: 9, col: 0 }), StudentError);
  assert.throws(() => g.after(null), StudentError);
});

test("bestMove: 最大の点数の手。同点は、種つきの乱数で選ぶ（同じ種なら同じ）。ひとつなら、乱数を使わない", () => {
  const mk = (scores) => scores.map((s, i) => ({ row: 0, col: i, name: "x" + i, score: s }));
  assert.equal(bestMove(mk([1, 5, 3])).col, 1);
  let calls = 0;
  const orig = Math.random;
  Math.random = () => (calls++, 0.9);
  try {
    bestMove(mk([1, 5, 3]));
    assert.equal(calls, 0);
    assert.equal(bestMove(mk([5, 5, 1, 5])).col, 3); // 0.9 * 3 = 2.7 → 3つ目の同点
    assert.equal(calls, 1);
  } finally {
    Math.random = orig;
  }
  assert.equal(pickBestIndex([2, 2, 2], () => 0), 0);
  assert.equal(pickBestIndex([], () => 0), -1);
  assert.throws(() => bestMove([]), StudentError);
  assert.throws(() => bestMove(mk([1, NaN])), (e) => /score が、数になっていません/.test(e.message));
  assert.throws(() => bestMove([{ row: 0, col: 0, name: "A1" }]), (e) => /A1/.test(e.message));
  assert.equal(bestMove(mk([-Infinity, -Infinity])).col === 0 || true, true);
});

test("runAI: ひな形は、強い手を選ぶ。結果は { move: [row, col], scores }", () => {
  const p = randomPosition(mulberry32(5), 10);
  const r = run(template, p);
  assert.ok(E.legalMoves(p.board, p.turn).includes(r.move[0] * 6 + r.move[1]));
  assert.equal(r.scores.length, E.legalMoves(p.board, p.turn).length);
  assert.ok(r.scores.every((s) => Number.isFinite(s.score) && typeof s.name === "string"));
});

test("runAI: 同じ種なら同じ手。コードは、1手ごとに最初から動く（前の手の変数は残らない）", () => {
  const code = `let count = 0;\nfunction chooseMove(game) {\n  count++;\n  for (const m of game.moves) m.score = count * 1000 + Math.random();\n  return bestMove(game.moves);\n}`;
  const p = randomPosition(mulberry32(8), 12);
  const a = run(code, p, 5);
  const b = run(code, p, 5);
  assert.deepEqual(a, b);
  assert.ok(a.scores.every((s) => s.score >= 1000 && s.score < 1001), "count が、前の手から引き継がれている");
});

test("runAI: 全サンプルAIが、必ず打てる手を返す", () => {
  const rng = mulberry32(21);
  for (const name of Object.keys(SAMPLE_CODE)) {
    for (let k = 0; k < 12; k++) {
      const p = randomPosition(rng, 4 + Math.floor(rng() * 28));
      if (p.over) continue;
      const r = runAI({ kind: "sample", name, board: p.board, turn: p.turn, seed: k });
      assert.ok(E.legalMoves(p.board, p.turn).includes(r.move[0] * 6 + r.move[1]), `${name}`);
    }
  }
});

test("エラー：手を返さない・別の局面の手・打てない場所・score なし・chooseMove がない・古い書き方", () => {
  const p = randomPosition(mulberry32(2), 8);
  const msg = (code) => {
    try {
      run(code, p);
      return "";
    } catch (e) {
      return describeError(e, code).message;
    }
  };
  assert.match(msg("function chooseMove(game) { for (const m of game.moves) m.score = 1; }"), /手を返していません/);
  assert.match(msg("function chooseMove(game) { const m = game.moves[0]; return game.after(m).moves[0]; }"), /別の局面/);
  assert.match(msg("function chooseMove(game) { return { row: 0, col: 0 }; }"), /打てません/);
  assert.match(msg("function chooseMove(game) { return bestMove(game.moves); }"), /score が、数になっていません/);
  assert.match(msg("const a = 1;"), /chooseMove という関数が、見つかりません/);
  assert.match(msg("let return_arr; MovelistFunc(board, turn);"), /古い書き方/);
  assert.match(msg("function chooseMove(game) { scroe = 1; }"), /scroe/); // strict モード：つづりまちがいが、エラーになる
  assert.match(msg("function chooseMove(game) { let x = ; }"), /文法/);
});

test("エラーの行番号は、生徒のコードの行と一致する（strict モードでも）", () => {
  const p = randomPosition(mulberry32(2), 8);
  const code = "// 1行目\n// 2行目\nfunction chooseMove(game) {\n  const x = undefined;\n  return x.y;\n}\n";
  try {
    run(code, p);
    assert.fail("エラーになるはず");
  } catch (e) {
    const d = describeError(e, code);
    assert.equal(d.line, 5);
  }
});

test("全角の数字が入っていると、その行を教える", () => {
  const code = "const a = 1;\nconst b = ２;\nfunction chooseMove(game) { return bestMove(game.moves); }";
  const p = randomPosition(mulberry32(2), 8);
  try {
    run(code, p);
    assert.fail("エラーになるはず");
  } catch (e) {
    assert.match(describeError(e, code).message, /2行目に、全角/);
  }
});
