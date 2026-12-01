// 辺のパターンを、機械が学習する：「辺の6マスの並び」ごとの、有利さの数字を覚える。
//
// 辺は、6マスの並びが、3の6乗＝729通り（空き・自分・相手）。同じ並びを逆から読んでも同じなので、378通りになる。
// 4つの辺は、同じ表を使う。辺のあと、「自分の石 − 相手の石」のような、1つの数字では分からないことを、
// 「並びごとの点数」として、自己対戦の結果から、機械が覚える。
//
// モデルは、足し算だけ：局面の価値 = 基準 + （辺4つの、パターンの点数） + （辺の内側のマスの、種類ごとの点数）
//   「マスの種類」は、上下左右・回転で同じになる6種類（角・角のとなり・辺の中ほど・斜め・…）。自分の石と相手の石で、別々。
//   kind = "pos"：全部のマスを、マスの種類の点数で評価する（辺のパターンなし）。
//   kind = "edge"：辺のマスは、辺のパターンの点数で評価し、辺の内側（16マス）だけ、マスの種類の点数で評価する。
//     （辺のマスを、二重に数えないので、パターンの点数が、そのまま、その辺の価値になる）
//   この2つを比べると、「辺のパターンを覚えたことが、どれだけ効いたか」が分かる。
import { classOf } from "./table-ai.js";

export const N_PATTERNS = 729; // 辺のパターン（3^6）
export const N_FEATURES = N_PATTERNS + 12; // ＋ マスの種類6 × （自分・相手）
export const MAX_ACTIVE = 4 + 36;

const POW3 = [1, 3, 9, 27, 81, 243];
// 4つの辺のマス番号（端から端へ）
const EDGES = [
  [0, 1, 2, 3, 4, 5],
  [30, 31, 32, 33, 34, 35],
  [0, 6, 12, 18, 24, 30],
  [5, 11, 17, 23, 29, 35],
];
const CLASS_OF = Array.from({ length: 36 }, (_, i) => classOf(Math.floor(i / 6), i % 6));

// 辺の並びの番号。digits は、各マスが 0（空き）・1（自分）・2（相手）。逆から読んだ番号の小さいほうを使う。
export function edgeIndex(cells, board, turn) {
  let fwd = 0;
  let rev = 0;
  for (let i = 0; i < 6; i++) {
    const v = board[cells[i]];
    const d = v === 0 ? 0 : v === turn ? 1 : 2;
    fwd += d * POW3[i];
    rev += d * POW3[5 - i];
  }
  return fwd < rev ? fwd : rev;
}

// 番号 → 6マスの並び（0 空き、1 自分、2 相手）。表示用。
export function patternCells(idx) {
  const out = [];
  let x = idx;
  for (let i = 0; i < 6; i++) {
    out.push(x % 3);
    x = Math.floor(x / 3);
  }
  return out;
}

// この局面（turn の側から見た）で「1になる特徴」の番号を、out に書く。個数を返す（同じ番号が、複数回出てもよい）。
export function features(board, turn, out, withEdges = true) {
  let n = 0;
  if (withEdges) for (const cells of EDGES) out[n++] = edgeIndex(cells, board, turn);
  for (let i = 0; i < 36; i++) {
    const v = board[i];
    if (v === 0) continue;
    if (withEdges && CLASS_OF[i] <= 2) continue; // 辺のマスは、辺のパターンで評価する
    out[n++] = N_PATTERNS + CLASS_OF[i] * 2 + (v === turn ? 0 : 1);
  }
  return n;
}

export function createEdgeModel(kind = "edge") {
  return { kind, bias: 0, w: new Float64Array(N_FEATURES), counts: new Uint32Array(N_FEATURES) };
}

export function predict(model, active, n) {
  let s = model.bias;
  for (let k = 0; k < n; k++) s += model.w[active[k]];
  return s;
}

const scratch = new Int32Array(MAX_ACTIVE);
// 局面の価値（turn の側から見た。石数差 ÷ 36 を目指す。だいたい −1〜+1）
export function valueOf(model, board, turn) {
  const n = features(board, turn, scratch, model.kind === "edge");
  return predict(model, scratch, n);
}

export function createAdam(model) {
  return { t: 0, mw: new Float64Array(N_FEATURES), vw: new Float64Array(N_FEATURES), mb: 0, vb: 0 };
}

// 1回の更新（平均2乗誤差）。samples = [{ active: Int32Array, n, y }]。損失を返す。
export function trainBatch(model, adam, samples, lr = 0.01, b1 = 0.9, b2 = 0.999, eps = 1e-8) {
  const g = new Map();
  let gb = 0;
  let loss = 0;
  const inv = 1 / samples.length;
  for (const s of samples) {
    const err = predict(model, s.active, s.n) - s.y;
    loss += err * err;
    const d = 2 * err * inv;
    gb += d;
    for (let k = 0; k < s.n; k++) {
      const i = s.active[k];
      g.set(i, (g.get(i) || 0) + d);
      model.counts[i]++;
    }
  }
  adam.t++;
  const c1 = 1 - Math.pow(b1, adam.t);
  const c2 = 1 - Math.pow(b2, adam.t);
  for (const [i, gr] of g) {
    adam.mw[i] = b1 * adam.mw[i] + (1 - b1) * gr;
    adam.vw[i] = b2 * adam.vw[i] + (1 - b2) * gr * gr;
    model.w[i] -= (lr * (adam.mw[i] / c1)) / (Math.sqrt(adam.vw[i] / c2) + eps);
  }
  adam.mb = b1 * adam.mb + (1 - b1) * gb;
  adam.vb = b2 * adam.vb + (1 - b2) * gb * gb;
  model.bias -= (lr * (adam.mb / c1)) / (Math.sqrt(adam.vb / c2) + eps);
  return loss * inv;
}

// ---- 保存・読み込み（小数3桁。出てきた回数も、いっしょに） ----
const r3 = (x) => Math.round(x * 1000) / 1000;
export function modelToJSON(model) {
  return { kind: model.kind, bias: r3(model.bias), w: Array.from(model.w, r3), counts: Array.from(model.counts) };
}
export function modelFromJSON(j) {
  return { kind: j.kind, bias: j.bias, w: Float64Array.from(j.w), counts: Uint32Array.from(j.counts || new Array(N_FEATURES).fill(0)) };
}

// 表示用：よく出てきた（count が min 以上の）辺のパターンを、点数の高い順・低い順に並べる。
export function rankedPatterns(model, { min = 200 } = {}) {
  const list = [];
  for (let i = 0; i < N_PATTERNS; i++) if (model.counts[i] >= min) list.push({ idx: i, cells: patternCells(i), value: model.w[i], count: model.counts[i] });
  list.sort((a, b) => b.value - a.value);
  return list;
}

