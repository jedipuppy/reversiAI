// 機械学習のNN（ネットワーク）の 8×8 対応：入力・8通りの回し方・読み・読み切り・同梱したモデル。
// あわせて、6×6 のNNが、8×8 対応の前と、同じであること（入力の数・回し方の表）。
import test from "node:test";
import assert from "node:assert/strict";
import { engineFor } from "../assets/js/engine/engine.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { createNet, createAdam, trainBatch, activeInputs, permuteActive, valueOf, netFromJSON, netToJSON, netSize, moveValues, searchMove, nnSpec, SYM, MAX_ACTIVE, N_IN } from "../assets/js/ml/mlp.js";
import { exactChoose, mlChoose, nnPlayer, samplePlayer, randomPlayer, NN_EXACT_BY_SIZE } from "../assets/js/ml/ml-players.js";

const E8 = engineFor(8);
const E6 = engineFor(6);

// 8×8（か 6×6）の、途中の局面（空きが e 個くらい）。手番の側に、打てる手がある。
function position(E, rng, plies) {
  for (;;) {
    const board = E.initialBoard();
    let turn = 1;
    let ok = true;
    for (let p = 0; p < plies; p++) {
      const moves = E.legalMoves(board, turn);
      if (!moves.length) {
        turn = -turn;
        if (!E.legalMoves(board, turn).length) { ok = false; break; }
        p--;
        continue;
      }
      E.applyMove(board, moves[Math.floor(rng() * moves.length)], turn);
      turn = -turn;
    }
    if (!ok) continue;
    if (!E.legalMoves(board, turn).length) {
      turn = -turn;
      if (!E.legalMoves(board, turn).length) continue;
    }
    return { board, turn };
  }
}

test("NN の決まり：6×6 は昔のまま（入力152個・最大73個・8通りは別々）、8×8 は 264 個・129 個", () => {
  assert.equal(N_IN, 152);
  assert.equal(MAX_ACTIVE, 73);
  assert.equal(SYM.length, 8);
  assert.equal(nnSpec(6).nIn, 152);
  assert.equal(nnSpec(8).nIn, 264);
  assert.equal(nnSpec(8).maxActive, 129);
  assert.equal(nnSpec(8).sym.length, 8);
  assert.equal(new Set(nnSpec(8).sym.map((m) => m.join(","))).size, 8);
  for (const m of nnSpec(8).sym) assert.equal(new Set(m).size, 64); // 入れ替え（重ならない）
  assert.throws(() => nnSpec(7));
});

test("8×8 の入力：石64＋打てる場所64＋進み具合8。初期局面は打てる場所が4つずつ。進み具合は、空き8つずつの区切り", () => {
  const active = new Int32Array(nnSpec(8).maxActive);
  const n = activeInputs(E8.initialBoard(), 1, active);
  const a = Array.from(active.slice(0, n));
  assert.equal(a.filter((i) => i < 128).length, 4);
  assert.equal(a.filter((i) => i >= 128 && i < 192).length, 4);
  assert.equal(a.filter((i) => i >= 192 && i < 256).length, 4);
  assert.deepEqual(a.filter((i) => i >= 256), [256 + 7]); // 空き60 → いちばん序盤の区切り
  // 空きの数 → 区切り
  const rng = mulberry32(5);
  for (const plies of [0, 20, 30, 40, 52]) {
    const p = position(E8, rng, plies);
    const nn = activeInputs(p.board, p.turn, active);
    const empties = E8.count(p.board)[2];
    assert.equal(active[nn - 1], 256 + Math.min(7, (empties - 1) >> 3), `空き ${empties}`);
  }
});

test("8×8 の入力：すべて範囲の中・重ならない・最大数を超えない（ランダムな局面）", () => {
  const rng = mulberry32(9);
  const active = new Int32Array(nnSpec(8).maxActive);
  for (let k = 0; k < 60; k++) {
    const p = position(E8, rng, Math.floor(rng() * 58));
    const n = activeInputs(p.board, p.turn, active);
    const a = Array.from(active.slice(0, n));
    assert.ok(n <= nnSpec(8).maxActive);
    assert.equal(new Set(a).size, a.length);
    assert.ok(a.every((i) => i >= 0 && i < 264));
  }
});

test("8×8：回した盤の入力は、回していない入力の番号を入れ替えたものと同じ（8通りすべて）", () => {
  const rng = mulberry32(31);
  const { sym } = nnSpec(8);
  for (let k = 0; k < 15; k++) {
    const p = position(E8, rng, 4 + Math.floor(rng() * 50));
    const base = new Int32Array(129);
    const nb = activeInputs(p.board, p.turn, base, 0);
    for (let s = 0; s < 8; s++) {
      const rot = new Int8Array(64);
      for (let i = 0; i < 64; i++) rot[sym[s][i]] = p.board[i];
      const direct = new Int32Array(129);
      const nd = activeInputs(rot, p.turn, direct, 0);
      const viaPermute = new Int32Array(129);
      const np = permuteActive(base, nb, s, viaPermute, 8);
      const viaSym = new Int32Array(129);
      const ns = activeInputs(p.board, p.turn, viaSym, s);
      assert.equal(nd, np);
      assert.deepEqual(Array.from(direct.slice(0, nd)).sort((a, b) => a - b), Array.from(viaPermute.slice(0, np)).sort((a, b) => a - b));
      assert.deepEqual(Array.from(viaSym.slice(0, ns)).sort((a, b) => a - b), Array.from(direct.slice(0, nd)).sort((a, b) => a - b));
    }
  }
});

test("ネットの盤の大きさは、入りの数字の数で決まる。8×8 のネットは、8×8 の盤で動き、保存して読み込んでも同じ大きさ", () => {
  const net6 = createNet(8, 4, mulberry32(1));
  const net8 = createNet(8, 4, mulberry32(1), 0, 8);
  assert.equal(netSize(net6), 6);
  assert.equal(netSize(net8), 8);
  assert.equal(net8.w1.length, 8 * 264);
  assert.equal(netSize(netFromJSON(netToJSON(net8))), 8);
  const p = position(E8, mulberry32(3), 20);
  const v = valueOf(net8, p.board, p.turn);
  assert.ok(Number.isFinite(v) && v > -1 && v < 1);
});

test("8×8：学習すると、誤差が下がる（足し算だけの層も、8×8 の入力の数で動く）", () => {
  const rng = mulberry32(21);
  const net = createNet(16, 8, rng, 0, 8);
  const adam = createAdam(net);
  const samples = [];
  for (let i = 0; i < 64; i++) {
    const p = position(E8, rng, 10 + Math.floor(rng() * 40));
    const active = new Int32Array(129);
    const n = activeInputs(p.board, p.turn, active);
    samples.push({ active, n, y: (E8.count(p.board)[0] - E8.count(p.board)[1]) * p.turn / 64 });
  }
  const first = trainBatch(net, adam, samples, 0.01);
  let last = first;
  for (let i = 0; i < 80; i++) last = trainBatch(net, adam, samples, 0.01);
  assert.ok(last < first * 0.7, `${first} → ${last}`);
});

test("8×8 の読み：searchMove（枝刈りあり）は、枝刈りなしの価値の最大の手（同じなら、マス番号の小さいほう）と同じ", () => {
  const net = createNet(24, 8, mulberry32(17), 0, 8);
  const rng = mulberry32(19);
  for (let k = 0; k < 14; k++) {
    const p = position(E8, rng, 8 + Math.floor(rng() * 44));
    const moves = E8.legalMoves(p.board, p.turn);
    for (const depth of [1, 2, 3]) {
      const vals = moveValues(net, p.board, p.turn, depth);
      let bi = 0;
      for (let i = 1; i < vals.length; i++) if (vals[i] > vals[bi] + 1e-12) bi = i;
      assert.equal(searchMove((b, t) => valueOf(net, b, t), p.board, p.turn, depth), moves[bi], `depth ${depth}`);
    }
  }
});

test("8×8：読み切り（exactChoose）は、すべての手を読み切って、石数差が最大の手。空きが多いときは -1", () => {
  const rng = mulberry32(41);
  let checked = 0;
  for (let k = 0; k < 12; k++) {
    const p = position(E8, rng, 64 - 4 - 8);
    const e = E8.count(p.board)[2];
    assert.equal(exactChoose(p.board, p.turn, e - 1), -1);
    const idx = exactChoose(p.board, p.turn, e);
    const moves = E8.legalMoves(p.board, p.turn);
    const score = (m) => {
      const c = p.board.slice();
      E8.applyMove(c, m, p.turn);
      return p.turn * E8.solve(c, E8.nextTurn(c, p.turn).turn);
    };
    const best = Math.max(...moves.map(score));
    assert.ok(moves.includes(idx));
    assert.equal(score(idx), best);
    checked++;
  }
  assert.equal(checked, 12);
  assert.equal(NN_EXACT_BY_SIZE[6], 14);
  assert.equal(NN_EXACT_BY_SIZE[8], 12);
});

test("8×8：mlChoose の NNL は、盤の大きさで、6×6 用か 8×8 用のネットを選ぶ。ネットがなければ -1", () => {
  const net8 = netToJSON(createNet(16, 8, mulberry32(2), 0, 8));
  const p = position(E8, mulberry32(7), 24);
  const m = mlChoose("NNL3", p.board, p.turn, 1, { distilled8: net8 });
  assert.ok(E8.legalMoves(p.board, p.turn).includes(m));
  assert.equal(mlChoose("NNL3", p.board, p.turn, 1, { distilled: net8 }), -1); // 6×6 用に 8×8 のネットは使わない
  const p6 = position(E6, mulberry32(7), 12);
  assert.equal(mlChoose("NNL3", p6.board, p6.turn, 1, { distilled8: net8 }), -1);
});

test("samplePlayer・randomPlayer は、8×8 でも、マス番号（0〜63）で答える", async () => {
  const p = position(E8, mulberry32(11), 16);
  for (const pl of [samplePlayer("AI3"), randomPlayer]) {
    const r = await pl.chooseMove({ board: p.board, turn: p.turn, seed: 5 });
    assert.ok(E8.legalMoves(p.board, p.turn).includes(r.idx), pl.id);
  }
});

test("同梱した 8×8 のNN：形が正しい。名前（NNL4）で手を選べる。ランダムと Lv.3 に勝つ", async () => {
  const { default: m } = await import("../assets/models/nn-8-v1.js");
  const { H1, H2 } = m.net;
  assert.equal(m.meta.size, 8);
  assert.equal(m.net.w1.length, H1 * 264);
  assert.equal(m.net.w2.length, H2 * H1);
  assert.ok(m.net.w1.every(Number.isFinite) && m.net.w2.every(Number.isFinite) && m.net.w3.every(Number.isFinite));
  assert.ok(m.meta.source && m.meta.commit);
  const p = position(E8, mulberry32(81), 30);
  assert.ok(E8.legalMoves(p.board, p.turn).includes(mlChoose("NNL4", p.board, p.turn, 1, { distilled8: m.net })));
  const player = nnPlayer(m.net, 3);
  // 8×8 の対局（審判 referee.js は、ページの大きさの盤で動くので、ここでは、自分で回す）
  const match = async (a, b, games, seed) => {
    let pts = 0;
    for (let g = 0; g < games; g++) {
      const meBlack = g % 2 === 0;
      const players = meBlack ? { 1: a, [-1]: b } : { 1: b, [-1]: a };
      const board = E8.initialBoard();
      let turn = 1;
      const r = mulberry32(seed * 1000 + (g >> 1));
      for (let ply = 0; ; ply++) {
        const legal = E8.legalMoves(board, turn);
        const mv = ply < 4 ? legal[Math.floor(r() * legal.length)] : (await players[turn].chooseMove({ board: board.slice(), turn, seed: seed * 7 + g * 100 + ply })).idx;
        assert.ok(legal.includes(mv));
        E8.applyMove(board, mv, turn);
        const nt = E8.nextTurn(board, turn);
        if (nt.over) break;
        turn = nt.turn;
      }
      const d = (meBlack ? 1 : -1) * E8.diff(board);
      pts += d > 0 ? 1 : d === 0 ? 0.5 : 0;
    }
    return pts / games;
  };
  assert.ok((await match(player, randomPlayer, 10, 63)) >= 0.9, "vs random");
  assert.ok((await match(player, samplePlayer("AI3"), 10, 64)) >= 0.7, "vs Lv.3");
});
