// 自己対戦による強化学習（ネットワークも、辺のモデルも、同じやり方で学習する）。
//
//   1. いまのモデルで、自分自身と対戦する（1手読み。たまにランダムな手＝探索）。最初の数手は、ランダム。
//   2. 対局に出てきた各局面に、目標値をつける：
//        ・終盤（空き exactEmpties 個以下）：最後まで読み切った、本当の石数差÷36
//        ・それ以外：その対局の、実際の最終石数差÷36（手番の側から見て）
//   3. 目標値に近づくように、モデルを更新する（直近の局面の、ためておいた分からランダムに）。
//   これを繰り返すと、「どの局面が有利か」を、モデルが、自分の対局の結果から覚えていく。
//
// 「モデル」は learner（学習する部品）として渡す：
//   { init(rng), valueFn(盤, 手番), makeSample(盤, 手番, y), train(samples, lr), toJSON() }
import { engine } from "../game.js";
import { mulberry32 } from "../engine/prng.js";
import { createNet, createAdam, trainBatch, activeInputs, valueOf, moveValuesWith, netToJSON, N_CELLS } from "./mlp.js";
import * as edge from "./edge-model.js";
import * as nn2 from "./mlp2.js";

export const DEFAULTS = {
  hidden: 64,
  gamesPerIter: 100,
  stepsPerIter: 60,
  batch: 128,
  bufferMax: 80000,
  exactEmpties: 8,
  openingRandomPlies: 2,
  playDepth: 1, // 自己対戦で、何手先まで読むか（1：打った直後の局面を、評価するだけ）
  epsilon0: 0.15,
  epsilon1: 0.03,
  lr0: 0.003,
  lr1: 0.0005,
};

// ニューラルネットワーク（72 → 中間 → 1）
export function mlpLearner(hidden = DEFAULTS.hidden) {
  let net = null;
  let adam = null;
  return {
    kind: "mlp",
    init(rng) {
      net = createNet(hidden, rng);
      adam = createAdam(net);
    },
    valueFn: (b, t) => valueOf(net, b, t),
    makeSample(board, turn, y) {
      const active = new Int32Array(N_CELLS);
      return { active, n: activeInputs(board, turn, active), y };
    },
    train: (samples, lr) => trainBatch(net, adam, samples, lr),
    toJSON: () => netToJSON(net),
  };
}

// ニューラルネットワーク第2版（盤面＋打てる場所＋進み具合 → 中間層1〜2つ）。
//   augment：1つの局面から作る、回した盤の数（1〜8。1は、回さない）
export function mlp2Learner({ hidden = 64, hidden2 = 32, augment = 1 } = {}) {
  let net = null;
  let adam = null;
  let rng = null;
  return {
    kind: "mlp2",
    init(r) {
      rng = r;
      net = nn2.createNet(hidden, hidden2, r);
      adam = nn2.createAdam(net);
    },
    valueFn: (b, t) => nn2.valueOf(net, b, t),
    makeSample(board, turn, y) {
      const out = [];
      // 回し方を、乱数で、重ならないように選ぶ（augment が1のときは、回さない）
      const order = [0, 1, 2, 3, 4, 5, 6, 7];
      if (augment > 1) for (let i = 7; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (let k = 0; k < augment; k++) {
        const active = new Int32Array(nn2.MAX_ACTIVE);
        out.push({ active, n: nn2.activeInputs(board, turn, active, order[k]), y });
      }
      return out;
    },
    train: (samples, lr) => nn2.trainBatch(net, adam, samples, lr),
    toJSON: () => nn2.netToJSON(net),
  };
}

// 辺のパターンのモデル。kind: "edge"（辺のパターンも覚える）か "pos"（マスの種類の点数だけ）
export function edgeLearner(kind = "edge") {
  let model = null;
  let adam = null;
  return {
    kind,
    init() {
      model = edge.createEdgeModel(kind);
      adam = edge.createAdam(model);
    },
    valueFn: (b, t) => edge.valueOf(model, b, t),
    makeSample(board, turn, y) {
      const active = new Int32Array(edge.MAX_ACTIVE);
      return { active, n: edge.features(board, turn, active, kind === "edge"), y };
    },
    train: (samples, lr) => edge.trainBatch(model, adam, samples, lr),
    toJSON: () => edge.modelToJSON(model),
  };
}

// 価値がいちばん高い手（同じ価値の中から、乱数で選ぶ。学習の最初は、全部同じ価値なので、偏らないように）
function pickGreedy(learner, board, turn, rng, depth = 1) {
  const moves = engine.legalMoves(board, turn);
  const vals = moveValuesWith(learner.valueFn, board, turn, depth);
  let best = -Infinity;
  for (const v of vals) if (v > best) best = v;
  const ties = [];
  for (let i = 0; i < vals.length; i++) if (vals[i] >= best - 1e-12) ties.push(i);
  return moves[ties[Math.floor(rng() * ties.length)]];
}

function selfPlayGame(learner, rng, eps, openingRandomPlies, depth = 1) {
  let board = engine.initialBoard();
  let turn = 1;
  const rec = [];
  let ply = 0;
  for (;;) {
    const moves = engine.legalMoves(board, turn);
    rec.push({ board: board.slice(), turn });
    const idx = ply < openingRandomPlies || rng() < eps ? moves[Math.floor(rng() * moves.length)] : pickGreedy(learner, board, turn, rng, depth);
    engine.applyMove(board, idx, turn);
    const nt = engine.nextTurn(board, turn);
    if (nt.over) break;
    turn = nt.turn;
    ply++;
  }
  return { rec, diff: engine.diff(board) };
}

// 学習する。learner を渡さなければ、ネットワーク（hidden 個の中間層）。
//   iterations: 学習の回数。checkpoints: 保存する回数の一覧（0 は、学習前）。onCheckpoint(iter, json, stats)、onIter(stats)
//   timeBudgetMs: 時間の上限（超えたら、そこで止めて、最後の保存をする）
export async function trainSelfPlay({ seed = 1, iterations = 100, checkpoints = [], onCheckpoint = () => {}, onIter = () => {}, timeBudgetMs = Infinity, isCancelled = () => false, learner = null, ...config }) {
  const cfg = { ...DEFAULTS, ...config };
  const L = learner || mlpLearner(cfg.hidden);
  const rng = mulberry32(seed);
  L.init(rng);
  const cps = new Set(checkpoints);
  const buffer = [];
  let games = 0;
  const t0 = Date.now();
  if (cps.has(0)) await onCheckpoint(0, L.toJSON(), { games: 0, elapsedMs: 0 });
  let lastIter = 0;
  for (let it = 1; it <= iterations; it++) {
    if (isCancelled() || Date.now() - t0 > timeBudgetMs) break;
    const frac = (it - 1) / Math.max(1, iterations - 1);
    const eps = cfg.epsilon0 + (cfg.epsilon1 - cfg.epsilon0) * frac;
    const lr = cfg.lr0 + (cfg.lr1 - cfg.lr0) * frac;
    for (let g = 0; g < cfg.gamesPerIter; g++) {
      const { rec, diff } = selfPlayGame(L, rng, eps, cfg.openingRandomPlies, cfg.playDepth);
      games++;
      for (const { board, turn } of rec) {
        const empties = engine.count(board)[2];
        const y = empties <= cfg.exactEmpties ? (turn * engine.solve(board.slice(), turn)) / 36 : (turn * diff) / 36;
        const sample = L.makeSample(board, turn, Math.max(-1, Math.min(1, y)));
        if (Array.isArray(sample)) for (const s of sample) buffer.push(s);
        else buffer.push(sample);
      }
    }
    if (buffer.length > cfg.bufferMax) buffer.splice(0, buffer.length - cfg.bufferMax);
    let loss = 0;
    for (let s = 0; s < cfg.stepsPerIter; s++) {
      const batch = [];
      for (let k = 0; k < cfg.batch; k++) batch.push(buffer[Math.floor(rng() * buffer.length)]);
      loss += L.train(batch, lr);
    }
    lastIter = it;
    const stats = { iter: it, games, loss: loss / cfg.stepsPerIter, epsilon: eps, lr, buffer: buffer.length, elapsedMs: Date.now() - t0 };
    await onIter(stats);
    if (cps.has(it)) await onCheckpoint(it, L.toJSON(), stats);
  }
  // 時間の上限や中止で止まったときも、最後の状態を保存する
  if (lastIter > 0 && !cps.has(lastIter)) await onCheckpoint(lastIter, L.toJSON(), { iter: lastIter, games, elapsedMs: Date.now() - t0, final: true });
  return { model: L.toJSON(), net: L.toJSON(), iterations: lastIter, games, elapsedMs: Date.now() - t0 };
}
