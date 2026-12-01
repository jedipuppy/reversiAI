// 機械学習のAI（MCTS、評価表の進化の結果、ネットワーク）を、審判（referee.js）の player の形で使う部品。
// Worker の中でも、Node（テスト・学習・測定）の中でも、同じものが動く。
import { engine } from "../game.js";
import { mulberry32 } from "../engine/prng.js";
import { mctsChoose } from "./mcts.js";
import { tableChoose } from "./table-ai.js";
import { netFromJSON, moveValues } from "./mlp.js";
import { SAMPLES } from "../engine/samples.js";
import { toNested } from "../engine/legacy.js";

export const MCTS_NAMES = ["MCTS100", "MCTS400", "MCTS1600"];

// ネットで、最も価値の高い手（同じ価値なら、マス番号の小さいほう）。depth は、読む手数（1か2）
export function nnChoose(net, board, turn, depth) {
  const moves = engine.legalMoves(board, turn);
  const vals = moveValues(net, board, turn, depth);
  let bi = 0;
  for (let i = 1; i < vals.length; i++) if (vals[i] > vals[bi] + 1e-12) bi = i;
  return moves[bi];
}

const wrap = (id, fn) => ({ id, chooseMove: async (ctx) => ({ ok: true, idx: fn(ctx) }) });

// サンプルAI（AI1〜AI6）と、ランダムに打つ相手。Math.random を、対局ごとの種に入れ替えて使う（同じ種なら、同じ手）。
export const samplePlayer = (name) => ({
  id: name,
  async chooseMove({ board, turn, seed }) {
    const orig = Math.random;
    Math.random = mulberry32(seed);
    try {
      const o = SAMPLES[name](toNested(board), turn);
      return { ok: true, idx: o[0][0] * 6 + o[0][1] };
    } finally {
      Math.random = orig;
    }
  },
});
export const randomPlayer = {
  id: "random",
  chooseMove: async ({ board, turn, seed }) => {
    const m = engine.legalMoves(board, turn);
    return { ok: true, idx: m[Math.floor(mulberry32(seed)() * m.length)] };
  },
};

export const mctsPlayer = (iterations) => wrap(`MCTS${iterations}`, ({ board, turn, seed }) => mctsChoose(board, turn, { iterations, rng: mulberry32(seed) }));
export const tablePlayer = (theta, id = "table") => wrap(id, ({ board, turn, seed }) => tableChoose(board, turn, theta, mulberry32(seed)));
export const nnPlayer = (netJson, depth, id) => {
  const net = netFromJSON(netJson);
  return wrap(id || `NN-d${depth}`, ({ board, turn }) => nnChoose(net, board, turn, depth));
};

// 名前（"MCTS400"、"NN150d2"）から、手を選ぶ。models = { checkpoints: [{ iter, net }] }（ネットワークの保存データ）
//   戻り値：マス番号。名前が分からなければ、-1。
const netCache = new WeakMap();
export function mlChoose(name, board, turn, seed, models) {
  let m = /^MCTS(\d+)$/.exec(name);
  if (m) return mctsChoose(board, turn, { iterations: Number(m[1]), rng: mulberry32(seed) });
  m = /^NN(\d+)d([12])$/.exec(name);
  if (m && models) {
    const cp = models.checkpoints.find((c) => c.iter === Number(m[1]));
    if (!cp) return -1;
    let net = netCache.get(cp);
    if (!net) {
      net = netFromJSON(cp.net);
      netCache.set(cp, net);
    }
    return nnChoose(net, board, turn, Number(m[2]));
  }
  return -1;
}
