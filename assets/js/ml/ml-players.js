// 機械学習のAI（MCTS、評価表の進化の結果、ネットワーク）を、審判（referee.js）の player の形で使う部品。
// Worker の中でも、Node（テスト・学習・測定）の中でも、同じものが動く。
import { engine } from "../game.js";
import { engineFor, sizeOfBoard } from "../engine/engine.js";
import { mulberry32 } from "../engine/prng.js";
import { mctsChoose } from "./mcts.js";
import { tableChoose } from "./table-ai.js";
import { netFromJSON, moveValuesWith, valueOf as netValue, searchMoveNet } from "./mlp.js";
import { modelFromJSON as edgeFromJSON, valueOf as edgeValueOf } from "./edge-model.js";
import { runAI } from "../ai-core.js";

export const MCTS_NAMES = ["MCTS100", "MCTS400", "MCTS1600"];

// 終盤の完全読み：空きが maxEmpties 以下なら、すべての手を最後まで読み切って、石数差がいちばん大きくなる手（同じなら、マス番号の小さいほう）。
// 空きがそれより多いときは -1（評価値で選ぶ）。
export function exactChoose(board, turn, maxEmpties) {
  const engine = engineFor(sizeOfBoard(board)); // 盤の大きさは、盤の長さから（6×6 でも 8×8 でも動く）
  const n = engine.n;
  if (!maxEmpties || engine.count(board)[2] > maxEmpties) return -1;
  const moves = engine.legalMoves(board, turn);
  let bi = 0;
  let bv = -Infinity;
  for (let i = 0; i < moves.length; i++) {
    const child = board.slice();
    engine.applyMove(child, moves[i], turn);
    const next = engine.nextTurn(child, turn).turn;
    // 2手め以降は、「いまの最善より、よいか」だけが分かる窓で読む（そのほうが速い。選ぶ手は、同じ）
    const v = i === 0 ? turn * engine.solve(child, next) : turn * (turn === 1 ? engine.solve(child, next, bv, n) : engine.solve(child, next, -n, -bv));
    if (v > bv) { bv = v; bi = i; }
  }
  return moves[bi];
}

// 辺のモデルで、最も価値の高い手（同じ価値なら、マス番号の小さいほう）。depth は、読む手数（1か2）
export function edgeChoose(model, board, turn, depth) {
  const moves = engine.legalMoves(board, turn);
  const vals = moveValuesWith((b, t) => edgeValueOf(model, b, t), board, turn, depth);
  let bi = 0;
  for (let i = 1; i < vals.length; i++) if (vals[i] > vals[bi] + 1e-12) bi = i;
  return moves[bi];
}

// ネットワークが、終盤を完全読みに切りかえる、空きマスの数（これ以下は、評価値ではなく、最後まで読み切る）
export const NN_EXACT_EMPTIES = 14;
// 盤の大きさごと（8×8 は、1手の時間が 6×6 と同じくらいになる数。AI6（めいじん）の読み切りも、同じ 14 まで）
//   完全読み（engine.js の solve）を速くしたので、8×8 は 12 から 14 に増やした（1手の時間は、ほぼ同じ。12 の NN に 0.555 ± 0.025、400局）。16 は、最悪の1手が 1 秒を超える。
export const NN_EXACT_BY_SIZE = { 6: NN_EXACT_EMPTIES, 8: 14 };

// ネットワークで、最も価値の高い手（同じ価値なら、マス番号の小さいほう）。depth は、読む手数（1か2）。終盤（空き14以下、8×8 は NN_EXACT_BY_SIZE）は、完全読み。
export function nnChoose(net, board, turn, depth) {
  const exact = exactChoose(board, turn, NN_EXACT_BY_SIZE[sizeOfBoard(board)]);
  if (exact >= 0) return exact;
  return searchMoveNet(net, board, turn, depth);
}

const wrap = (id, fn) => ({ id, chooseMove: async (ctx) => ({ ok: true, idx: fn(ctx) }) });

// サンプルAI（AI1〜AI6）と、ランダムに打つ相手。Math.random を、対局ごとの種に入れ替えて使う（同じ種なら、同じ手）。
export const samplePlayer = (name) => ({
  id: name,
  async chooseMove({ board, turn, seed }) {
    const orig = Math.random;
    Math.random = mulberry32(seed);
    try {
      const r = runAI({ kind: "sample", name, board, turn, seed });
      return { ok: true, idx: r.move[0] * sizeOfBoard(board) + r.move[1] };
    } finally {
      Math.random = orig;
    }
  },
});
export const randomPlayer = {
  id: "random",
  chooseMove: async ({ board, turn, seed }) => {
    const m = engineFor(sizeOfBoard(board)).legalMoves(board, turn);
    return { ok: true, idx: m[Math.floor(mulberry32(seed)() * m.length)] };
  },
};

export const mctsPlayer = (iterations) => wrap(`MCTS${iterations}`, ({ board, turn, seed }) => mctsChoose(board, turn, { iterations, rng: mulberry32(seed) }));
export const tablePlayer = (theta, id = "table") => wrap(id, ({ board, turn, seed }) => tableChoose(board, turn, theta, mulberry32(seed)));
export const nnPlayer = (netJson, depth, id) => {
  const net = netFromJSON(netJson);
  return wrap(id || `NN-d${depth}`, ({ board, turn }) => nnChoose(net, board, turn, depth));
};

export const edgePlayer = (modelJson, depth, id) => {
  const model = edgeFromJSON(modelJson);
  return wrap(id || `EG-d${depth}`, ({ board, turn }) => edgeChoose(model, board, turn, depth));
};

// 名前（"MCTS400"、"NN150d2"（自己対戦のネットワーク）、"NNL6"（Lv.6の対局から学んだネットワーク、6手読み）、"EG300d2"（辺のパターン）、"PS300d2"（辺なし））から、手を選ぶ。
//   models = { distilled, distilled8（強いAIの対局から学んだネットワーク。6×6・8×8）、checkpoints: [{ iter, net }]（ネットワーク）、edge: { edge: { checkpoints: [{ iter, model }] }, pos: { ... } }（辺のモデル）}
//   戻り値：マス番号。名前が分からなければ、-1。
const netCache = new WeakMap();
const edgeCache = new WeakMap();
export function mlChoose(name, board, turn, seed, models) {
  let m = /^MCTS(\d+)$/.exec(name);
  if (m) return mctsChoose(board, turn, { iterations: Number(m[1]), rng: mulberry32(seed) });
  m = /^NNL([1-9])$/.exec(name); // 強いAI（Lv.6）の対局から学んだネットワーク。数字は、読む手数。盤の大きさ（盤の長さ）で、6×6 用（distilled）か 8×8 用（distilled8）かを選ぶ
  const dist = models && (sizeOfBoard(board) === 8 ? models.distilled8 : models.distilled);
  if (m && dist) {
    let net = netCache.get(dist);
    if (!net) {
      net = netFromJSON(dist);
      netCache.set(dist, net);
    }
    return nnChoose(net, board, turn, Number(m[1]));
  }
  m = /^NN(\d+)d([1-9])$/.exec(name);
  if (m && models && models.checkpoints) {
    const cp = models.checkpoints.find((c) => c.iter === Number(m[1]));
    if (!cp) return -1;
    let net = netCache.get(cp);
    if (!net) {
      net = netFromJSON(cp.net);
      netCache.set(cp, net);
    }
    return nnChoose(net, board, turn, Number(m[2]));
  }
  m = /^(EG|PS)(\d+)d([12])$/.exec(name);
  if (m && models && models.edge) {
    const group = models.edge[m[1] === "EG" ? "edge" : "pos"];
    const cp = group && group.checkpoints.find((c) => c.iter === Number(m[2]));
    if (!cp) return -1;
    let model = edgeCache.get(cp);
    if (!model) {
      model = edgeFromJSON(cp.model);
      edgeCache.set(cp, model);
    }
    return edgeChoose(model, board, turn, Number(m[3]));
  }
  return -1;
}
