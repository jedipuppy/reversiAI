// ネットワークの学習：自己対戦による強化学習。
//
//   1. いまのネットで、自分自身と対戦する（1手読み。たまにランダムな手＝探索）。最初の数手は、ランダム。
//   2. 対局に出てきた各局面に、目標値をつける：
//        ・終盤（空き exactEmpties 個以下）：最後まで読み切った、本当の石数差÷36
//        ・それ以外：その対局の、実際の最終石数差÷36（手番の側から見て）
//   3. 目標値に近づくように、ネットを更新する（直近の局面の、ためておいた分からランダムに）。
//   これを繰り返すと、「どの局面が有利か」を、ネットが、自分の対局の結果から覚えていく。
import { engine } from "../game.js";
import { mulberry32 } from "../engine/prng.js";
import { createNet, createAdam, trainBatch, activeInputs, moveValues, netToJSON, N_CELLS } from "./mlp.js";

export const DEFAULTS = {
  hidden: 64,
  gamesPerIter: 100,
  stepsPerIter: 60,
  batch: 128,
  bufferMax: 80000,
  exactEmpties: 8,
  openingRandomPlies: 2,
  epsilon0: 0.15,
  epsilon1: 0.03,
  lr0: 0.003,
  lr1: 0.0005,
};

function selfPlayGame(net, rng, eps, openingRandomPlies) {
  let board = engine.initialBoard();
  let turn = 1;
  const rec = [];
  let ply = 0;
  for (;;) {
    const moves = engine.legalMoves(board, turn);
    rec.push({ board: board.slice(), turn });
    let idx;
    if (ply < openingRandomPlies || rng() < eps) {
      idx = moves[Math.floor(rng() * moves.length)];
    } else {
      const vals = moveValues(net, board, turn, 1);
      let bi = 0;
      for (let i = 1; i < vals.length; i++) if (vals[i] > vals[bi] + 1e-12) bi = i;
      idx = moves[bi];
    }
    engine.applyMove(board, idx, turn);
    const nt = engine.nextTurn(board, turn);
    if (nt.over) break;
    turn = nt.turn;
    ply++;
  }
  return { rec, diff: engine.diff(board) };
}

// config: 上の DEFAULTS を上書きできる。iterations: 学習の回数。
//   checkpoints: 保存する回数の一覧（0 は、学習前）。onCheckpoint(iter, netJSON, stats)、onIter(stats)
//   timeBudgetMs: 時間の上限（超えたら、そこで止めて、最後の保存をする）
export async function trainSelfPlay({ seed = 1, iterations = 100, checkpoints = [], onCheckpoint = () => {}, onIter = () => {}, timeBudgetMs = Infinity, isCancelled = () => false, ...config }) {
  const cfg = { ...DEFAULTS, ...config };
  const rng = mulberry32(seed);
  const net = createNet(cfg.hidden, rng);
  const adam = createAdam(net);
  const cps = new Set(checkpoints);
  const buffer = [];
  let games = 0;
  const t0 = Date.now();
  if (cps.has(0)) await onCheckpoint(0, netToJSON(net), { games: 0, elapsedMs: 0 });
  let lastIter = 0;
  for (let it = 1; it <= iterations; it++) {
    if (isCancelled() || Date.now() - t0 > timeBudgetMs) break;
    const frac = (it - 1) / Math.max(1, iterations - 1);
    const eps = cfg.epsilon0 + (cfg.epsilon1 - cfg.epsilon0) * frac;
    const lr = cfg.lr0 + (cfg.lr1 - cfg.lr0) * frac;
    for (let g = 0; g < cfg.gamesPerIter; g++) {
      const { rec, diff } = selfPlayGame(net, rng, eps, cfg.openingRandomPlies);
      games++;
      for (const { board, turn } of rec) {
        const empties = engine.count(board)[2];
        const y = empties <= cfg.exactEmpties ? (turn * engine.solve(board.slice(), turn)) / 36 : (turn * diff) / 36;
        const active = new Int32Array(N_CELLS);
        const n = activeInputs(board, turn, active);
        buffer.push({ active, n, y: Math.max(-1, Math.min(1, y)) });
      }
    }
    if (buffer.length > cfg.bufferMax) buffer.splice(0, buffer.length - cfg.bufferMax);
    let loss = 0;
    for (let s = 0; s < cfg.stepsPerIter; s++) {
      const batch = [];
      for (let k = 0; k < cfg.batch; k++) batch.push(buffer[Math.floor(rng() * buffer.length)]);
      loss += trainBatch(net, adam, batch, lr);
    }
    lastIter = it;
    const stats = { iter: it, games, loss: loss / cfg.stepsPerIter, epsilon: eps, lr, buffer: buffer.length, elapsedMs: Date.now() - t0 };
    await onIter(stats);
    if (cps.has(it)) await onCheckpoint(it, netToJSON(net), stats);
  }
  // 時間の上限や中止で止まったときも、最後の状態を保存する
  if (lastIter > 0 && !cps.has(lastIter)) await onCheckpoint(lastIter, netToJSON(net), { iter: lastIter, games, elapsedMs: Date.now() - t0, final: true });
  return { net: netToJSON(net), iterations: lastIter, games, elapsedMs: Date.now() - t0 };
}
