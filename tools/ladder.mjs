// サンプルAIの総当たり戦。v1（昔のコード）と新しいエンジンで、強さの順番と1手の時間を比べる。
//   使い方: node tools/ladder.mjs <old|new> <1組あたりの対局数> [AI名,AI名,...] [出力のJSON]
//   例:     node tools/ladder.mjs new 40 AI1,AI2,AI3,AI4,AI5,AI6 out.json
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { E, nested, loadV1 } from "../tests/helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { SAMPLES } from "../assets/js/engine/samples.js";

const [engineKind = "new", gamesArg = "20", namesArg = "AI1,AI2,AI3,AI4,AI5,AI6", outPath] = process.argv.slice(2);
const gamesPerPair = parseInt(gamesArg, 10);
const names = namesArg.split(",");

let raw = null;
if (engineKind === "old") raw = loadV1({ patched: false });

const aiFn = (name) =>
  engineKind === "old" ? (b, t) => raw.call(`othello_AI.${name}`, b, t) : (b, t) => SAMPLES[name](b, t);
const seedRandom = (seed) => {
  if (engineKind === "old") raw.seed(seed);
  else Math.random = mulberry32(seed);
};

const stats = Object.fromEntries(names.map((n) => [n, { moves: 0, totalMs: 0, maxMs: 0, invalid: 0 }]));

function playGame(black, white, seed) {
  seedRandom(seed);
  const board = E.initialBoard();
  let turn = 1;
  for (;;) {
    const name = turn === 1 ? black : white;
    const t0 = performance.now();
    const out = aiFn(name)(nested(board), turn);
    const dt = performance.now() - t0;
    const s = stats[name];
    s.moves++;
    s.totalMs += dt;
    if (dt > s.maxMs) s.maxMs = dt;
    let idx = -1;
    if (out && out[0]) idx = out[0][0] * 6 + out[0][1];
    if (!(idx >= 0 && idx < 36 && E.flipsAt(board, idx, turn) > 0)) {
      s.invalid++;
      idx = E.legalMoves(board, turn)[0];
    }
    E.applyMove(board, idx, turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return E.diff(board);
    turn = nt.turn;
  }
}

// score[a][b] = a が b と対戦して得た点（勝ち1、引き分け0.5）、games[a][b] = 対局数
const score = {};
const games = {};
for (const a of names) {
  score[a] = {};
  games[a] = {};
  for (const b of names) {
    score[a][b] = 0;
    games[a][b] = 0;
  }
}
const t0 = performance.now();
for (const a of names) {
  for (const b of names) {
    if (a === b) continue;
    for (let g = 0; g < gamesPerPair; g++) {
      const diff = playGame(a, b, 100000 + g); // a が黒、b が白
      const pa = diff > 0 ? 1 : diff === 0 ? 0.5 : 0;
      score[a][b] += pa;
      score[b][a] += 1 - pa;
      games[a][b]++;
      games[b][a]++;
    }
  }
  process.stderr.write(`done: ${a} (black) ${Math.round((performance.now() - t0) / 1000)}s\n`);
}

const rate = (a, b) => (games[a][b] ? score[a][b] / games[a][b] : NaN);
const total = (a) => {
  let s = 0;
  let n = 0;
  for (const b of names) if (a !== b) {
    s += score[a][b];
    n += games[a][b];
  }
  return s / n;
};
const ranking = [...names].sort((x, y) => total(y) - total(x));

const result = {
  engine: engineKind,
  gamesPerOrderedPair: gamesPerPair,
  names,
  winRate: Object.fromEntries(names.map((a) => [a, Object.fromEntries(names.filter((b) => b !== a).map((b) => [b, +rate(a, b).toFixed(3)]))])),
  overall: Object.fromEntries(names.map((a) => [a, +total(a).toFixed(3)])),
  ranking,
  moveMs: Object.fromEntries(names.map((n) => [n, { mean: +(stats[n].totalMs / stats[n].moves).toFixed(2), max: +stats[n].maxMs.toFixed(1), moves: stats[n].moves, invalid: stats[n].invalid }])),
  seconds: Math.round((performance.now() - t0) / 1000),
};
console.log(JSON.stringify(result, null, 1));
if (outPath) writeFileSync(outPath, JSON.stringify(result, null, 1));
