// 機械学習のAI（ネットワーク・辺のモデル・MCTS）の強さを測る：サンプルAIとランダムに、先手・後手を入れ替えて対戦させた、得点の割合（勝ち1、引き分け0.5）。
//   使い方: node tools/measure-ml.mjs [--games 100] [--out assets/models/ml-report.json] [--only nn|edge|mcts]（全部を測ったときだけ、報告が完全になる）
//   相手を1つだけ測り直す（サンプルAIを変えたとき）：--opp AI6。複数のプロセスに分ける：--shard 0/8（k番目 / 全部で n 個）。
//     分けて測ったあと、node tools/measure-ml.mjs --merge 8 で、1つにまとめる（--opp・--out は、分けたときと同じにする）。
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { playGame } from "../assets/js/tournament/referee.js";
import { hash32, makeOpening } from "../assets/js/tournament/schedule.js";
import { mctsPlayer, nnPlayer, edgePlayer, samplePlayer, randomPlayer } from "../assets/js/ml/ml-players.js";
import { SAMPLE_NAMES } from "../assets/js/engine/samples.js";
import model from "../assets/models/nn-v2.js";
import distilled from "../assets/models/nn-v3.js";
import edgeModel from "../assets/models/edge-v1.js";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const games = Number(args.games ?? 40);
const out = args.out ?? "assets/models/ml-report.json";
const only = args.only ?? "all";
const oppOnly = args.opp ?? null;
const shard = args.shard ? args.shard.split("/").map(Number) : null;

const allOpponents = [randomPlayer, ...SAMPLE_NAMES.map(samplePlayer)];
const opponents = oppOnly ? allOpponents.filter((o) => o.id === oppOnly) : allOpponents;

if (args.merge) {
  const prev = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : { games, opponents: allOpponents.map((o) => o.id), results: {} };
  prev.games = games;
  prev.opponents = allOpponents.map((o) => o.id);
  prev.meta = { nn: model.meta, nnl: distilled.meta, edge: edgeModel.meta };
  if (!oppOnly && only === "all") prev.results = {}; // 全部を測り直したときは、古い行を残さない
  for (let k = 0; k < Number(args.merge); k++) {
    const part = JSON.parse(readFileSync(`${out}.part${k}`, "utf8"));
    for (const [name, row] of Object.entries(part)) prev.results[name] = { ...(prev.results[name] || {}), ...row };
  }
  // 表の行の並び：NN → 辺なし（PS）→ 辺あり（EG）→ MCTS。それぞれ、学習の回数・読みの深さの順
  const key = (name) => {
    const m = /^(NNL|NN|PS|EG|MCTS)(\d+)(?:d(\d))?$/.exec(name);
    return m ? [["NN", "NNL", "PS", "EG", "MCTS"].indexOf(m[1]), Number(m[2]), Number(m[3] || 0)] : [9, 0, 0];
  };
  prev.results = Object.fromEntries(Object.entries(prev.results).sort(([a], [b]) => {
    const x = key(a);
    const y = key(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  }));
  writeFileSync(out, JSON.stringify(prev, null, 1) + "\n");
  console.log("merged", args.merge, "parts into", out);
  process.exit(0);
}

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
if (only === "all" || only === "nn") {
  // 強いAI（Lv.6）の対局から学んだネットワーク。読む手数ごとに
  for (const depth of [2, 4, 6]) candidates.push({ name: `NNL${depth}`, player: nnPlayer(distilled.net, depth, `NNL${depth}`) });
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

let report = { games, opponents: allOpponents.map((o) => o.id), meta: { nn: model.meta, nnl: distilled.meta, edge: edgeModel.meta }, results: {} };
// 一部だけ測るとき（--only）は、いまの報告（同じ対局数・同じ相手のもの）に、測った行だけを、入れ替える
if ((only !== "all" || oppOnly) && existsSync(out)) {
  const prev = JSON.parse(readFileSync(out, "utf8"));
  if (prev.games === games && JSON.stringify(prev.opponents) === JSON.stringify(report.opponents)) report = { ...prev, meta: { ...prev.meta, ...report.meta } };
}
const partRows = {};
for (const [ci, c] of candidates.entries()) {
  if (shard && ci % shard[1] !== shard[0]) continue;
  const t0 = Date.now();
  const row = {};
  // 乱数の種は、相手の番号（random が0、AI1 が1、…）で決める。相手を1つだけ測るときも、同じ種になる
  for (const o of opponents) row[o.id] = await score(c.player, o, 1000 + allOpponents.indexOf(o));
  report.results[c.name] = { ...(report.results[c.name] || {}), ...row };
  partRows[c.name] = row;
  console.log(c.name.padEnd(10), opponents.map((o) => `${o.id}:${row[o.id].toFixed(2)}`).join("  "), `(${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
if (shard) {
  // 分けて測っているときは、自分の分だけを、別のファイルに書く（あとで --merge でまとめる）
  writeFileSync(`${out}.part${shard[0]}`, JSON.stringify(partRows));
  console.log("wrote", `${out}.part${shard[0]}`);
} else {
  writeFileSync(out, JSON.stringify(report, null, 1) + "\n");
  console.log("wrote", out);
}
