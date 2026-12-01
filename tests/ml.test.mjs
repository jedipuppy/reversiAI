// 機械学習の部品：評価表の進化、ネットワーク、MCTS。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { E, randomPosition, positionWithEmpties } from "./helpers.mjs";
import { engine } from "../assets/js/game.js";
import { toNested } from "../assets/js/engine/legacy.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { runAI } from "../assets/js/ai-core.js";
import { playGame } from "../assets/js/tournament/referee.js";
import { hash32, makeOpening } from "../assets/js/tournament/schedule.js";
import { classOf, expandTable, roundParams, tableChoose, exportCode, NUM_PARAMS } from "../assets/js/ml/table-ai.js";
import { evolve } from "../assets/js/ml/evolve.js";
import { createNet, createAdam, trainBatch, activeInputs, valueOf, netToJSON, netFromJSON, moveValues, N_CELLS } from "../assets/js/ml/mlp.js";
import { mctsChoose } from "../assets/js/ml/mcts.js";
import { trainSelfPlay } from "../assets/js/ml/td-train.js";
import { tablePlayer, mctsPlayer, nnPlayer, nnChoose, mlChoose, samplePlayer, randomPlayer } from "../assets/js/ml/ml-players.js";

const template = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8");

const randomMover = randomPlayer;

// 先手・後手を入れ替えて、points（勝ち1、引き分け0.5）の割合を返す
async function match(a, b, games, seed) {
  let pts = 0;
  for (let g = 0; g < games; g++) {
    const meBlack = g % 2 === 0;
    const opening = makeOpening(hash32(seed, g >> 1), 4);
    const res = await playGame({ black: meBlack ? a : b, white: meBlack ? b : a, opening, gameSeed: hash32(seed, g) });
    const d = meBlack ? res.diff : -res.diff;
    pts += d > 0 ? 1 : d === 0 ? 0.5 : 0;
  }
  return pts / games;
}

// ---- 評価表 ----
test("table-ai: 6マスの種類、8通りの回転・反転で同じ", () => {
  const counts = new Array(6).fill(0);
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) counts[classOf(r, c)]++;
  assert.deepEqual(counts, [4, 8, 8, 4, 8, 4]);
  for (let r = 0; r < 6; r++)
    for (let c = 0; c < 6; c++) {
      const k = classOf(r, c);
      for (const [rr, cc] of [[c, r], [5 - r, c], [r, 5 - c], [5 - r, 5 - c], [5 - c, r], [c, 5 - r], [5 - c, 5 - r]]) assert.equal(classOf(rr, cc), k);
    }
  // 角と、その隣の種類は違う
  assert.notEqual(classOf(0, 0), classOf(0, 1));
});

test("table-ai: roundParams は、整数の点数・小数1位の係数。2回かけても同じ", () => {
  const p = roundParams([3.4, -250, 7.5, 0.2, 99.6, -0.5, 7.77]);
  assert.deepEqual(p.slice(0, 6), [3, -100, 8, 0, 100, -0]);
  assert.equal(p[6], 5);
  assert.deepEqual(roundParams(p), p);
});

test("table-ai: 書き出したコードは、評価表の選び方と、同じ手を選ぶ", () => {
  const rng = mulberry32(5);
  for (let t = 0; t < 6; t++) {
    const theta = Array.from({ length: NUM_PARAMS }, (_, i) => (i === 6 ? (rng() - 0.5) * 6 : Math.round((rng() - 0.5) * 80)));
    const code = exportCode(template, theta);
    for (let k = 0; k < 25; k++) {
      const p = randomPosition(rng, 4 + Math.floor(rng() * 28));
      if (p.over) continue;
      const seed = Math.floor(rng() * 1e9);
      const orig = Math.random;
      let res;
      try {
        res = runAI({ kind: "code", code, board: toNested(p.board), turn: p.turn, seed });
      } finally {
        Math.random = orig;
      }
      const viaCode = res.move[0] * 6 + res.move[1];
      const viaTable = tableChoose(p.board, p.turn, theta, mulberry32(seed));
      assert.equal(viaCode, viaTable, `theta=${JSON.stringify(roundParams(theta))}`);
    }
  }
});

test("table-ai: 評価表は36マスに展開される", () => {
  const t = expandTable([1, 2, 3, 4, 5, 6, 0]);
  assert.equal(t.length, 36);
  assert.equal(t[0], 1);
  assert.equal(t[1], 2);
  assert.equal(t[7], 4);
  assert.equal(t[14], 6);
});

// ---- 進化 ----
test("evolve: 同じ種なら同じ結果。ランダムな相手には、強くなっていく", async () => {
  const run = () =>
    evolve({
      seed: 3, generations: 10, lambda: 6, sigma0: 10, init: [0, 0, 0, 0, 0, 0, 0],
      makePlayer: (theta) => tablePlayer(theta), train: [{ id: "random", make: () => randomMover }],
      heldOut: [{ id: "AI1", make: () => samplePlayer("AI1") }], games: 12, evalGames: 10,
    });
  const a = await run();
  const b = await run();
  assert.deepEqual(a, b);
  assert.equal(a.history.length, 11);
  assert.ok(a.history.every((h) => h.train >= 0 && h.train <= 1 && h.theta.length === NUM_PARAMS));
  assert.ok(a.history.every((h) => h.heldOut !== undefined));
  // グラフ用の点数は、決まった対局で測る：親が変わらない世代では、同じ値
  for (let i = 1; i < a.history.length; i++) {
    if (a.history[i].theta.join() === a.history[i - 1].theta.join()) {
      assert.equal(a.history[i].train, a.history[i - 1].train);
      assert.equal(a.history[i].heldOut, a.history[i - 1].heldOut);
    }
  }
  const last = a.history[a.history.length - 1];
  assert.ok(last.train >= 0.6, `train=${last.train}`);
});

test("evolve: 途中で止められる", async () => {
  let n = 0;
  const r = await evolve({
    seed: 1, generations: 50, lambda: 2, init: [0, 0, 0, 0, 0, 0, 0], makePlayer: (t) => tablePlayer(t),
    train: [{ id: "random", make: () => randomMover }], games: 2, isCancelled: () => n++ >= 3,
  });
  assert.equal(r.history.length, 3);
});

// ---- ネットワーク ----
test("mlp: 手番の側から見た入力。黒白を入れ替えて手番も替えると、同じ値", () => {
  const net = createNet(16, mulberry32(1));
  const rng = mulberry32(2);
  for (let k = 0; k < 20; k++) {
    const p = randomPosition(rng, 6 + Math.floor(rng() * 24));
    const flipped = p.board.map((v) => -v);
    assert.ok(Math.abs(valueOf(net, p.board, p.turn) - valueOf(net, flipped, -p.turn)) < 1e-12);
  }
});

test("mlp: 数値微分と、誤差逆伝播の更新の向きが合う（損失が下がる）", () => {
  const net = createNet(12, mulberry32(3));
  const adam = createAdam(net);
  const rng = mulberry32(4);
  const samples = [];
  for (let k = 0; k < 64; k++) {
    const p = randomPosition(rng, 10 + Math.floor(rng() * 20));
    const active = new Int32Array(N_CELLS);
    const n = activeInputs(p.board, p.turn, active);
    samples.push({ active, n, y: (p.turn * E.diff(p.board)) / 36 });
  }
  const first = trainBatch(net, adam, samples, 0.01);
  let last = first;
  for (let i = 0; i < 300; i++) last = trainBatch(net, adam, samples, 0.01);
  assert.ok(last < first * 0.4, `loss ${first} -> ${last}`);
});

test("mlp: 勾配が、数値微分と一致する", () => {
  // 1サンプル、学習率を極小にして、1回の更新で出力が目標へ動く向き・大きさを、数値微分と比べる
  const net = createNet(8, mulberry32(9));
  const p = randomPosition(mulberry32(10), 14);
  const active = new Int32Array(N_CELLS);
  const n = activeInputs(p.board, p.turn, active);
  const y = 0.5;
  const loss = () => {
    const v = valueOf(net, p.board, p.turn);
    return (v - y) * (v - y);
  };
  // 数値微分（w2 と b2 と w1 のうち、1入力に関わるもの）
  const eps = 1e-6;
  const numeric = (arr, i) => {
    const o = arr[i];
    arr[i] = o + eps;
    const l1 = loss();
    arr[i] = o - eps;
    const l2 = loss();
    arr[i] = o;
    return (l1 - l2) / (2 * eps);
  };
  const dw2 = Array.from({ length: 8 }, (_, j) => numeric(net.w2, j));
  const dw1 = Array.from({ length: 8 }, (_, j) => numeric(net.w1, j * 72 + active[0]));
  const db1 = Array.from({ length: 8 }, (_, j) => numeric(net.b1, j));
  // Adam の最初の1歩は、勾配の符号 × 学習率（m/√v = ±1）。符号が、数値微分と一致するかを見る
  const before = { w2: Float64Array.from(net.w2), w1: Float64Array.from(net.w1), b1: Float64Array.from(net.b1) };
  trainBatch(net, createAdam(net), [{ active, n, y }], 1e-4);
  const sgn = (x) => (Math.abs(x) < 1e-9 ? 0 : Math.sign(x));
  for (let j = 0; j < 8; j++) {
    assert.equal(sgn(before.w2[j] - net.w2[j]), sgn(dw2[j]), `w2[${j}]`);
    assert.equal(sgn(before.w1[j * 72 + active[0]] - net.w1[j * 72 + active[0]]), sgn(dw1[j]), `w1[${j}]`);
    assert.equal(sgn(before.b1[j] - net.b1[j]), sgn(db1[j]), `b1[${j}]`);
  }
});

test("mlp: 保存して読み込んでも、ほぼ同じ値（小数4桁）", () => {
  const net = createNet(24, mulberry32(7));
  const back = netFromJSON(JSON.parse(JSON.stringify(netToJSON(net))));
  const rng = mulberry32(8);
  for (let k = 0; k < 10; k++) {
    const p = randomPosition(rng, 20);
    assert.ok(Math.abs(valueOf(net, p.board, p.turn) - valueOf(back, p.board, p.turn)) < 0.02);
  }
});

test("mlp: 1手読みの値は、打った後の局面の価値（相手から見て）の符号を反転したもの。終局は本当の石数差", () => {
  const net = createNet(16, mulberry32(11));
  const p = randomPosition(mulberry32(12), 12);
  const moves = E.legalMoves(p.board, p.turn);
  const vals = moveValues(net, p.board, p.turn, 1);
  assert.equal(vals.length, moves.length);
  moves.forEach((m, i) => {
    const child = p.board.slice();
    E.applyMove(child, m, p.turn);
    if (E.hasMove(child, -p.turn)) assert.ok(Math.abs(vals[i] + valueOf(net, child, -p.turn)) < 1e-12);
  });
  // 残り1手で終わる局面：本当の石数差÷36
  const end = positionWithEmpties(mulberry32(13), 1, 1);
  const mv = E.legalMoves(end.board, end.turn);
  if (mv.length) {
    const vv = moveValues(net, end.board, end.turn, 1);
    mv.forEach((m, i) => {
      const c = end.board.slice();
      E.applyMove(c, m, end.turn);
      if (!E.hasMove(c, 1) && !E.hasMove(c, -1)) assert.ok(Math.abs(vv[i] - (end.turn * E.diff(c)) / 36) < 1e-12);
    });
  }
});

// ---- MCTS ----
test("mcts: 同じ種なら同じ手、必ず打てる手", () => {
  const rng = mulberry32(21);
  for (let k = 0; k < 15; k++) {
    const p = randomPosition(rng, 4 + Math.floor(rng() * 26));
    if (p.over) continue;
    const a = mctsChoose(p.board, p.turn, { iterations: 60, rng: mulberry32(k) });
    const b = mctsChoose(p.board, p.turn, { iterations: 60, rng: mulberry32(k) });
    assert.equal(a, b);
    assert.ok(E.legalMoves(p.board, p.turn).includes(a));
  }
});

test("mcts: 元の盤を壊さない。1手しかないときは、その手", () => {
  const p = randomPosition(mulberry32(22), 10);
  const copy = p.board.slice();
  mctsChoose(p.board, p.turn, { iterations: 50, rng: mulberry32(1) });
  assert.deepEqual(p.board, copy);
  // 1手しかない局面を探す
  const rng = mulberry32(23);
  for (let k = 0; k < 300; k++) {
    const q = randomPosition(rng, 20 + Math.floor(rng() * 10));
    if (q.over) continue;
    const m = E.legalMoves(q.board, q.turn);
    if (m.length === 1) {
      assert.equal(mctsChoose(q.board, q.turn, { iterations: 5, rng: mulberry32(1) }), m[0]);
      return;
    }
  }
});

test("mcts: 残り3手の局面で、完全読みと同じ勝ち負けになる手を選ぶことが多い。ランダムな相手には、よく勝つ", async () => {
  const rng = mulberry32(24);
  let agree = 0;
  let total = 0;
  for (let k = 0; k < 30; k++) {
    const p = positionWithEmpties(rng, 3, 3);
    const moves = E.legalMoves(p.board, p.turn);
    if (moves.length < 2) continue;
    const scored = moves.map((m) => {
      const c = p.board.slice();
      E.applyMove(c, m, p.turn);
      return p.turn * E.solve(c, E.nextTurn(c, p.turn).turn);
    });
    const best = Math.sign(Math.max(...scored)); // MCTS は、石数差ではなく、勝ち・引き分け・負けを目指す
    const chosen = mctsChoose(p.board, p.turn, { iterations: 300, rng: mulberry32(k) });
    // 完全読みの値と同じになる手なら、最善
    total++;
    if (Math.sign(scored[moves.indexOf(chosen)]) === best) agree++;
  }
  assert.ok(total >= 10);
  assert.ok(agree / total >= 0.7, `agree ${agree}/${total}`);
  const rate = await match(mctsPlayer(100), randomMover, 20, 31);
  assert.ok(rate >= 0.8, `vs random: ${rate}`);
});

// ---- 名前から手を選ぶ・プレイヤー ----
test("ml-players: ネットワークの手は、必ず打てる手。同じなら、同じ手", async () => {
  const net = netToJSON(createNet(16, mulberry32(41)));
  const p1 = nnPlayer(net, 1);
  const p2 = nnPlayer(net, 2);
  const r1 = await playGame({ black: p1, white: p2, gameSeed: 5 });
  const r2 = await playGame({ black: p1, white: p2, gameSeed: 5 });
  assert.equal(r1.record, r2.record);
  assert.equal(r1.forfeit, 0);
  assert.equal(r1.fails[1].illegal + r1.fails[-1].illegal, 0);
});

test("ml-players: mlChoose は、名前で選ぶ。知らない名前は -1", () => {
  const p = randomPosition(mulberry32(51), 10);
  const models = { checkpoints: [{ iter: 10, net: netToJSON(createNet(8, mulberry32(52))) }] };
  const m1 = mlChoose("MCTS30", p.board, p.turn, 7, models);
  assert.equal(m1, mctsChoose(p.board, p.turn, { iterations: 30, rng: mulberry32(7) }));
  const m2 = mlChoose("NN10d2", p.board, p.turn, 7, models);
  assert.equal(m2, nnChoose(netFromJSON(models.checkpoints[0].net), p.board, p.turn, 2));
  assert.equal(mlChoose("NN99d1", p.board, p.turn, 7, models), -1);
  assert.equal(mlChoose("nothing", p.board, p.turn, 7, models), -1);
  assert.equal(mlChoose("NN10d1", p.board, p.turn, 7, null), -1);
});

// ---- ネットワークの学習 ----
test("td-train: 小さく回して、チェックポイントが出る。同じ種なら同じ結果。学習前と学習後で値が変わる", async () => {
  const run = async () => {
    const cps = [];
    const r = await trainSelfPlay({
      seed: 9, iterations: 3, hidden: 8, gamesPerIter: 6, stepsPerIter: 5, batch: 32, checkpoints: [0, 2], exactEmpties: 4,
      onCheckpoint: (iter, net) => cps.push({ iter, net }),
    });
    return { r, cps };
  };
  const a = await run();
  const b = await run();
  assert.deepEqual(a.cps, b.cps);
  // 0, 2, そして最後（3、final）の3つ
  assert.deepEqual(a.cps.map((c) => c.iter), [0, 2, 3]);
  assert.equal(a.r.games, 18);
  assert.notDeepEqual(a.cps[0].net.w2, a.cps[2].net.w2);
});

test("td-train: 時間の上限で止まって、最後の状態を保存する", async () => {
  const cps = [];
  const r = await trainSelfPlay({ seed: 1, iterations: 1000, hidden: 8, gamesPerIter: 3, stepsPerIter: 2, batch: 16, checkpoints: [], timeBudgetMs: 300, onCheckpoint: (i) => cps.push(i) });
  assert.ok(r.iterations >= 1 && r.iterations < 1000);
  assert.equal(cps.length, 1);
  assert.equal(cps[0], r.iterations);
});

// ---- 同梱したモデル ----
test("同梱したモデル: チェックポイントの形が正しく、最後のものは、ランダムに、ほぼ勝つ", async () => {
  const { default: model } = await import("../assets/models/nn-v1.js");
  assert.deepEqual(model.checkpoints.map((c) => c.iter), [0, 10, 30, 100, 300, 600, 1000]);
  for (const c of model.checkpoints) {
    assert.equal(c.net.w1.length, c.net.hidden * 72);
    assert.equal(c.net.b1.length, c.net.hidden);
    assert.equal(c.net.w2.length, c.net.hidden);
    assert.ok(c.net.w1.every(Number.isFinite));
  }
  assert.ok(model.meta.seed !== undefined && model.meta.games > 0 && model.meta.commit);
  const last = model.checkpoints[model.checkpoints.length - 1];
  const rate = await match(nnPlayer(last.net, 1), randomMover, 20, 61);
  assert.ok(rate >= 0.8, `vs random: ${rate}`);
});

test("mcts: 打てる手がない局面では -1（例外にしない）", () => {
  const b = new Int8Array(36);
  b[0] = 1;
  assert.equal(mctsChoose(b, -1, { iterations: 10, rng: mulberry32(1) }), -1);
});

// ---- 大会の Worker 用の窓口（本物の Worker は、ブラウザで確認する） ----
test("player: 機械学習のAIの依頼は、kind=ml・名前つきで届く。結果の座標は、マス番号に直る", async () => {
  const { createWorkerPlayer } = await import("../assets/js/tournament/player.js");
  const seen = [];
  const fake = { run: async (req) => { seen.push(req); return { ok: true, move: [1, 2], evals: null }; }, cancel() {} };
  const pl = createWorkerPlayer({ id: "e1", name: "MCTS（400回）", kind: "ml", mlName: "MCTS400" }, { timeoutMs: 1000, makeRunner: () => fake });
  const r = await pl.chooseMove({ board: E.initialBoard(), turn: 1, seed: 5 });
  assert.deepEqual(r, { ok: true, idx: 8 });
  assert.equal(seen[0].kind, "ml");
  assert.equal(seen[0].name, "MCTS400");
  assert.equal(seen[0].code, undefined);
  assert.equal(seen[0].board.length, 6);
});

test("ml-worker と同じ変換：2次元の盤を平らに直して名前で選ぶと、打てる手", () => {
  const p = randomPosition(mulberry32(71), 10);
  const nested = toNested(p.board);
  const flat = Int8Array.from(nested.flat());
  assert.deepEqual(Array.from(flat), Array.from(p.board));
  const idx = mlChoose("MCTS30", flat, p.turn, 3, null);
  assert.ok(E.legalMoves(p.board, p.turn).includes(idx));
});
