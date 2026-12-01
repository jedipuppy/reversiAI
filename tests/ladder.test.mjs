// 授業で使うサンプルAI（AI1〜AI6）が、強さの順に並んでいること。
// 同じ種で先後を入れ替えて戦うので、結果は毎回同じ。サンプルAIを変えたときの確認用。
import test from "node:test";
import assert from "node:assert/strict";
import { E } from "./helpers.mjs";
import { runAI } from "../assets/js/ai-core.js";
import { mulberry32 } from "../assets/js/engine/prng.js";

function play(black, white, seed, opening) {
  const board = E.initialBoard();
  let turn = 1;
  for (const idx of opening) {
    E.applyMove(board, idx, turn);
    turn = E.nextTurn(board, turn).turn;
  }
  for (;;) {
    const name = turn === 1 ? black : white;
    const r = runAI({ kind: "sample", name, board, turn, seed: seed * 100 + E.count(board)[2] });
    E.applyMove(board, r.move[0] * 6 + r.move[1], turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return E.diff(board);
    turn = nt.turn;
  }
}

function opening(seed) {
  const rng = mulberry32(seed);
  const board = E.initialBoard();
  let turn = 1;
  const moves = [];
  for (let i = 0; i < 4; i++) {
    const legal = E.legalMoves(board, turn);
    const idx = legal[Math.floor(rng() * legal.length)];
    moves.push(idx);
    E.applyMove(board, idx, turn);
    turn = E.nextTurn(board, turn).turn;
  }
  return moves;
}

// upper が lower に勝つ割合（先後を入れ替えて、それぞれ games 局）
function winRate(upper, lower, games) {
  let s = 0;
  for (let g = 0; g < games; g++) {
    const op = opening(7000 + g);
    const d1 = play(upper, lower, 9000 + g, op); // upper が黒
    s += d1 > 0 ? 1 : d1 === 0 ? 0.5 : 0;
    const d2 = play(lower, upper, 9500 + g, op); // upper が白
    s += d2 < 0 ? 1 : d2 === 0 ? 0.5 : 0;
  }
  return s / (2 * games);
}

test("隣り合うサンプルAIは、番号が大きいほうが強い（得点の割合 0.58 以上）", (t) => {
  for (const [lo, hi] of [["AI1", "AI2"], ["AI2", "AI3"], ["AI3", "AI4"], ["AI4", "AI5"], ["AI5", "AI6"]]) {
    const r = winRate(hi, lo, 60);
    t.diagnostic(`${hi} が ${lo} に勝つ割合: ${r.toFixed(2)}`);
    assert.ok(r >= 0.58, `${hi} が ${lo} に勝つ割合が ${r.toFixed(2)}（0.58 未満）`);
  }
});

test("上のサンプルは、2つ以上下のサンプルに、大きく勝つ", () => {
  for (const [hi, lo] of [["AI5", "AI3"], ["AI5", "AI2"], ["AI6", "AI4"], ["AI6", "AI3"]]) assert.ok(winRate(hi, lo, 20) >= 0.7, `${hi} が ${lo} に勝つ割合が低い`);
});
