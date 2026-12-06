// 2つのAIの、対戦での強さ比べ（同じ開局で、先手・後手を入れ替える）。複数の CPU で、並べて動かす。
//   使い方: node tools/ab.mjs <A> <B> [対局数=200] [スレッド数=8]
//     <A>、<B>：サンプルAIの名前（AI1〜AI6）か、AIのコードのファイル（.js。chooseMove を書いたもの）
//   出力：A の得点の割合（勝ち1、引き分け0.5）と、誤差の目安（標準誤差）、1手の時間（平均 / 最悪、ms）
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync, existsSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { createEngine } from "../assets/js/engine/engine.js";
import { runAI } from "../assets/js/ai-core.js";
import { mulberry32 } from "../assets/js/engine/prng.js";

const SIZE = Number(process.env.LV6_SIZE || 6); // 盤の大きさ（環境変数 LV6_SIZE。6 か 8）
const E = createEngine(SIZE);

function spec(x) {
  return existsSync(x) ? { kind: "code", code: readFileSync(x, "utf8"), label: x } : { kind: "sample", name: x, label: x };
}

function opening(seed, plies = 4) {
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

// 1局。a が黒なら aBlack。戻り値：{ diff（黒 − 白）、times: { a: [ms...], b: [ms...] } }
function play(a, b, aBlack, g) {
  const board = E.initialBoard();
  let turn = 1;
  for (const idx of opening(7000 + (g >> 1))) {
    E.applyMove(board, idx, turn);
    turn = E.nextTurn(board, turn).turn;
  }
  const times = { a: [], b: [] };
  for (;;) {
    const isA = (turn === 1) === aBlack;
    const s = isA ? a : b;
    const t0 = performance.now();
    const r = runAI({ ...s, board, turn, seed: g * 1000 + E.count(board)[2] });
    (isA ? times.a : times.b).push(performance.now() - t0);
    E.applyMove(board, r.move[0] * SIZE + r.move[1], turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return { diff: E.diff(board), times };
    turn = nt.turn;
  }
}

if (isMainThread) {
  const [A, B, gamesArg = "200", threadsArg = "8"] = process.argv.slice(2);
  const games = Number(gamesArg);
  const threads = Math.min(Number(threadsArg), games);
  let pts = 0;
  let done = 0;
  const all = { a: [], b: [] };
  let wins = 0, losses = 0, draws = 0;
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: threads }, (_, w) =>
      new Promise((resolve, reject) => {
        const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { A, B, games, w, threads } });
        wk.on("message", (m) => {
          pts += m.pts; done++;
          if (m.pts === 1) wins++; else if (m.pts === 0) losses++; else draws++;
          all.a.push(...m.times.a); all.b.push(...m.times.b);
        });
        wk.on("error", reject);
        wk.on("exit", resolve);
      })
    )
  );
  const p = pts / done;
  const se = Math.sqrt((p * (1 - p)) / done);
  const stat = (t) => {
    const sorted = [...t].sort((x, y) => x - y);
    return `${(t.reduce((x, y) => x + y, 0) / t.length).toFixed(1)} / ${sorted[Math.floor(sorted.length * 0.99)].toFixed(0)} / ${sorted[sorted.length - 1].toFixed(0)}`;
  };
  console.log(`${A} vs ${B}: ${p.toFixed(3)} ± ${se.toFixed(3)}  (勝 ${wins} 分 ${draws} 負 ${losses}, ${done}局, ${((performance.now() - t0) / 1000).toFixed(0)}秒)`);
  console.log(`1手の時間(ms 平均 / 99% / 最悪)  A: ${stat(all.a)}   B: ${stat(all.b)}`);
} else {
  const { A, B, games, w, threads } = workerData;
  const a = spec(A);
  const b = spec(B);
  for (let g = w; g < games; g += threads) {
    const aBlack = g % 2 === 0;
    const r = play(a, b, aBlack, g);
    const d = aBlack ? r.diff : -r.diff;
    parentPort.postMessage({ pts: d > 0 ? 1 : d === 0 ? 0.5 : 0, times: r.times });
  }
}
