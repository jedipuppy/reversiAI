// 小さなニューラルネットワーク（盤面 → 「手番の側の有利さ」）。
//
//   入力：72個（手番の側の石が36マス、相手の石が36マス。1か0）。手番の側から見た盤にそろえるので、黒番でも白番でも、同じネットで使える。
//   中間：H 個（ReLU）、出力：1個（tanh。-1〜+1。+1 は手番の側の大勝、-1 は大負け。石数差÷36 を目指す）。
//   学習：Adam（誤差逆伝播を、ここに手で書いてある）。
import { engine } from "../game.js";

export const N_CELLS = 36;
export const N_INPUT = 72;

export function createNet(hidden, rng) {
  const net = { hidden, w1: new Float64Array(hidden * N_INPUT), b1: new Float64Array(hidden), w2: new Float64Array(hidden), b2: 0 };
  const s1 = Math.sqrt(2 / 20); // 入力のうち、実際に1になるのは、平均して20個ほど
  for (let i = 0; i < net.w1.length; i++) net.w1[i] = (rng() * 2 - 1) * s1 * 1.7;
  const s2 = Math.sqrt(1 / hidden);
  for (let j = 0; j < hidden; j++) net.w2[j] = (rng() * 2 - 1) * s2 * 1.7;
  return net;
}

// 盤（1次元）を、手番 turn の側から見た、入力の「1になる番号」の並びにする。戻り値の長さ = 盤の上の石の数
export function activeInputs(board, turn, out = new Int32Array(N_CELLS)) {
  let n = 0;
  for (let i = 0; i < N_CELLS; i++) {
    const v = board[i];
    if (v === 0) continue;
    out[n++] = v === turn ? i : N_CELLS + i;
  }
  return n;
}

const scratchActive = new Int32Array(N_CELLS);
const scratchH = new Float64Array(512);

// 順伝播。active は、1になる入力の番号（n 個）。h（中間の値）を、h に書く。出力 v を返す。
export function forward(net, active, n, h = scratchH) {
  const H = net.hidden;
  let sum = net.b2;
  for (let j = 0; j < H; j++) {
    let a = net.b1[j];
    const base = j * N_INPUT;
    for (let k = 0; k < n; k++) a += net.w1[base + active[k]];
    const hj = a > 0 ? a : 0;
    h[j] = hj;
    sum += net.w2[j] * hj;
  }
  return Math.tanh(sum);
}

// 局面の価値（手番 turn の側から見た、-1〜+1）
export function valueOf(net, board, turn) {
  const n = activeInputs(board, turn, scratchActive);
  return forward(net, scratchActive, n);
}

// ---- 学習 ----
export function createAdam(net) {
  const z = (len) => new Float64Array(len);
  return {
    t: 0,
    m: { w1: z(net.w1.length), b1: z(net.hidden), w2: z(net.hidden), b2: 0 },
    v: { w1: z(net.w1.length), b1: z(net.hidden), w2: z(net.hidden), b2: 0 },
  };
}

// 1回の更新：samples = [{ active: Int32Array, n, y }]。損失（平均2乗誤差）を返す。
export function trainBatch(net, adam, samples, lr = 0.003, b1c = 0.9, b2c = 0.999, eps = 1e-8) {
  const H = net.hidden;
  const g = { w1: new Float64Array(net.w1.length), b1: new Float64Array(H), w2: new Float64Array(H), b2: 0 };
  const h = new Float64Array(H);
  let loss = 0;
  for (const s of samples) {
    const v = forward(net, s.active, s.n, h);
    const err = v - s.y;
    loss += err * err;
    const dv = (2 * err * (1 - v * v)) / samples.length;
    g.b2 += dv;
    for (let j = 0; j < H; j++) {
      g.w2[j] += dv * h[j];
      if (h[j] > 0) {
        const dh = dv * net.w2[j];
        g.b1[j] += dh;
        const base = j * N_INPUT;
        for (let k = 0; k < s.n; k++) g.w1[base + s.active[k]] += dh;
      }
    }
  }
  adam.t++;
  const c1 = 1 - Math.pow(b1c, adam.t);
  const c2 = 1 - Math.pow(b2c, adam.t);
  const step = (p, gr, m, v, i) => {
    m[i] = b1c * m[i] + (1 - b1c) * gr[i];
    v[i] = b2c * v[i] + (1 - b2c) * gr[i] * gr[i];
    p[i] -= (lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + eps);
  };
  for (let i = 0; i < net.w1.length; i++) if (g.w1[i] !== 0 || adam.m.w1[i] !== 0) step(net.w1, g.w1, adam.m.w1, adam.v.w1, i);
  for (let j = 0; j < H; j++) {
    step(net.b1, g.b1, adam.m.b1, adam.v.b1, j);
    step(net.w2, g.w2, adam.m.w2, adam.v.w2, j);
  }
  adam.m.b2 = b1c * adam.m.b2 + (1 - b1c) * g.b2;
  adam.v.b2 = b2c * adam.v.b2 + (1 - b2c) * g.b2 * g.b2;
  net.b2 -= (lr * (adam.m.b2 / c1)) / (Math.sqrt(adam.v.b2 / c2) + eps);
  return loss / samples.length;
}

// ---- 保存・読み込み（小数4桁） ----
const r4 = (x) => Math.round(x * 10000) / 10000;
export function netToJSON(net) {
  return { hidden: net.hidden, w1: Array.from(net.w1, r4), b1: Array.from(net.b1, r4), w2: Array.from(net.w2, r4), b2: r4(net.b2) };
}
export function netFromJSON(j) {
  return { hidden: j.hidden, w1: Float64Array.from(j.w1), b1: Float64Array.from(j.b1), w2: Float64Array.from(j.w2), b2: j.b2 };
}

// ---- ネットワークを使った、手の選び方（読み） ----
// 局面 board で side の番のとき、side から見た価値。depth 手読んで、先の局面をネットで評価する。
//   終局したら、本当の石数差÷36 を使う。パスは、手を読む深さを1つ使う。
function negamax(valueFn, board, side, depth) {
  const moves = engine.legalMoves(board, side);
  if (moves.length === 0) {
    // 手番の側が打てない：相手が打てるなら、相手の番。どちらも打てないなら終局。
    if (!engine.hasMove(board, -side)) return (side * engine.diff(board)) / 36;
    return -negamax(valueFn, board, -side, depth);
  }
  if (depth <= 0) return valueFn(board, side);
  let best = -Infinity;
  for (const m of moves) {
    const child = board.slice();
    engine.applyMove(child, m, side);
    const v = -negamax(valueFn, child, -side, depth - 1);
    if (v > best) best = v;
  }
  return best;
}

// 打てる手（マス番号の小さい順）それぞれの価値（side から見た）。depth=1：1手読み（打った直後の局面を、ネットで評価）
// 価値を出す関数（valueFn(盤, 手番) → turn の側から見た価値）を、渡して使う。ネットワークでも、辺のモデルでも、同じ読み方になる。
export function moveValuesWith(valueFn, board, turn, depth = 1) {
  const moves = engine.legalMoves(board, turn);
  return moves.map((m) => {
    const child = board.slice();
    engine.applyMove(child, m, turn);
    return -negamax(valueFn, child, -turn, depth - 1);
  });
}
export const moveValues = (net, board, turn, depth = 1) => moveValuesWith((b, t) => valueOf(net, b, t), board, turn, depth);
