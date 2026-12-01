// 「評価表＋返す石の数×係数」のAI（授業のひな形と同じ仕組み）を、機械が調整するための部品。
//
// 評価表は、上下左右・回転で同じになる位置を、同じ点数にそろえて探す（6×6では、点数は6種類）。
//   A1(角)=0、B1=1、C1=2、B2=3、C2=4、C3=5 の6つ + 返す石の数の係数 = 7つの数字を、機械が調整する。
// 書き出すコードは、授業のひな形と同じ形（eval_board と Factor_NumOfDiscs の数字だけが違う）。
import { engine } from "../game.js";
import { findEvalBoard, findNumberVar, applyChanges } from "../lesson/code-parse.js";

const SIZE = 6;
// [小さいほうの距離][大きいほうの距離] -> 点数の種類の番号（距離 = 端からの距離。0=端、2=中央寄り）
const CLASS_TABLE = [
  [0, 1, 2],
  [1, 3, 4],
  [2, 4, 5],
];
export const NUM_CELL_PARAMS = 6;
export const NUM_PARAMS = 7; // 6つの点数 + 係数

export function classOf(r, c) {
  const a = Math.min(r, SIZE - 1 - r);
  const b = Math.min(c, SIZE - 1 - c);
  return CLASS_TABLE[Math.min(a, b)][Math.max(a, b)];
}

// 7つの数字（theta）を、整えた値にする（点数は整数、係数は小数1位）。評価も書き出しも、この値を使う（ずれないように）。
export function roundParams(theta) {
  const out = theta.slice();
  for (let i = 0; i < NUM_CELL_PARAMS; i++) out[i] = Math.max(-100, Math.min(100, Math.round(out[i])));
  out[6] = Math.max(-5, Math.min(5, Math.round(out[6] * 10) / 10));
  return out;
}

// 6つの点数から、36マスの評価表（1次元、マス番号の順）を作る
export function expandTable(theta) {
  const t = new Array(SIZE * SIZE);
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) t[r * SIZE + c] = theta[classOf(r, c)];
  return t;
}

// 授業のひな形と同じ選び方：評価値 = 表の点 + 係数×返す石の数 + 0〜0.1 の乱数。いちばん大きい最初の手。
// rand は Math.random と同じ形（0以上1未満）の関数。ひな形では、打てる場所の順（マス番号順）に、1回ずつ呼ばれる。
export function tableChoose(board, turn, theta, rand) {
  const p = roundParams(theta);
  const table = expandTable(p);
  const moves = engine.moveList(board, turn); // [idx, 返す数, 開放度]
  let best = -1;
  let bestVal = -Infinity;
  for (let i = 0; i < moves.length; i++) {
    const v = table[moves[i][0]] + p[6] * moves[i][1] + rand() * 0.1;
    if (v > bestVal) {
      bestVal = v;
      best = moves[i][0];
    }
  }
  return best;
}

// ひな形のコードの、評価表と係数の数字だけを、theta の値にした、新しいコード
export function exportCode(templateCode, theta) {
  const p = roundParams(theta);
  const table = expandTable(p);
  const tb = findEvalBoard(templateCode);
  const f = findNumberVar(templateCode, "Factor_NumOfDiscs");
  if (!tb.ok || !f.ok) throw new Error("ひな形から、評価表と係数を読み取れません");
  const changes = tb.cells.map((c, i) => ({ from: c.from, to: c.to, value: table[i] }));
  changes.push({ from: f.from, to: f.to, value: p[6] });
  return applyChanges(templateCode, changes);
}
