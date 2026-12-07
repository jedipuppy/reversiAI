// 8×8 の NN と、サンプルAI（や、読む手数の違うNN）の対戦。得点の割合（勝ち1、引き分け0.5）と、1手の時間を測る。
//   使い方: node tools/nn-match.mjs <A> <B> [対局数（偶数）=100] [スレッド数=8]
//   A・B：NN<読む手数>（例 NN5）、NN<読む手数>E<読み切る空きの数>（例 NN5E14）、NNOLD<読む手数>（速くする前の読み。同じ手になるはず）、AI1〜AI6（サンプルAI）
//   例：node tools/nn-match.mjs NN5 AI6 200 16    node tools/nn-match.mjs NN6 NN4 200 16
//   最初の4手はランダム（同じ組の2局は、同じ開局で、先手・後手を入れ替える）。
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { createEngine } from "../assets/js/engine/engine.js";
import { runAI } from "../assets/js/ai-core.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { netFromJSON, valueOf, searchMove, searchMoveNet } from "../assets/js/ml/mlp.js";
import { nnChoose, exactChoose, NN_EXACT_BY_SIZE } from "../assets/js/ml/ml-players.js";
import M from "../assets/models/nn-8-v1.js";

const E = createEngine(8);
const net = netFromJSON(M.net);

// 1手を選ぶ関数を、名前から作る。戻り値は、マス番号
function chooser(spec) {
  let m = /^NN(\d)$/.exec(spec);
  if (m) return (board, turn) => nnChoose(net, board, turn, Number(m[1]));
  m = /^NN(\d)E(\d+)$/.exec(spec); // 読み切る空きマスの数を、決める（例 NN5E14：5手読み、空き14以下は読み切り）
  if (m) {
    return (board, turn) => {
      const ex = exactChoose(board, turn, Number(m[2]));
      return ex >= 0 ? ex : searchMoveNet(net, board, turn, Number(m[1]));
    };
  }
  m = /^NNOLD(\d)$/.exec(spec);
  if (m) {
    return (board, turn) => {
      const ex = exactChoose(board, turn, NN_EXACT_BY_SIZE[8]);
      return ex >= 0 ? ex : searchMove((b, t) => valueOf(net, b, t), board, turn, Number(m[1]));
    };
  }
  if (/^AI[1-6]$/.test(spec)) {
    return (board, turn, seed) => {
      const r = runAI({ kind: "sample", name: spec, board: Array.from(board), turn, seed });
      return r.move[0] * 8 + r.move[1];
    };
  }
  throw new Error("知らない名前: " + spec);
}

function playGame(a, b, aBlack, opening, seed, times) {
  const board = E.initialBoard();
  let turn = 1;
  for (const idx of opening) {
    E.applyMove(board, idx, turn);
    turn = E.nextTurn(board, turn).turn;
  }
  for (;;) {
    const isA = (turn === 1) === aBlack;
    const t0 = performance.now();
    const idx = (isA ? a : b)(board.slice(), turn, seed * 100 + E.count(board)[2]);
    (isA ? times.a : times.b).push(performance.now() - t0);
    E.applyMove(board, idx, turn);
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

if (isMainThread) {
  const [A, B, gamesArg = "100", threadsArg = "8"] = process.argv.slice(2);
  if (!A || !B) {
    console.log("使い方: node tools/nn-match.mjs <A> <B> [対局数=100] [スレッド数=8]");
    process.exit(1);
  }
  const games = Number(gamesArg);
  const threads = Math.min(Number(threadsArg), games);
  let pts = 0, wins = 0, losses = 0, draws = 0;
  const all = { a: [], b: [] };
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: threads }, (_, w) =>
      new Promise((resolve, reject) => {
        const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { A, B, games, w, threads } });
        wk.on("message", (m) => {
          pts += m.pts; wins += m.wins; losses += m.losses; draws += m.draws;
          all.a.push(...m.a); all.b.push(...m.b);
        });
        wk.on("error", reject);
        wk.on("exit", resolve);
      })
    )
  );
  const p = pts / games;
  const se = Math.sqrt((p * (1 - p)) / games);
  const stat = (xs) => `平均 ${(xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(1)}ms・最悪 ${Math.max(...xs).toFixed(0)}ms`;
  console.log(`${A} が ${B} に：${p.toFixed(3)} ± ${se.toFixed(3)}（${games}局：${wins}勝 ${draws}分 ${losses}敗）  ${((performance.now() - t0) / 1000).toFixed(0)}秒`);
  console.log(`1手の時間 ${A}：${stat(all.a)}   ${B}：${stat(all.b)}`);
} else {
  const { A, B, games, w, threads } = workerData;
  const a = chooser(A);
  const b = chooser(B);
  const out = { pts: 0, wins: 0, losses: 0, draws: 0, a: [], b: [] };
  const times = { a: out.a, b: out.b };
  for (let g = w; g < games; g += threads) {
    const aBlack = g % 2 === 0;
    const opening = randomOpening(7000 + (g >> 1), 4);
    const d = playGame(a, b, aBlack, opening, g + 1, times) * (aBlack ? 1 : -1);
    if (d > 0) { out.pts += 1; out.wins++; } else if (d === 0) { out.pts += 0.5; out.draws++; } else out.losses++;
  }
  parentPort.postMessage(out);
}
