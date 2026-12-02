// ネットワークを、自己対戦で学習して、チェックポイントを assets/models/nn-v2.js に書き出す。
//   使い方: node tools/train-nn.mjs [--iterations 600] [--seed 1] [--minutes 120] [--hidden 64] [--hidden2 32] [--augment 4] [--play-depth 2] [--exact 12] [--out assets/models/nn-v2.js]
//   同じ種・同じ設定なら、同じ結果になる（時間の上限で途中で止まった場合を除く）。
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { trainSelfPlay, DEFAULTS } from "../assets/js/ml/td-train.js";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const iterations = Number(args.iterations ?? 600);
const seed = Number(args.seed ?? 1);
const minutes = Number(args.minutes ?? 120);
const config = {
  hidden: Number(args.hidden ?? DEFAULTS.hidden),
  hidden2: Number(args.hidden2 ?? DEFAULTS.hidden2),
  augment: Number(args.augment ?? DEFAULTS.augment),
  playDepth: Number(args["play-depth"] ?? DEFAULTS.playDepth),
  exactEmpties: Number(args.exact ?? DEFAULTS.exactEmpties),
};
const out = args.out ?? "assets/models/nn-v2.js";
const schedule = [0, 10, 30, 100, 300, 600, 1000].filter((n) => n <= iterations);

let commit = "unknown";
try {
  commit = execFileSync("git", ["-c", "safe.directory=*", "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
} catch {}

const checkpoints = [];
const t0 = Date.now();
const result = await trainSelfPlay({
  seed, iterations, ...config, checkpoints: schedule, timeBudgetMs: minutes * 60 * 1000,
  onIter: (s) => {
    if (s.iter % 10 === 0) console.log(`iter ${s.iter}  games ${s.games}  loss ${s.loss.toFixed(4)}  eps ${s.epsilon.toFixed(3)}  ${(s.elapsedMs / 1000).toFixed(0)}s`);
  },
  onCheckpoint: (iter, net, s) => {
    checkpoints.push({ iter, games: s.games, seconds: Math.round(s.elapsedMs / 1000), net });
    console.log(`checkpoint ${iter} (games ${s.games})`);
  },
});

const meta = {
  description: "6x6 reversi value network (152 inputs: stones, legal squares, phase; 2 hidden layers), trained by self-play (2-ply, epsilon-greedy, 8-fold symmetry augmentation, final-score targets, exact-solve targets in the endgame)",
  seed, hidden: config.hidden, hidden2: config.hidden2, iterations: result.iterations, games: result.games, seconds: Math.round((Date.now() - t0) / 1000),
  stoppedByTimeBudget: result.iterations < iterations, commit, config: { ...DEFAULTS, ...config },
};
const body = "// 自動生成: node tools/train-nn.mjs （手で編集しない）\n" + "export default " + JSON.stringify({ meta, checkpoints }) + ";\n";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, body);
console.log(`wrote ${out} (${(body.length / 1024).toFixed(0)} KB), ${meta.games} games, ${meta.seconds}s`);
