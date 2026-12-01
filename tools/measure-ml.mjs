// 機械学習のAI（ネットワーク・辺のモデル・MCTS）の強さを測る：サンプルAIとランダムに、先手・後手を入れ替えて対戦させた、得点の割合（勝ち1、引き分け0.5）。
//   使い方: node tools/measure-ml.mjs [--games 100] [--out assets/models/ml-report.json] [--only nn|edge|mcts]（全部を測ったときだけ、報告が完全になる）
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { playGame } from "../assets/js/tournament/referee.js";
import { hash32, makeOpening } from "../assets/js/tournament/schedule.js";
import { mctsPlayer, nnPlayer, edgePlayer, samplePlayer, randomPlayer } from "../assets/js/ml/ml-players.js";
import { SAMPLE_NAMES } from "../assets/js/engine/samples.js";
import model from "../assets/models/nn-v1.js";
import edgeModel from "../assets/models/edge-v1.js";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const games = Number(args.games ?? 40);
const out = args.out ?? "assets/models/ml-report.json";
const only = args.only ?? "all";

const opponents = [randomPlayer, ...SAMPLE_NAMES.map(samplePlayer)];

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
if (only === "all" || only === "edge") {
  // 辺のパターンを覚えたモデル（EG）と、覚えないモデル（PS）。同じ条件で学習したもの（比べるため）
  for (const [prefix, kind] of [["PS", "pos"], ["EG", "edge"]]) {
    for (const cp of edgeModel.models[kind].checkpoints.filter((c) => [30, 100, 300].includes(c.iter))) {
      for (const depth of [1, 2]) candidates.push({ name: `${prefix}${cp.iter}d${depth}`, player: edgePlayer(cp.model, depth, `${prefix}${cp.iter}d${depth}`) });
    }
  }
}
if (only === "all" || only === "mcts") {
  for (const it of [100, 400, 1600]) candidates.push({ name: `MCTS${it}`, player: mctsPlayer(it) });
}

let report = { games, opponents: opponents.map((o) => o.id), meta: { nn: model.meta, edge: edgeModel.meta }, results: {} };
// 一部だけ測るとき（--only）は、いまの報告（同じ対局数・同じ相手のもの）に、測った行だけを、入れ替える
if (only !== "all" && existsSync(out)) {
  const prev = JSON.parse(readFileSync(out, "utf8"));
  if (prev.games === games && JSON.stringify(prev.opponents) === JSON.stringify(report.opponents)) report = { ...prev, meta: { ...prev.meta, ...report.meta } };
}
for (const c of candidates) {
  const t0 = Date.now();
  const row = {};
  for (let i = 0; i < opponents.length; i++) row[opponents[i].id] = await score(c.player, opponents[i], 1000 + i);
  report.results[c.name] = row;
  console.log(c.name.padEnd(10), opponents.map((o) => `${o.id}:${row[o.id].toFixed(2)}`).join("  "), `(${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
writeFileSync(out, JSON.stringify(report, null, 1) + "\n");
console.log("wrote", out);
