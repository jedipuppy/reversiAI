// 辺のパターンのモデルを、自己対戦で学習して、チェックポイントを assets/models/edge-v1.js に書き出す。
// 「辺のパターンも覚えるモデル（edge）」と、「マスの種類の点数だけのモデル（pos）」を、同じ条件で学習する（比べるため）。
//   使い方: node tools/train-edge.mjs [--iterations 300] [--seed 1] [--minutes 20] [--out assets/models/edge-v1.js]
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { trainSelfPlay, edgeLearner, DEFAULTS } from "../assets/js/ml/td-train.js";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const iterations = Number(args.iterations ?? 300);
const seed = Number(args.seed ?? 1);
const minutes = Number(args.minutes ?? 20);
const out = args.out ?? "assets/models/edge-v1.js";
const schedule = [0, 10, 30, 100, 300, 600, 1000].filter((n) => n <= iterations);
let commit = "unknown";
try {
  commit = execFileSync("git", ["-c", "safe.directory=*", "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
} catch {}

const config = { gamesPerIter: 100, stepsPerIter: 60, batch: 256, bufferMax: 200000, lr0: 0.02, lr1: 0.004, exactEmpties: 8, playDepth: 1 };
const models = {};
let totalGames = 0;
const t0 = Date.now();
for (const kind of ["pos", "edge"]) {
  const checkpoints = [];
  const r = await trainSelfPlay({
    seed, iterations, checkpoints: schedule, timeBudgetMs: (minutes * 60 * 1000) / 2, learner: edgeLearner(kind), ...config,
    onIter: (s) => { if (s.iter % 25 === 0) console.log(`${kind} iter ${s.iter} games ${s.games} loss ${s.loss.toFixed(4)} ${(s.elapsedMs / 1000).toFixed(0)}s`); },
    onCheckpoint: (iter, model, s) => { checkpoints.push({ iter, games: s.games, seconds: Math.round(s.elapsedMs / 1000), model }); },
  });
  models[kind] = { checkpoints, iterations: r.iterations, games: r.games };
  totalGames += r.games;
}
const meta = {
  description: "6x6 reversi edge-pattern model (729 edge patterns + positional class weights), trained by self-play; pos = positional only (ablation)",
  seed, iterations, games: totalGames, seconds: Math.round((Date.now() - t0) / 1000), commit, config: { ...DEFAULTS, ...config },
};
const body = "// 自動生成: node tools/train-edge.mjs （手で編集しない）\nexport default " + JSON.stringify({ meta, models }) + ";\n";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, body);
console.log(`wrote ${out} (${(body.length / 1024).toFixed(0)} KB), ${totalGames} games, ${meta.seconds}s`);
