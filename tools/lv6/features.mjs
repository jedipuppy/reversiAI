// Lv.6（めいじん）の評価に使う、材料。サンプルAIのコード（engine/samples.js の AI6）と、まったく同じ定義にしてある。
//   board：長さ size×size（1次元）。いま打つ人（手番）の石 = 1、相手の石 = -1、空き = 0。
//   盤の大きさは、環境変数 LV6_SIZE（6 か 8。ないときは 6）で決める。
import { createEngine } from "../../assets/js/engine/engine.js";

export const SIZE = Number(process.env.LV6_SIZE || 6);
const N = SIZE;
const H = N / 2;
export const E = createEngine(SIZE);
export const FEATURE_NAMES = ["mobility", "frontier", "xsquare", "csquare", "edge"];

// 場所の種類：盤を回しても、裏返しても同じマスを、1つの種類にする。角から数えた (a, b)（a ≦ b）に、順に番号をつける。
//   6×6：A1、B1、C1、B2、C2、C3 の6種類。8×8：10種類（A1、B1、C1、D1、B2、C2、D2、C3、D3、D4）。
export const CLASS_TABLE = Array.from({ length: H }, () => new Array(H).fill(-1));
export let NUM_CLASSES = 0;
for (let a = 0; a < H; a++) for (let b = a; b < H; b++) CLASS_TABLE[a][b] = CLASS_TABLE[b][a] = NUM_CLASSES++;
const classOf = (r, c) => CLASS_TABLE[Math.min(r, N - 1 - r)][Math.min(c, N - 1 - c)];
export const CLASS_OF = Array.from({ length: N * N }, (_, i) => classOf(Math.floor(i / N), i % N));

const NEIGHBORS = Array.from({ length: N * N }, (_, i) => {
  const r = Math.floor(i / N);
  const c = i % N;
  const out = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr;
      const cc = c + dc;
      if ((dr || dc) && rr >= 0 && rr < N && cc >= 0 && cc < N) out.push(rr * N + cc);
    }
  return out;
});
// [角, 角のななめとなり（X）, 角の左右（C）2つ]
const CORNERS = [
  [0, 0, 1, 1],
  [0, N - 1, 1, -1],
  [N - 1, 0, -1, 1],
  [N - 1, N - 1, -1, -1],
].map(([r, c, dr, dc]) => [r * N + c, (r + dr) * N + c + dc, r * N + c + dc, (r + dr) * N + c]);
// 辺のマス（端から端）
const EDGES = [
  Array.from({ length: N }, (_, i) => i),
  Array.from({ length: N }, (_, i) => (N - 1) * N + i),
  Array.from({ length: N }, (_, i) => i * N),
  Array.from({ length: N }, (_, i) => i * N + N - 1),
];

// 辺のマスのうち、角からつながった同じ色の石の数（自分の石はプラス、相手の石はマイナス）
export function edgeRun(line) {
  const n = line.length;
  const first = line[0];
  const last = line[n - 1];
  let left = 0;
  while (first !== 0 && left < n && line[left] === first) left++;
  if (left === n) return first * n;
  let right = 0;
  while (last !== 0 && right < n && line[n - 1 - right] === last) right++;
  return first * left + last * right;
}

// 返す：{ cells: 場所ごとの種類の、(自分 − 相手) の石の数、mobility, frontier, xsquare, csquare, edge }
export function features(board) {
  const cells = new Float64Array(NUM_CLASSES);
  let frontier = 0;
  for (let i = 0; i < N * N; i++) {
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
  for (let i = 0; i < N * N; i++) {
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

// 特徴の並び：場所の種類（NUM_CLASSES 個）、mobility、frontier、xsquare、csquare、edge（回帰の入力）
export function vector(board) {
  const f = features(board);
  return [...f.cells, f.mobility, f.frontier, f.xsquare, f.csquare, f.edge];
}
