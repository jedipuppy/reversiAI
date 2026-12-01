// 機械学習のAIの強さを測る：サンプルAI（AI1〜AI5）とランダムに、先手・後手を入れ替えて対戦させた、得点の割合（勝ち1、引き分け0.5）。
//   使い方: node tools/measure-ml.mjs [--games 40] [--out assets/models/nn-v1-report.json] [--only nn|mcts|table]
import { writeFileSync } from "node:fs";
import { SAMPLES } from "../assets/js/engine/samples.js";
import { toNested } from "../assets/js/engine/legacy.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { engine } from "../assets/js/game.js";
import { playGame } from "../assets/js/tournament/referee.js";
import { hash32, makeOpening } from "../assets/js/tournament/schedule.js";
import { mctsPlayer, nnPlayer } from "../assets/js/ml/ml-players.js";
import model from "../assets/models/nn-v1.js";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const games = Number(args.games ?? 40);
const out = args.out ?? "assets/models/nn-v1-report.json";
const only = args.only ?? "all";

const sample = (name) => ({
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
const random = {
  id: "random",
  chooseMove: async ({ board, turn, seed }) => {
    const m = engine.legalMoves(board, turn);
    return { ok: true, idx: m[Math.floor(mulberry32(seed)() * m.length)] };
  },
};
const opponents = [random, ...["AI1", "AI2", "AI3", "AI4", "AI5"].map(sample)];

async function score(me, opp, seed) {
  let pts = 0;
  for (let g = 0; g < games; g++) {
    const meBlack = g % 2 === 0;
    const opening = makeOpening(hash32(seed, g >> 1), 4);
    const res = await playGame({ black: meBlack ? me : opp, white: meBlack ? opp : me, opening, gameSeed: hash32(seed, g, 9) });
    const d = meBlack ? res.diff : -res.diff;
    pts += d > 0 ? 1 : d === 0 ? 0.5 : 0;
  }
  return Math.round((pts / games) * 1000) / 1000;
}

const candidates = [];
if (only === "all" || only === "nn") {
  for (const cp of model.checkpoints) for (const depth of [1, 2]) candidates.push({ name: `NN${cp.iter}d${depth}`, player: nnPlayer(cp.net, depth, `NN${cp.iter}d${depth}`), cp: cp.iter, depth });
}
if (only === "all" || only === "mcts") {
  for (const it of [100, 400, 1600]) candidates.push({ name: `MCTS${it}`, player: mctsPlayer(it) });
}

const report = { games, opponents: opponents.map((o) => o.id), meta: model.meta, results: {} };
for (const c of candidates) {
  const t0 = Date.now();
  const row = {};
  for (let i = 0; i < opponents.length; i++) row[opponents[i].id] = await score(c.player, opponents[i], 1000 + i);
  report.results[c.name] = row;
  console.log(c.name.padEnd(10), opponents.map((o) => `${o.id}:${row[o.id].toFixed(2)}`).join("  "), `(${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
writeFileSync(out, JSON.stringify(report, null, 1) + "\n");
console.log("wrote", out);
