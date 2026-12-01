// 互換層：これまでの授業で使ってきた関数の名前と形を、そのまま使えるようにする。
//
//   盤面は board[x][y] の2次元配列（x が行、y が列）。黒=1、白=-1、空き=0。
//   手番 turn は 黒=1、白=-1。
//   中身は engine.js の1次元の盤で計算していて、ルールの実装はひとつだけです。
//
// 昔のコードからの変更点（バグの修正）は次の4つだけです。
//   1. MovelistFunc の開放度が、マスごとに0から数え直されるようになった（以前は累積していた）。
//   2. 開放度の数え方で、盤の外のマスをただ飛ばすようになった（以前は y+i と書き間違えていて、
//      端の近くでは開放度がほぼ0になっていた）。
//   3. AlphaBeta が1つだけになり、枝刈りの時に数値を返すようになった（以前は組み込み関数の eval を返していた）。
//   4. CountStoneAllAlphaBeta が、正しいαβ法になった（以前は子の探索に渡す窓が間違っていた）。
import { createEngine, BLACK, WHITE } from "./engine.js";
import { EDGE_TABLE } from "./edge-table.js";

export const BOARDSIZE = 6;
export const E = createEngine(BOARDSIZE);
const N = BOARDSIZE * BOARDSIZE;

// ---- 盤の変換 ----
export function toFlat(board) {
  const f = new Int8Array(N);
  for (let x = 0; x < BOARDSIZE; x++) for (let y = 0; y < BOARDSIZE; y++) f[x * BOARDSIZE + y] = board[x][y];
  return f;
}
export function toNested(flat) {
  const b = [];
  for (let x = 0; x < BOARDSIZE; x++) {
    const row = [];
    for (let y = 0; y < BOARDSIZE; y++) row.push(flat[x * BOARDSIZE + y]);
    b.push(row);
  }
  return b;
}
function writeBack(board, flat) {
  for (let x = 0; x < BOARDSIZE; x++) for (let y = 0; y < BOARDSIZE; y++) board[x][y] = flat[x * BOARDSIZE + y];
}

// 入れ子の配列のコピー（board.copy() の中身）
export function copyDeep(arr) {
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = Array.isArray(arr[i]) ? copyDeep(arr[i]) : arr[i];
  return out;
}

// ---- 昔からある関数 ----

// 打てる場所のリスト。[[x, y, 返す石の数, 開放度], ...]（x, y の小さい順）
export function MovelistFunc(board, turn) {
  return E.moveList(toFlat(board), turn).map(([idx, f, o]) => [Math.floor(idx / BOARDSIZE), idx % BOARDSIZE, f, o]);
}

// 開放度を計算しない版。[[x, y, 返す石の数], ...]
export function MovelistFuncLite(board, turn) {
  const f = toFlat(board);
  return E.legalMoves(f, turn).map((idx) => [Math.floor(idx / BOARDSIZE), idx % BOARDSIZE, E.flipsAt(f, idx, turn)]);
}

// 石を置く。盤（board）を直接書き換えて [board, 次の手番] を返す。置けないときは何も変えずに [board, turn] を返す。
export function putStone(board, turn, x, y) {
  if (board[x][y] !== 0) return [board, turn];
  const f = toFlat(board);
  if (E.applyMove(f, x * BOARDSIZE + y, turn) === 0) return [board, turn];
  writeBack(board, f);
  return [board, -turn];
}

// (x, y) に置けるなら 1、置けないなら 0
export function turnCheckFunc(board, turn, x, y) {
  return E.flipsAt(toFlat(board), x * BOARDSIZE + y, turn) > 0 ? 1 : 0;
}

// [黒の数, 白の数, 空きマスの数]
export function CountStone(board) {
  return E.count(toFlat(board));
}

// 完全読み：turn の番から最後まで、両者が最善を尽くしたときの（黒 − 白）の石数差。
export function CountStoneAll(board, turn, pass) {
  return E.solve(toFlat(board), turn, -N, N, pass === 1);
}

// 完全読み（αβ法）。窓（alpha, beta）の外になるときは、真の値の上限・下限が返る。eval_turn は使わない。
export function CountStoneAllAlphaBeta(board, turn, eval_turn, pass, alpha, beta) {
  return E.solve(toFlat(board), turn, alpha, beta, pass === 1);
}

// ゲームの終了判定。[石数差 or 100（続く）, 次の手番, パスの状態]
export function isEnd(board, turn, pass) {
  const f = toFlat(board);
  if (!E.hasMove(f, turn)) {
    if (pass === 1) {
      const [b, w] = E.count(f);
      return [b - w, turn, 1];
    }
    return [100, -turn, 1];
  }
  return [100, turn, 0];
}

// 二次元配列のソート（col の列で、order=1 なら昇順、-1 なら降順）
export function xsort(arrs, col, order) {
  arrs.sort((a, b) => (a[col] - b[col]) * order);
  return arrs;
}

// ---- 評価の関数 ----

// 位置の評価値（6×6専用）。eval_turn から見て、turn の番の人が (x, y) に打つ価値。
export function EvalBoard(x, y, eval_turn, turn, board) {
  return evalBoardFlat(x, y, eval_turn, turn, toFlat(board));
}
function evalBoardFlat(x, y, eval_turn, turn, f) {
  const eval_board = [
    [100, -50, 0, 0, -50, 100],
    [-50, -40, 0, 0, -40, -50],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [-50, -40, 0, 0, -40, -50],
    [100, -50, 0, 0, -50, 100],
  ];
  const at = (r, c) => f[r * BOARDSIZE + c];
  if (((x === 1 && y === 0) || (x === 0 && y === 1)) && at(0, 0) === turn) {
    eval_board[x][y] = 60;
  } else if (((x === 4 && y === 0) || (x === 5 && y === 1)) && at(5, 0) === turn) {
    eval_board[x][y] = 60;
  } else if (((x === 0 && y === 4) || (x === 1 && y === 5)) && at(0, 5) === turn) {
    eval_board[x][y] = 60;
  } else if (((x === 5 && y === 4) || (x === 4 && y === 5)) && at(5, 5) === turn) {
    eval_board[x][y] = 60;
  }
  const sign = eval_turn === turn ? 1 : -1;
  return sign * eval_board[x][y];
}

// 辺のパターン評価（6×6専用）。黒から見た評価値に、eval_turn の向きの符号を付けて返す。
export function Edgeeval(eval_turn, board) {
  return edgeEvalFlat(eval_turn, toFlat(board));
}
function edgeIndex(f, start, step) {
  let s = 0;
  let p = 1;
  for (let i = 0; i < BOARDSIZE; i++) {
    let v = f[start + i * step];
    if (v === WHITE) v = 2;
    s += v * p;
    p *= 3;
  }
  return s;
}
function edgeEvalFlat(eval_turn, f) {
  let edge_eval = 0;
  edge_eval += 0.82 * EDGE_TABLE[edgeIndex(f, 0, 1)]; // 上の辺
  edge_eval += 0.82 * EDGE_TABLE[edgeIndex(f, 30, 1)]; // 下の辺
  edge_eval += 0.82 * EDGE_TABLE[edgeIndex(f, 0, 6)]; // 左の辺
  edge_eval += 0.82 * EDGE_TABLE[edgeIndex(f, 5, 6)]; // 右の辺
  edge_eval += -50 * (f[6] + f[1] + f[31] + f[11] + f[34] + f[29] + f[24] + f[4]); // 角の隣（X の隣）
  const sign = eval_turn === BLACK ? 1 : -1;
  return sign * edge_eval;
}

// 先読み（MinMax法）。depth 手先まで読む。
export function MinMax(board, eval_turn, turn, depth) {
  return minmaxFlat(toFlat(board), eval_turn, turn, depth);
}
function minmaxFlat(f, eval_turn, turn, depth) {
  const ml = E.moveList(f, turn);
  if (depth <= 0) return (eval_turn === turn ? 1 : -1) * ml.length;
  if (ml.length === 0) return minmaxFlat(f, eval_turn, -turn, depth - 1);
  let max_eval = turn === eval_turn ? -1000 : 1000;
  for (let i = 0; i < ml.length; i++) {
    const [idx, , open] = ml[i];
    const child = f.slice();
    E.applyMove(child, idx, turn);
    const x = Math.floor(idx / BOARDSIZE);
    const y = idx % BOARDSIZE;
    const evalNum = minmaxFlat(child, eval_turn, -turn, depth - 1) + evalBoardFlat(x, y, eval_turn, turn, f) - open;
    if (turn === eval_turn && max_eval < evalNum) max_eval = evalNum;
    else if (turn !== eval_turn && max_eval > evalNum) max_eval = evalNum;
  }
  return max_eval + 2 * Math.random();
}

// 先読み（αβ法）。depth 手先まで読む。
export function AlphaBeta(board, eval_turn, turn, depth, alpha, beta) {
  return alphabetaFlat(toFlat(board), eval_turn, turn, depth, alpha, beta);
}
function alphabetaFlat(f, eval_turn, turn, depth, alpha, beta) {
  const ml = E.moveList(f, turn);
  if (depth <= 0) return (eval_turn === turn ? 1 : -1) * ml.length + edgeEvalFlat(eval_turn, f);
  if (ml.length === 0) return alphabetaFlat(f, eval_turn, -turn, depth - 1, alpha, beta);
  let max_eval = -1000;
  let max_return_eval = -1000;
  let min_eval = 1000;
  let min_return_eval = 1000;
  for (let i = 0; i < ml.length; i++) {
    const child = f.slice();
    E.applyMove(child, ml[i][0], turn);
    const return_eval = alphabetaFlat(child, eval_turn, -turn, depth - 1, max_return_eval, min_return_eval);
    const evalNum = return_eval + 4 * Math.random();
    if ((turn === eval_turn && evalNum >= beta) || (turn !== eval_turn && evalNum <= alpha)) return evalNum;
    if (max_eval < evalNum) {
      max_eval = evalNum;
      max_return_eval = return_eval;
    }
    if (min_eval > evalNum) {
      min_eval = evalNum;
      min_return_eval = return_eval;
    }
  }
  return turn === eval_turn ? max_eval : min_eval;
}

// ---- 生徒のコードが動く場所（グローバル）に、上の名前を置く ----
export const LEGACY_API = {
  BOARDSIZE, MovelistFunc, MovelistFuncLite, putStone, turnCheckFunc, CountStone, CountStoneAll,
  CountStoneAllAlphaBeta, isEnd, xsort, EvalBoard, Edgeeval, MinMax, AlphaBeta,
};

export function installLegacy(target = globalThis) {
  for (const [k, v] of Object.entries(LEGACY_API)) target[k] = v;
  // board.copy()（入れ子の配列のコピー）。for...in に出てこないように enumerable: false にする。
  if (!Object.prototype.hasOwnProperty.call(Array.prototype, "copy")) {
    Object.defineProperty(Array.prototype, "copy", {
      value: function () {
        return copyDeep(this);
      },
      writable: true,
      configurable: true,
      enumerable: false,
    });
  }
}
