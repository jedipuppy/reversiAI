// テスト用の道具：ランダムな局面を作る。
import { createEngine } from "../assets/js/engine/engine.js";

export const E = createEngine(6);

// 初期局面から、ランダムに plies 手進めた局面（パスは自動）。{ board（1次元）, turn, over }
export function randomPosition(rng, plies) {
  const board = E.initialBoard();
  let turn = 1;
  for (let i = 0; i < plies; i++) {
    const moves = E.legalMoves(board, turn);
    if (moves.length === 0) break;
    E.applyMove(board, moves[Math.floor(rng() * moves.length)], turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return { board, turn: nt.turn, over: true };
    turn = nt.turn;
  }
  return { board, turn, over: false };
}

// 空きマスが minEmpty〜maxEmpty の局面をランダムに作る
export function positionWithEmpties(rng, minEmpty, maxEmpty) {
  for (let tries = 0; tries < 1000; tries++) {
    // 初期局面は4石なので、パスがなければ「空きマス = 32 − 打った手数」
    const target = minEmpty + Math.floor(rng() * (maxEmpty - minEmpty + 1));
    const p = randomPosition(rng, 32 - target);
    const e = E.count(p.board)[2];
    if (!p.over && e >= minEmpty && e <= maxEmpty) return p;
  }
  throw new Error("could not build a position");
}

// 素朴な完全読み（盤をコピーして、すべての手を、番号順に調べる。遅いが、まちがえにくい）。エンジンの solve が、これと同じ値を返すことを、確かめるために使う。
export function solveReference(board, color, alpha = -36, beta = 36, passed = false) {
  const moves = E.legalMoves(board, color);
  if (moves.length === 0) {
    if (passed || !E.hasMove(board, -color)) return E.diff(board);
    return solveReference(board, -color, alpha, beta, true);
  }
  let best = color === 1 ? -Infinity : Infinity;
  for (const m of moves) {
    const child = board.slice();
    E.applyMove(child, m, color);
    const v = solveReference(child, -color, alpha, beta, false);
    if (color === 1) {
      if (v > best) best = v;
      if (best > alpha) alpha = best;
    } else {
      if (v < best) best = v;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }
  return best;
}

// 1次元の盤を、board[行][列] の2次元にする（エンジンとは別に書いた素朴な実装と比べるために使う）
export function nested(flat) {
  const out = [];
  for (let r = 0; r < 6; r++) out.push(Array.from(flat.slice(r * 6, r * 6 + 6)));
  return out;
}
