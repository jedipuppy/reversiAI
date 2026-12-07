// 速くした探索の試験：完全読み（空きマス表・偶奇・PVS・置換表）と、NN の速い読み（searchMoveNet）。
// どちらも、「速くする前と、同じ答え」であることを確かめる（遅いけれど、素朴な読みと比べる）。
import test from "node:test";
import assert from "node:assert/strict";
import { engineFor } from "../assets/js/engine/engine.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { createNet, netFromJSON, valueOf, searchMove, searchMoveNet } from "../assets/js/ml/mlp.js";
import M8 from "../assets/models/nn-8-v1.js";

// 空きが emptiesMax 以下になるまで、ランダムに打った局面。{ board, turn }（パスを含む局面も出る）
function randomPosition(E, rng, emptiesMax) {
  for (;;) {
    const board = E.initialBoard();
    let turn = 1;
    for (;;) {
      if (E.count(board)[2] <= emptiesMax) return { board, turn };
      const legal = E.legalMoves(board, turn);
      E.applyMove(board, legal[Math.floor(rng() * legal.length)], turn);
      const nt = E.nextTurn(board, turn);
      if (nt.over) break;
      turn = nt.turn;
    }
  }
}

// 素朴な完全読み（枝刈りだけ。（黒−白）を返す）
function solveRef(E, board, color, passed = false) {
  const moves = E.legalMoves(board, color);
  if (moves.length === 0) {
    if (passed || !E.hasMove(board, -color)) return E.diff(board);
    return solveRef(E, board, -color, true);
  }
  let best = color === 1 ? -Infinity : Infinity;
  for (const m of moves) {
    const b = board.slice();
    E.applyMove(b, m, color);
    const v = solveRef(E, b, -color, false);
    best = color === 1 ? Math.max(best, v) : Math.min(best, v);
  }
  return best;
}

for (const [size, maxEmpties, count] of [[6, 11, 40], [8, 10, 40]]) {
  test(`完全読み（${size}×${size}）：素朴な読みと同じ値。窓の外は上限・下限、窓の中は正確な値。盤を書き換えない`, () => {
    const E = engineFor(size);
    const rng = mulberry32(100 + size);
    for (let k = 0; k < count; k++) {
      const p = randomPosition(E, rng, 4 + Math.floor(rng() * (maxEmpties - 3)));
      const before = p.board.slice();
      for (const color of [1, -1]) {
        const ref = solveRef(E, p.board.slice(), color);
        assert.equal(E.solve(p.board, color), ref, `空き ${E.count(p.board)[2]}`);
        for (let t = 0; t < 3; t++) {
          const a = Math.floor(rng() * 20) - 10;
          const b = a + 1 + Math.floor(rng() * 12);
          const v = E.solve(p.board, color, a, b);
          if (v <= a) assert.ok(ref <= v, `fail-low: 真の値 ${ref}、答え ${v}、窓 ${a}〜${b}`);
          else if (v >= b) assert.ok(ref >= v, `fail-high: 真の値 ${ref}、答え ${v}、窓 ${a}〜${b}`);
          else assert.equal(v, ref);
        }
      }
      assert.deepEqual(p.board, before, "solve が盤を書き換えた");
    }
  });
}

test("完全読み：置換表は、読みをまたいで残る。順番を変えても、同じ値（8×8、空き 12〜14）", () => {
  const E = engineFor(8);
  const rng = mulberry32(31);
  const ps = Array.from({ length: 8 }, () => randomPosition(E, rng, 12 + Math.floor(rng() * 3)));
  const first = ps.map((p) => E.solve(p.board, p.turn));
  const reversed = ps.map((p) => p).reverse().map((p) => E.solve(p.board, p.turn)).reverse();
  assert.deepEqual(reversed, first);
  // 窓つきで先に読んでから、窓なしで読んでも、同じ（窓つきで覚えた上限・下限が、窓なしの答えを狂わせない）
  for (const p of ps) {
    E.solve(p.board, p.turn, -2, 2);
    E.solve(p.board, -p.turn, 0, 4);
  }
  assert.deepEqual(ps.map((p) => E.solve(p.board, p.turn)), first);
});

test("完全読み：終局・空きなし・空き1つ（両方打てない）の局面", () => {
  const E = engineFor(8);
  const full = new Int8Array(64).fill(1);
  full[0] = -1;
  assert.equal(E.solve(full, 1), 62);
  assert.equal(E.solve(full, -1), 62);
  // 空き1つで、どちらも打てない（石が1色だけ）
  const b = new Int8Array(64).fill(1);
  b[27] = 0;
  assert.equal(E.solve(b, 1), 63);
  assert.equal(E.solve(b, -1), 63);
});

test("NN の速い読み（searchMoveNet）は、searchMove と同じ手（6×6・8×8、深さ1〜4、パスのある局面も）", () => {
  const nets = [
    [6, createNet(16, 8, mulberry32(3), 0, 6)],
    [8, createNet(24, 12, mulberry32(4), 0, 8)],
    [8, netFromJSON(M8.net)],
  ];
  for (const [size, net] of nets) {
    const E = engineFor(size);
    const rng = mulberry32(50 + size);
    let checked = 0;
    for (let k = 0; k < 40; k++) {
      const p = randomPosition(E, rng, 2 + Math.floor(rng() * (size * size - 8)));
      if (!E.hasMove(p.board, p.turn)) continue;
      for (const depth of [1, 2, 3, 4]) {
        const want = searchMove((b, t) => valueOf(net, b, t), p.board, p.turn, depth);
        assert.equal(searchMoveNet(net, p.board, p.turn, depth), want, `${size}×${size} 深さ ${depth} 空き ${E.count(p.board)[2]}`);
      }
      checked++;
    }
    assert.ok(checked >= 20);
  }
});

test("NN の速い読み：盤を書き換えない。使えない形のネット（中間層が1つ・3つ）は、ふつうの読みで同じ手", () => {
  const E = engineFor(6);
  const rng = mulberry32(8);
  const p = randomPosition(E, rng, 20);
  const before = p.board.slice();
  for (const net of [createNet(12, 0, mulberry32(1)), createNet(12, 8, mulberry32(2), 6)]) {
    const want = searchMove((b, t) => valueOf(net, b, t), p.board, p.turn, 2);
    assert.equal(searchMoveNet(net, p.board, p.turn, 2), want);
  }
  const net = createNet(12, 6, mulberry32(3));
  searchMoveNet(net, p.board, p.turn, 3);
  assert.deepEqual(p.board, before);
  // 打てる手が1つ・なし
  const none = new Int8Array(36).fill(1);
  assert.equal(searchMoveNet(net, none, 1, 2), -1);
});
