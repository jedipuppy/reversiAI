// Lv.6（めいじん）の評価を求めるための、学習データ作り：打つ人が、自分と対戦して、各局面と、その対局の最後の石数差をためる。
//   使い方: node tools/lv6/datagen.mjs <出力.bin> <対局数> <スレッド数> <打つ人> <種>
//     <打つ人>：native（最初の手作りの評価表、3手読み。最初の1回だけ使う）、サンプルAIの名前（AI6 など）、AIのコードのファイル
//   1局面 = size×size + 4 バイト（6×6 は 40）：盤（手番の側 = 1）、空きの数、最後の石数差（手番の側から見た）、あとは0。
//   盤の大きさは、環境変数 LV6_SIZE（6 か 8。ないときは 6）。
//   はじめの4〜6手は、ランダム。そのあとも、6%の確率で、ランダムな手を打つ（いろいろな局面を、集めるため）。
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createEngine } from "../../assets/js/engine/engine.js";
import { TABLE8_AI3 } from "../../assets/js/engine/samples.js";
import { mulberry32 } from "../../assets/js/engine/prng.js";
import { runAI } from "../../assets/js/ai-core.js";

const SIZE = Number(process.env.LV6_SIZE || 6);
const NN = SIZE * SIZE;
const REC = NN + 4; // 1局面のバイト数
const E = createEngine(SIZE);
const TABLE = SIZE === 6 ? [100, -20, 4, 4, -20, 100, -20, -50, 2, 2, -50, -20, 4, 2, 0, 0, 2, 4, 4, 2, 0, 0, 2, 4, -20, -50, 2, 2, -50, -20, 100, -20, 4, 4, -20, 100] : TABLE8_AI3.flat();

// 最初の1回だけ使う、手作りの評価での3手読み
function nativeSearch(board, me, depth, alpha, beta, passed) {
  const moves = E.legalMoves(board, me);
  if (moves.length === 0) {
    if (passed || !E.hasMove(board, -me)) return E.diff(board) * me * 100;
    return -nativeSearch(board, -me, depth, -beta, -alpha, true);
  }
  if (E.count(board)[2] <= 10) return E.solve(board, me) * me * 100;
  if (depth === 0) {
    let t = 0;
    for (let i = 0; i < NN; i++) t += TABLE[i] * board[i] * me;
    return t + 6 * moves.length;
  }
  moves.sort((a, b) => TABLE[b] - TABLE[a]);
  let best = -Infinity;
  for (const m of moves) {
    const c = board.slice();
    E.applyMove(c, m, me);
    const v = -nativeSearch(c, -me, depth - 1, -beta, -alpha, false);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}
function nativeChoose(board, me, rng) {
  let best = -Infinity;
  let ties = [];
  for (const m of E.legalMoves(board, me)) {
    const c = board.slice();
    E.applyMove(c, m, me);
    const v = -nativeSearch(c, -me, 2, -1e9, 1e9, false);
    if (v > best) { best = v; ties = [m]; } else if (v === best) ties.push(m);
  }
  return ties[Math.floor(rng() * ties.length)];
}

function makeChooser(player) {
  if (player === "native") return (board, turn, rng) => nativeChoose(board, turn, rng);
  const spec = existsSync(player) ? { kind: "code", code: readFileSync(player, "utf8") } : { kind: "sample", name: player };
  return (board, turn, rng) => {
    const r = runAI({ ...spec, board, turn, seed: Math.floor(rng() * 1e9) });
    return r.move[0] * SIZE + r.move[1];
  };
}

function playGame(rng, choose) {
  const board = E.initialBoard();
  let turn = 1;
  const rec = [];
  const openRandom = 4 + Math.floor(rng() * 3);
  for (let ply = 0; ; ply++) {
    const moves = E.legalMoves(board, turn);
    rec.push({ board: board.slice(), turn });
    const m = ply < openRandom || rng() < 0.06 ? moves[Math.floor(rng() * moves.length)] : choose(board, turn, rng);
    E.applyMove(board, m, turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) break;
    turn = nt.turn;
  }
  const diff = E.diff(board);
  return rec.map((r) => ({ board: r.board, turn: r.turn, y: diff * r.turn }));
}

if (isMainThread) {
  const [out, gamesArg, threadsArg, player, seedArg] = process.argv.slice(2);
  const games = Number(gamesArg);
  const threads = Number(threadsArg);
  const chunks = [];
  await Promise.all(
    Array.from({ length: threads }, (_, w) =>
      new Promise((res, rej) => {
        const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { games: Math.ceil(games / threads), player, seed: Number(seedArg) * 1000 + w } });
        wk.on("message", (m) => chunks.push(Buffer.from(m)));
        wk.on("error", rej);
        wk.on("exit", res);
      })
    )
  );
  const all = Buffer.concat(chunks);
  writeFileSync(out, all);
  console.log(`wrote ${out}: ${all.length / REC} positions from ${threads * Math.ceil(games / threads)} games (player ${player})`);
} else {
  const { games, player, seed } = workerData;
  const rng = mulberry32(seed);
  const choose = makeChooser(player);
  for (let g = 0; g < games; g++) {
    const recs = playGame(rng, choose);
    const buf = Buffer.alloc(recs.length * REC);
    recs.forEach((r, i) => {
      for (let k = 0; k < NN; k++) buf.writeInt8(r.board[k] * r.turn, i * REC + k);
      buf.writeInt8(E.count(r.board)[2], i * REC + NN);
      buf.writeInt8(r.y, i * REC + NN + 1);
    });
    parentPort.postMessage(buf);
  }
}
