// ゲームの進行（画面に依存しない部分）。
import { engineFor } from "./engine/engine.js";

// 盤の大きさは、ふだんは 6×6。主ページだけが、起動のときに setBoardSize(8) で 8×8 にできる
// （ES モジュールの「生きた束縛」なので、これを import している側も、新しい値を見る）。
// 大会のページも、URL の ?size=8 で、同じように決める。研究室・測定のページは、これを呼ばないので、ずっと 6×6 のまま。
export let engine = engineFor(6);
export let SIZE = engine.size;
export function setBoardSize(size) {
  engine = engineFor(size);
  SIZE = engine.size;
}

// 1局面。board: 1次元の盤、turn: 次に打つ側（パスのときは同じ側）、over: 終局、
//   move: 直前に打ったマス（初期局面は -1）、mover: 直前に打った側、passed: 直前の手のあと、パスになった側（なければ0）
export function startPosition() {
  return { board: engine.initialBoard(), turn: 1, over: false, move: -1, mover: 0, passed: 0 };
}

// idx に打った次の局面を返す（置けないときは null）。元の局面は変えない。
export function play(pos, idx) {
  if (pos.over) return null;
  const board = pos.board.slice();
  if (engine.applyMove(board, idx, pos.turn) === 0) return null;
  const nt = engine.nextTurn(board, pos.turn);
  return { board, turn: nt.turn, over: nt.over, move: idx, mover: pos.turn, passed: nt.passed };
}

// 棋譜の文字列（"C4D3…"）を、マス番号の並びにする。{ moves: [idx, ...], error: null | { index, text } }
// 空白や改行は無視する。2文字（英字1つ＋数字1つ）ずつに区切る。
export function parseRecord(text) {
  const s = String(text).replace(/[\s　]+/g, "");
  const moves = [];
  for (let i = 0; i < s.length; i += 2) {
    const token = s.slice(i, i + 2);
    const idx = engine.parseMove(token);
    if (idx < 0) return { moves, error: { index: moves.length, text: token } };
    moves.push(idx);
  }
  return { moves, error: null };
}

// 局面の並び positions[1..] から棋譜の文字列を作る
export function recordString(positions) {
  return positions
    .slice(1)
    .map((p) => engine.moveToString(p.move))
    .join("");
}

// 結果：黒−白の石数差（正なら黒の勝ち）
export function result(pos) {
  return engine.diff(pos.board);
}
