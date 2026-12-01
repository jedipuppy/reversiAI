// サンプルAIの総当たり戦。強さの順番と、1手の時間を調べる。
//   使い方: node tools/ladder.mjs [1組あたりの対局数（偶数）=40] [AI名,AI名,...] [出力のJSON]
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { createEngine } from "../assets/js/engine/engine.js";
import { runAI } from "../assets/js/ai-core.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { SAMPLE_NAMES } from "../assets/js/engine/samples.js";

const E = createEngine(6);
const [gamesArg = "40", namesArg = SAMPLE_NAMES.join(","), outPath] = process.argv.slice(2);
const gamesPerPair = parseInt(gamesArg, 10);
const names = namesArg.split(",");
const stats = Object.fromEntries(names.map((n) => [n, { moves: 0, totalMs: 0, maxMs: 0 }]));

// 先手 black、後手 white の AI 名。最初の4手は、種から決めたランダムな手（同じ組の2局は、同じ開局）
function playGame(black, white, seed, opening) {
  const board = E.initialBoard();
  let turn = 1;
  for (const idx of opening) {
    E.applyMove(board, idx, turn);
    turn = E.nextTurn(board, turn).turn;
  }
  for (;;) {
    const name = turn === 1 ? black : white;
    const t0 = performance.now();
    const r = runAI({ kind: "sample", name, board, turn, seed: seed * 100 + E.count(board)[2] });
    const dt = performance.now() - t0;
    const s = stats[name];
    s.moves++;
    s.totalMs += dt;
    if (dt > s.maxMs) s.maxMs = dt;
    E.applyMove(board, r.move[0] * 6 + r.move[1], turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return E.diff(board);
    turn = nt.turn;
  }
}

function randomOpening(seed, plies) {
  const rng = mulberry32(seed);
  const board = E.initialBoard();
  let turn = 1;
  const moves = [];
  for (let i = 0; i < plies; i++) {
    const legal = E.legalMoves(board, turn);
    const idx = legal[Math.floor(rng() * legal.length)];
    moves.push(idx);
    E.applyMove(board, idx, turn);
    turn = E.nextTurn(board, turn).turn;
  }
  return moves;
}

const score = {};
for (const a of names) {
  score[a] = {};
  for (const b of names) score[a][b] = a === b ? null : 0;
}
const t0 = performance.now();
let total = 0;
for (let i = 0; i < names.length; i++) {
  for (let j = i + 1; j < names.length; j++) {
    const a = names[i];
    const b = names[j];
    for (let g = 0; g < gamesPerPair / 2; g++) {
      const opening = randomOpening(7000 + g, 4);
      const d1 = playGame(a, b, 9000 + g, opening); // a が黒
      const d2 = playGame(b, a, 9500 + g, opening); // a が白
      score[a][b] += (d1 > 0 ? 1 : d1 === 0 ? 0.5 : 0) + (d2 < 0 ? 1 : d2 === 0 ? 0.5 : 0);
      total += 2;
    }
    score[a][b] /= gamesPerPair;
    score[b][a] = 1 - score[a][b];
  }
}
const secs = (performance.now() - t0) / 1000;
console.log("得点の割合（行の人から見た）");
console.log("      " + names.map((n) => n.padStart(6)).join(""));
for (const a of names) console.log(a.padEnd(6) + names.map((b) => (score[a][b] === null ? "     -" : score[a][b].toFixed(2).padStart(6))).join(""));
console.log("\n1手の時間（ms）：平均 / 最悪");
for (const n of names) console.log(n.padEnd(6) + (stats[n].totalMs / stats[n].moves).toFixed(2).padStart(8) + (" / " + stats[n].maxMs.toFixed(0)).padStart(8));
console.log(`\n${total}局、${secs.toFixed(1)}秒（${(total / secs).toFixed(0)}局/秒）`);
if (outPath) writeFileSync(outPath, JSON.stringify({ score, stats, games: gamesPerPair }, null, 1));
