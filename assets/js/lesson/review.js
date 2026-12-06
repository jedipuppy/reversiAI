// 対局の振り返り：終盤は、最後まで読み切った「最善の石数差」を、各局面で求める。
// 各手の「損」は、その手を打つ前と後の、最善の石数差の変わり方（読み切れた局面だけ。序中盤は、点数の種類が違うので混ぜない）。
import { engine } from "../game.js";

// 読み切る局面の、空きマスの数の上限。これより多いと、読み切りの時間が急に長くなる（開発用PCで、14マスの最悪が約0.13秒。1マス増えるごとに、約3倍）。
export const REVIEW_MAX_EMPTIES = 14;
// 8×8 は、同じ空きマスの数でも、1手の読み切りが遅い（開発用PCで、ランダムな局面 300 個の最悪は、13マスで約0.33秒。6×6 の14マスは約0.13秒）。1つ少なくする。
export const REVIEW_MAX_BY_SIZE = { 6: REVIEW_MAX_EMPTIES, 8: 13 };

// 読み切る対象の局面の番号（終局に近い順＝後ろから）。空きマスは、手が進むほど少なくなるので、後ろの連続した部分。
export function reviewTargets(positions, maxEmpties = REVIEW_MAX_EMPTIES) {
  const out = [];
  for (let i = positions.length - 1; i >= 0; i--) {
    if (engine.count(positions[i].board)[2] > maxEmpties) break;
    out.push(i);
  }
  return out;
}

// 局面の、最善の石数差（黒−白）。両者が最後まで最善を尽くしたとき。
export function exactValue(pos) {
  return engine.solve(pos.board.slice(), pos.turn);
}

// 各手の損。losses[k] = k 番目の局面になった手（k ≥ 1）の、最善と比べた損（石の数。0以上）。
// 前後どちらかの値がない（読み切れていない）手は null。
//   打った側が黒なら「値が下がった分」、白なら「値が上がった分」が損。
export function computeLosses(positions, values) {
  return positions.map((p, k) => (k > 0 && values[k] != null && values[k - 1] != null ? p.mover * (values[k - 1] - values[k]) : null));
}

// 損の大きい順に、上位 n 個（損が0より大きいものだけ）。[{ ply, mover, move, loss }]
export function biggestLosses(positions, losses, n = 5) {
  const rows = [];
  losses.forEach((loss, k) => {
    if (loss != null && loss > 0) rows.push({ ply: k, mover: positions[k].mover, move: positions[k].move, loss });
  });
  rows.sort((a, b) => b.loss - a.loss || a.ply - b.ply);
  return rows.slice(0, n);
}
