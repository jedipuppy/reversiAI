// Lv.6（めいじん）の評価に使う、6つの材料。サンプルAIのコード（engine/samples.js の AI6）と、まったく同じ定義にしてある。
//   board：長さ36（1次元）。いま打つ人（手番）の石 = 1、相手の石 = -1、空き = 0。
import { createEngine } from "../../assets/js/engine/engine.js";
import { classOf } from "../../assets/js/ml/table-ai.js";

export const E = createEngine(6);
export const FEATURE_NAMES = ["mobility", "frontier", "xsquare", "csquare", "edge"];
export const CLASS_OF = Array.from({ length: 36 }, (_, i) => classOf(Math.floor(i / 6), i % 6));

const NEIGHBORS = Array.from({ length: 36 }, (_, i) => {
  const r = Math.floor(i / 6);
  const c = i % 6;
  const out = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr;
      const cc = c + dc;
      if ((dr || dc) && rr >= 0 && rr < 6 && cc >= 0 && cc < 6) out.push(rr * 6 + cc);
    }
  return out;
});
// [角, 角のとなり（X）, 角の左右（C）2つ]
const CORNERS = [
  [0, 7, 1, 6],
  [5, 10, 4, 11],
  [30, 25, 31, 24],
  [35, 28, 34, 29],
];
// 辺の6マス（端から端）
const EDGES = [
  [0, 1, 2, 3, 4, 5],
  [30, 31, 32, 33, 34, 35],
  [0, 6, 12, 18, 24, 30],
  [5, 11, 17, 23, 29, 35],
];

// 辺の6マスのうち、角からつながった同じ色の石の数（自分の石はプラス、相手の石はマイナス）
export function edgeRun(line) {
  const first = line[0];
  const last = line[5];
  let left = 0;
  while (first !== 0 && left < 6 && line[left] === first) left++;
  if (left === 6) return first * 6;
  let right = 0;
  while (last !== 0 && right < 6 && line[5 - right] === last) right++;
  return first * left + last * right;
}

// 返す：{ cells: 場所ごとの種類の、(自分 − 相手) の石の数 6個、mobility, frontier, xsquare, csquare, edge }
export function features(board) {
  const cells = new Float64Array(6);
  let frontier = 0;
  for (let i = 0; i < 36; i++) {
    const v = board[i];
    if (v === 0) continue;
    cells[CLASS_OF[i]] += v;
    for (const n of NEIGHBORS[i]) {
      if (board[n] === 0) {
        frontier += v;
        break;
      }
    }
  }
  let mine = 0;
  let theirs = 0;
  for (let i = 0; i < 36; i++) {
    if (E.canMove(board, i, 1)) mine++;
    if (E.canMove(board, i, -1)) theirs++;
  }
  let xsquare = 0; // 角が空いているときの、角のななめとなり（B2 など）の石（自分 − 相手）
  let csquare = 0; // 角が空いているときの、角のたてよことなり（B1、A2 など）の石（自分 − 相手）
  for (const [corner, x, c1, c2] of CORNERS) {
    if (board[corner] === 0) {
      xsquare += board[x];
      csquare += board[c1] + board[c2];
    }
  }
  let edge = 0;
  for (const e of EDGES) edge += edgeRun(e.map((i) => board[i]));
  return { cells, mobility: mine - theirs, frontier, xsquare, csquare, edge };
}

// 特徴の並び：6つの場所の種類、mobility、frontier、xsquare、csquare、edge（回帰の入力）
export function vector(board) {
  const f = features(board);
  return [...f.cells, f.mobility, f.frontier, f.xsquare, f.csquare, f.edge];
}
