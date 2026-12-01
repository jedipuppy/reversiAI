// 評価表の進化を、Node で試す（画面なし）。訓練の相手・確認の相手・世代数を変えて、強さと時間を確かめる。
//   使い方: node tools/evolve-demo.mjs [--seed 1] [--generations 40] [--train AI1,AI2] [--held AI3] [--games 30] [--evalgames 40]
import { evolve } from "../assets/js/ml/evolve.js";
import { tablePlayer, samplePlayer } from "../assets/js/ml/ml-players.js";
import { roundParams } from "../assets/js/ml/table-ai.js";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const sample = (name) => ({ id: name, make: () => samplePlayer(name) });
const list = (s) => String(s).split(",").map(sample);
const t0 = Date.now();
const r = await evolve({
  seed: Number(args.seed ?? 1), generations: Number(args.generations ?? 40), lambda: Number(args.lambda ?? 8),
  init: [0, 0, 0, 0, 0, 0, 1], makePlayer: (t) => tablePlayer(t), train: list(args.train ?? "AI1,AI2"), heldOut: list(args.held ?? "AI3"),
  games: Number(args.games ?? 30), evalGames: Number(args.evalgames ?? 40),
  onGen: (e) => { if (e.gen % 5 === 0) console.log(`gen ${String(e.gen).padStart(3)}  train ${e.train.toFixed(2)}  held-out ${e.heldOut === undefined ? '-' : e.heldOut.toFixed(2)}  theta ${JSON.stringify(e.theta)}  ${((Date.now() - t0) / 1000).toFixed(0)}s`); },
});
console.log("final", JSON.stringify(roundParams(r.theta)));
