// おまけの部品：相手が取れる角（move.theirCorners）、空きのかたまり（move.region・oddRegion）、外側の石（move.frontier、game.myFrontier）。
import test from "node:test";
import assert from "node:assert/strict";
import { engineFor } from "../assets/js/engine/engine.js";
import { createGame } from "../assets/js/engine/student-api.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { runAI } from "../assets/js/ai-core.js";
import { deriveBreakdown } from "../assets/js/lesson/breakdown.js";
import { positionWithEmpties } from "./helpers.mjs";

const SIZES = [6, 8];

function randomPos(E, rng, plies) {
  const board = E.initialBoard();
  let turn = 1;
  for (let i = 0; i < plies; i++) {
    const mv = E.legalMoves(board, turn);
    if (mv.length === 0) break;
    E.applyMove(board, mv[Math.floor(rng() * mv.length)], turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) break;
    turn = nt.turn;
  }
  return { board, turn };
}

// ---- 別の書き方で、確かめる（盤の2次元の座標で数える） ----
function frontierBrute(size, board, color) {
  let k = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    if (board[r * size + c] !== color) continue;
    let touch = false;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < size && cc >= 0 && cc < size && board[rr * size + cc] === 0) touch = true;
    }
    if (touch) k++;
  }
  return k;
}
function regionBrute(size, board, idx) {
  const seen = new Set([idx]);
  const queue = [idx];
  while (queue.length) {
    const cur = queue.shift();
    const r = Math.floor(cur / size), c = cur % size;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
      const q = rr * size + cc;
      if (board[q] === 0 && !seen.has(q)) { seen.add(q); queue.push(q); }
    }
  }
  return seen.size;
}

test("外側の石：move.frontier と game.myFrontier は、数え直した値と同じ。game.after(move).theirFrontier とも同じ", () => {
  for (const size of SIZES) {
    const E = engineFor(size);
    const rng = mulberry32(size * 11);
    for (let i = 0; i < 80; i++) {
      const p = randomPos(E, rng, 6 + Math.floor(rng() * (size * size - 12)));
      const g = createGame(p.board, p.turn);
      assert.equal(g.myFrontier, frontierBrute(size, p.board, p.turn));
      assert.equal(g.theirFrontier, frontierBrute(size, p.board, -p.turn));
      for (const m of g.moves) {
        const after = g.after(m);
        assert.equal(m.frontier, after.theirFrontier);
        const nb = Int8Array.from(p.board);
        E.applyMove(nb, m.row * size + m.col, p.turn);
        assert.equal(m.frontier, frontierBrute(size, nb, p.turn));
      }
    }
  }
});

test("空きのかたまり：move.region は、ななめにもつながる空きの数。oddRegion は、奇数なら 1", () => {
  for (const size of SIZES) {
    const E = engineFor(size);
    const rng = mulberry32(size * 13);
    let odd = 0, even = 0;
    for (let i = 0; i < 80; i++) {
      const p = randomPos(E, rng, size * size - 4 - Math.floor(rng() * 24) - 4);
      const g = createGame(p.board, p.turn);
      for (const m of g.moves) {
        assert.equal(m.region, regionBrute(size, p.board, m.row * size + m.col));
        assert.equal(m.oddRegion, m.region % 2);
        if (m.oddRegion) odd++; else even++;
      }
    }
    assert.ok(odd > 20 && even > 20, `${size}×${size}：奇数・偶数の両方が出る試験になっていない（${odd}、${even}）`);
  }
  // 空きが、ひとつながりのとき：全部の空きが、ひとつのかたまり
  const E6 = engineFor(6);
  const p0 = createGame(E6.initialBoard(), 1);
  for (const m of p0.moves) assert.equal(m.region, 32);
});

test("相手が取れる角：move.theirCorners は、game.after(move).moves の中の、角の数", () => {
  for (const size of SIZES) {
    const E = engineFor(size);
    const rng = mulberry32(size * 17);
    const last = size - 1;
    const corners = new Set([0, last, last * size, last * size + last]);
    let seen = 0;
    for (let i = 0; i < 150; i++) {
      const p = randomPos(E, rng, 6 + Math.floor(rng() * (size * size - 12)));
      const g = createGame(p.board, p.turn);
      for (const m of g.moves) {
        const after = g.after(m);
        const k = after.moves.filter((x) => corners.has(x.row * size + x.col)).length;
        assert.equal(m.theirCorners, k);
        if (k > 0) seen++;
      }
    }
    assert.ok(seen > 5, `${size}×${size}：相手が角を取れる手が、ほとんど出ない試験になっている（${seen}）`);
  }
});

test("手（move）：新しい部品も、使われたときだけ計算する。Object.keys や JSON に出ない", () => {
  const E = engineFor(6);
  const g = createGame(E.initialBoard(), 1);
  const m = g.moves[0];
  assert.deepEqual(Object.keys(m).sort(), ["col", "flips", "row", "score"]);
  for (const k of ["theirCorners", "region", "oddRegion", "frontier"]) assert.equal(typeof m[k], "number", k);
  assert.ok(!JSON.stringify(m).includes("frontier"));
});

const BD_CODE = `// 評価表 ＋ おまけの部品
const boardScore = [
    [100, -20, 4, 4, -20, 100],
    [-20, -50, 2, 2, -50, -20],
    [4, 2, 0, 0, 2, 4],
    [4, 2, 0, 0, 2, 4],
    [-20, -50, 2, 2, -50, -20],
    [100, -20, 4, 4, -20, 100]
];
const cornerRiskFactor = -30;
const parityFactor = 4;
const frontierFactor = -0.5;

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + cornerRiskFactor * move.theirCorners + parityFactor * move.oddRegion + frontierFactor * move.frontier;
    }
    return bestMove(game.moves);
}
`;

test("内訳：相手が取れる角・奇数の空き・外側の石の項がある AI は、その欄も出て、合計が合う", () => {
  const rng = mulberry32(93);
  for (let i = 0; i < 40; i++) {
    const p = positionWithEmpties(rng, 3, 30);
    const r = runAI({ kind: "code", code: BD_CODE, board: p.board, turn: p.turn, seed: i });
    const evals = r.scores.map((s) => s.score);
    const bd = deriveBreakdown({ board: p.board, turn: p.turn, evals, source: { type: "code", code: BD_CODE } });
    assert.ok(bd.ok, bd.message);
    assert.deepEqual(bd.rows[0].parts.map((q) => q.label), ["盤面の点", "相手が取れる角×係数", "奇数の空き×係数", "外側の石×係数"]);
    for (const row of bd.rows) assert.ok(Math.abs(row.total - row.parts.reduce((a, q) => a + q.value, 0)) < 1e-9);
  }
});
