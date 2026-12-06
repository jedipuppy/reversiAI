// 確定石（もう裏返されない石）と、手ごとの「相手の手の数」「確定石」。
import test from "node:test";
import assert from "node:assert/strict";
import { engineFor } from "../assets/js/engine/engine.js";
import { createGame } from "../assets/js/engine/student-api.js";
import { mulberry32 } from "../assets/js/engine/prng.js";

const SIZES = [6, 8];

// 初期局面から plies 手、ランダムに進めた局面
function randomPos(E, rng, plies) {
  const board = E.initialBoard();
  let turn = 1;
  for (let i = 0; i < plies; i++) {
    const mv = E.legalMoves(board, turn);
    if (mv.length === 0) break;
    E.applyMove(board, mv[Math.floor(rng() * mv.length)], turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return { board, turn: nt.turn, over: true };
    turn = nt.turn;
  }
  return { board, turn, over: false };
}
const fromRows = (E, rows) => Int8Array.from(rows.join("").split("").map((c) => (c === "X" ? 1 : c === "O" ? -1 : 0)));

test("確定石：試験で使う形（角・辺・埋まった盤・ぽつんとした辺の石）", () => {
  const E = engineFor(6);
  // 角の黒と、そこから続く辺の黒は、確定石
  const b1 = fromRows(E, ["XXX...", "......", "......", "......", "......", "......"]);
  assert.deepEqual(E.stableCounts(b1), [3, 0]);
  // 辺のまんなかに、ぽつんとある石は、確定石ではない（両どなりが空き）
  const b2 = fromRows(E, ["..XX..", "......", "......", "......", "......", "......"]);
  assert.deepEqual(E.stableCounts(b2), [0, 0]);
  // 角の黒の次に、白が並ぶ辺：白は、角から続いていないので、確定石ではない（黒は角の1個だけ）
  const b3 = fromRows(E, ["XOO...", "......", "......", "......", "......", "......"]);
  assert.deepEqual(E.stableCounts(b3), [1, 0]);
  // 盤が全部埋まったら、全部が確定石
  const full = new Int8Array(36).map((_, i) => (i % 3 === 0 ? 1 : -1));
  const [b, w] = E.stableCounts(full);
  assert.equal(b + w, 36);
  assert.equal(b, full.filter((v) => v === 1).length);
  // 空の盤は、0
  assert.deepEqual(E.stableCounts(new Int8Array(36)), [0, 0]);
});

test("確定石：数えた石は、その後、どう打っても、色が変わらない（ランダムな対局で確かめる）", () => {
  for (const size of SIZES) {
    const E = engineFor(size);
    const rng = mulberry32(size * 101);
    let counted = 0;
    for (let g = 0; g < 400; g++) {
      const p = randomPos(E, rng, 6 + Math.floor(rng() * (size * size - 10)));
      if (p.over) continue;
      const stable = E.stableCells(p.board);
      const before = Int8Array.from(p.board);
      // ここから、最後まで、ランダムに打つ
      const b = Int8Array.from(p.board);
      let turn = p.turn;
      for (let k = 0; k < 200; k++) {
        const mv = E.legalMoves(b, turn);
        if (mv.length === 0) break;
        E.applyMove(b, mv[Math.floor(rng() * mv.length)], turn);
        const nt = E.nextTurn(b, turn);
        // 途中のどの時点でも（最後の1手のあとも）、確定石は、同じ色のまま
        for (let i = 0; i < b.length; i++) if (stable[i]) assert.equal(b[i], before[i], `${size}×${size}：確定石 ${i} の色が変わった`);
        if (nt.over) break;
        turn = nt.turn;
      }
      counted += stable.reduce((a, v) => a + v, 0);
    }
    assert.ok(counted > 300, `${size}×${size}：確定石がほとんど見つからない試験になっている（${counted}）`);
  }
});

// ---- 改良前の、単純な判定（試験用に、ここに残す）。新しい判定は、これより必ず多く（またはおなじだけ）、石を見つける ----
function basicStable(size, board) {
  const AX = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const inB = (r, c) => r >= 0 && r < size && c >= 0 && c < size;
  const full = (r, c, dr, dc) => {
    let rr = r, cc = c;
    while (inB(rr - dr, cc - dc)) { rr -= dr; cc -= dc; }
    for (; inB(rr, cc); rr += dr, cc += dc) if (board[rr * size + cc] === 0) return false;
    return true;
  };
  const mark = new Uint8Array(size * size);
  for (let changed = true; changed;) {
    changed = false;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      const i = r * size + c;
      if (board[i] === 0 || mark[i]) continue;
      let ok = true;
      for (const [dr, dc] of AX) {
        if (full(r, c, dr, dc)) continue;
        if (!inB(r - dr, c - dc) || !inB(r + dr, c + dc)) continue;
        const p = (r - dr) * size + c - dc, q = (r + dr) * size + c + dc;
        if ((mark[p] && board[p] === board[i]) || (mark[q] && board[q] === board[i])) continue;
        ok = false;
        break;
      }
      if (ok) { mark[i] = 1; changed = true; }
    }
  }
  return mark;
}

test("確定石：改良前の判定で見つかる石は、ぜんぶ見つかる。そのうえで、もっと見つかる局面がある", () => {
  for (const size of SIZES) {
    const E = engineFor(size);
    const rng = mulberry32(size * 313);
    let more = 0;
    let total = 0;
    for (let g = 0; g < 600; g++) {
      const p = randomPos(E, rng, 8 + Math.floor(rng() * (size * size - 12)));
      const now = E.stableCells(p.board);
      const old = basicStable(size, p.board);
      for (let i = 0; i < now.length; i++) if (old[i]) assert.equal(now[i], 1, `${size}×${size}：改良前に見つかった石 ${i} が、見つからなくなった`);
      const a = now.reduce((x, v) => x + v, 0);
      const b = old.reduce((x, v) => x + v, 0);
      total += a;
      if (a > b) more++;
    }
    assert.ok(more > 20, `${size}×${size}：改良で、見つかる石が増えた局面が、少なすぎる（${more}）`);
    assert.ok(total > 0);
  }
});

test("確定石：辺の形（辺の表）。両どなりが確定石にはさまれた石、すきまのない並び", () => {
  const E = engineFor(6);
  // 角の黒、白、黒…のとなり合わせ：A1 の黒だけ。白は、あとから黒に挟まれて返る可能性がある
  assert.deepEqual(E.stableCounts(fromRows(E, ["XO....", "......", "......", "......", "......", "......"])), [1, 0]);
  // 辺の両はしが角（黒）で、そのあいだが全部埋まっている：全部、確定石（辺としては）
  const rows = ["XOOOOX", "......", "......", "......", "......", "......"];
  const [b1, w1] = E.stableCounts(fromRows(E, rows));
  assert.equal(b1 + w1, 6);
  // 「黒黒 白 黒黒 空き」：空きに白を置くと、右の黒2つは、返される（確定石ではない）。真ん中の白は、黒にはさまれていて、返す場所がない（確定石）
  const [b2, w2] = E.stableCounts(fromRows(E, ["XXOXX.", "......", "......", "......", "......", "......"]));
  assert.equal(b2, 2, `角から続く黒が、2個のはず（${b2}）`);
  assert.equal(w2, 1, `はさまれた白が、確定石として見つからない（${w2}）`);
});

test("確定石：全部の続きを調べても、数えた石は、一度も裏返らない（空き8以下は、すべての打ち方）", () => {
  const walk = (E, board, turn, stable, before, depth, ctr) => {
    for (let i = 0; i < board.length; i++) if (stable[i] && board[i] !== before[i]) assert.fail(`確定石 ${i} が裏返った`);
    ctr.nodes++;
    if (depth === 0) return;
    let moves = E.legalMoves(board, turn);
    let t = turn;
    if (moves.length === 0) {
      t = -turn;
      moves = E.legalMoves(board, t);
      if (moves.length === 0) return;
    }
    for (const m of moves) {
      const nb = Int8Array.from(board);
      E.applyMove(nb, m, t);
      walk(E, nb, -t, stable, before, depth - 1, ctr);
    }
  };
  for (const size of SIZES) {
    const E = engineFor(size);
    const rng = mulberry32(size * 977);
    const ctr = { nodes: 0 };
    let found = 0;
    // 空きが 8 以下になるまで進め、すべての打ち方を調べる（時間がかかるので、局面は少なめ）
    for (let g = 0; g < (size === 6 ? 14 : 8); g++) {
      const target = size * size - 4 - 8; // 空き8個になる手数
      const p = randomPos(E, rng, target);
      if (p.over) continue;
      const stable = E.stableCells(p.board);
      found += stable.reduce((a, v) => a + v, 0);
      walk(E, p.board, p.turn, stable, Int8Array.from(p.board), 12, ctr);
    }
    // 空きがもっと多い局面は、6手先まで、すべての打ち方を調べる
    for (let g = 0; g < 40; g++) {
      const p = randomPos(E, rng, 20 + Math.floor(rng() * (size * size - 36)));
      if (p.over) continue;
      const stable = E.stableCells(p.board);
      found += stable.reduce((a, v) => a + v, 0);
      walk(E, p.board, p.turn, stable, Int8Array.from(p.board), 5, ctr);
    }
    assert.ok(ctr.nodes > 5000 && found > 50, `${size}×${size}：試験が、ほとんど何も調べていない（局面 ${ctr.nodes}、確定石 ${found}）`);
  }
});

test("確定石：色を入れかえても、盤を回転・反転しても、同じ数", () => {
  for (const size of SIZES) {
    const E = engineFor(size);
    const rng = mulberry32(size * 7);
    const cell = (r, c) => r * size + c;
    const transforms = [
      (r, c) => [c, size - 1 - r], // 回転
      (r, c) => [size - 1 - r, size - 1 - c],
      (r, c) => [r, size - 1 - c], // 反転
      (r, c) => [c, r],
    ];
    for (let g = 0; g < 100; g++) {
      const p = randomPos(E, rng, 10 + Math.floor(rng() * (size * size - 14)));
      const [b, w] = E.stableCounts(p.board);
      const swapped = p.board.map((v) => -v);
      assert.deepEqual(E.stableCounts(swapped), [w, b]);
      for (const t of transforms) {
        const q = new Int8Array(size * size);
        for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) { const [rr, cc] = t(r, c); q[cell(rr, cc)] = p.board[cell(r, c)]; }
        assert.deepEqual(E.stableCounts(q), [b, w]);
      }
    }
  }
});

test("move.theirMoves は game.after(move).moves.length、move.stable は game.after(move).theirStable と同じ", () => {
  for (const size of SIZES) {
    const E = engineFor(size);
    const rng = mulberry32(size * 13);
    for (let k = 0; k < 60; k++) {
      const p = randomPos(E, rng, 4 + Math.floor(rng() * (size * size - 10)));
      if (p.over) continue;
      const g = createGame(p.board, p.turn);
      for (const m of g.moves) {
        const after = g.after(m);
        assert.equal(m.theirMoves, after.moves.length);
        assert.equal(m.stable, after.theirStable);
        assert.equal(after.myStable, g.after(m).myStable); // 同じ局面は、何度作っても同じ
      }
    }
  }
});

test("game.myStable / theirStable：黒番でも白番でも、自分から見た数になる。角を取ると、自分の確定石が増える", () => {
  const E = engineFor(6);
  // 黒が A1 に打てる局面：A1 の黒 → 黒(自分)の確定石が、1個以上増える
  for (const color of [1, -1]) {
    const board = fromRows(E, [".OX...", "......", "......", "......", "......", "......"]).map((v) => v * color);
    const g = createGame(board, color);
    assert.deepEqual(g.moves.map((m) => m.name), ["A1"]);
    assert.equal(g.myStable, 0);
    assert.equal(g.theirStable, 0);
    const m = g.moves[0];
    assert.ok(m.stable >= 1, "角を取ったのに、確定石が増えていない");
    assert.equal(m.stable, 3); // A1・B1・C1 が、角から続く
    const h = createGame(board, -color); // 同じ盤を、相手から見る：相手は、確定石を持っていない
    assert.equal(h.myStable, 0);
    assert.equal(g.after(m).theirStable, 3);
    assert.equal(g.after(m).myStable, 0);
  }
});

test("手（move）：theirMoves と stable は、使われたときだけ計算する。JSON や Object.keys に出ない", () => {
  const E = engineFor(6);
  const g = createGame(E.initialBoard(), 1);
  const m = g.moves[0];
  assert.deepEqual(Object.keys(m).sort(), ["col", "flips", "row", "score"]);
  assert.equal(typeof m.theirMoves, "number");
  assert.equal(typeof m.stable, "number");
  assert.deepEqual(Object.keys(m).sort(), ["col", "flips", "row", "score"]);
  assert.ok(!JSON.stringify(m).includes("Board"));
  assert.equal(m.theirMoves, m.theirMoves);
});

test("速さ：8×8 で、4手読みの葉ごとに確定石を数えても、1手 3 秒に収まる", () => {
  const E = engineFor(8);
  const rng = mulberry32(5);
  const p = randomPos(E, rng, 20);
  const g = createGame(p.board, p.turn);
  const search = (game, depth) => {
    if (game.over) return game.score * 100;
    if (game.moves.length === 0) return -search(game.pass(), depth);
    if (depth === 0) return game.myStable - game.theirStable + game.moves.length;
    let best = -Infinity;
    for (const m of game.moves) best = Math.max(best, -search(game.after(m), depth - 1));
    return best;
  };
  const t0 = performance.now();
  for (const m of g.moves) search(g.after(m), 3);
  const ms = performance.now() - t0;
  assert.ok(ms < 3000, `遅すぎる：${Math.round(ms)}ms`);
  console.log(`8×8 4手読み（葉で確定石を数える）：${Math.round(ms)}ms`);
});

// ---- 点数の内訳に、「相手の手の数×係数」「確定石×係数」が出る ----
import { runAI } from "../assets/js/ai-core.js";
import { deriveBreakdown } from "../assets/js/lesson/breakdown.js";
import { positionWithEmpties } from "./helpers.mjs";

const BD_CODE = `// 評価表 ＋ 相手の手の数 ＋ 確定石
const boardScore = [
    [100, -20, 4, 4, -20, 100],
    [-20, -50, 2, 2, -50, -20],
    [4, 2, 0, 0, 2, 4],
    [4, 2, 0, 0, 2, 4],
    [-20, -50, 2, 2, -50, -20],
    [100, -20, 4, 4, -20, 100]
];
const flipFactor = 0;
const mobilityFactor = -3;
const stableFactor = 5;

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + flipFactor * move.flips + mobilityFactor * move.theirMoves + stableFactor * move.stable;
    }
    return bestMove(game.moves);
}
`;

test("内訳：相手の手の数・確定石の項がある AI は、その欄も出て、合計が合う", () => {
  const rng = mulberry32(91);
  for (let i = 0; i < 40; i++) {
    const p = positionWithEmpties(rng, 3, 30);
    const r = runAI({ kind: "code", code: BD_CODE, board: p.board, turn: p.turn, seed: i });
    const evals = r.scores.map((s) => s.score);
    const bd = deriveBreakdown({ board: p.board, turn: p.turn, evals, source: { type: "code", code: BD_CODE } });
    assert.ok(bd.ok, bd.message);
    assert.deepEqual(bd.rows[0].parts.map((q) => q.label), ["盤面の点", "返す石の数×係数", "相手の手の数×係数", "確定石×係数"]);
    for (const row of bd.rows) assert.ok(Math.abs(row.total - row.parts.reduce((a, q) => a + q.value, 0)) < 1e-9);
  }
});

test("内訳：確定石の式を変えたAI（係数以外のものを足した）は、出さない", () => {
  const rng = mulberry32(92);
  const p = positionWithEmpties(rng, 8, 28);
  const odd = BD_CODE.replace("stableFactor * move.stable;", "stableFactor * move.stable * 2;");
  const r = runAI({ kind: "code", code: odd, board: p.board, turn: p.turn, seed: 1 });
  const bd = deriveBreakdown({ board: p.board, turn: p.turn, evals: r.scores.map((s) => s.score), source: { type: "code", code: odd } });
  assert.equal(bd.ok, false);
});
