// ニューラルネットワーク：盤面のすべてに加えて、「打てる場所」と「ゲームの進み具合」も入力にする。
//
//   入力（0か1の、全部で 152 個）：
//     盤面       72個：手番の側の石が36マス ＋ 相手の石が36マス
//     打てる場所 72個：手番の側が打てる36マス ＋ 相手が（もし打つなら）打てる36マス
//     進み具合    8個：空きマスの数（4つずつ区切った、どの区切りか）
//   中間層：H1 個（ReLU）→ H2 個（ReLU。0なら、なし）→ 出力1個（tanh。-1〜+1。石数差÷36 を目指す）。
//   学習：Adam（誤差逆伝播を、ここに手で書いてある）。
//   盤を回したり裏返したりしても、価値は同じ（8通り）。学習のとき、回した盤も使うと、少ない対局で、よく覚える。
import { engine } from "../game.js";

export const N_STONES = 72;
export const N_IN = 152;
export const MAX_ACTIVE = 36 + 18 + 18 + 1;

// 8通りの回し方（マス番号の入れ替え表）：SYM[t][i] = 回したあとの、マス i の場所
export const SYM = (() => {
  const out = [];
  for (let t = 0; t < 8; t++) {
    const m = new Int8Array(36);
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 6; c++) {
        let rr = r;
        let cc = c;
        if (t & 1) cc = 5 - cc; // 左右反転
        if (t & 2) rr = 5 - rr; // 上下反転
        if (t & 4) [rr, cc] = [cc, rr]; // 斜めに反転
        m[r * 6 + c] = rr * 6 + cc;
      }
    out.push(m);
  }
  return out;
})();

// 盤 board（手番 turn の側から見る）を、入力の「1になる番号」の並びにする。個数を返す。
//   sym：回し方（0〜7。0 は、そのまま）
export function activeInputs(board, turn, out, sym = 0) {
  const map = SYM[sym];
  let n = 0;
  let empties = 0;
  for (let i = 0; i < 36; i++) {
    const v = board[i];
    if (v === 0) {
      empties++;
      if (engine.canMove(board, i, turn)) out[n++] = 72 + map[i];
      if (engine.canMove(board, i, -turn)) out[n++] = 108 + map[i];
    } else out[n++] = (v === turn ? 0 : 36) + map[i];
  }
  // 空きの数（1〜32）を、4つずつ：1〜4 → 0、5〜8 → 1、…、29〜32 → 7
  out[n++] = 144 + Math.max(0, Math.min(7, (empties - 1) >> 2));
  return n;
}

// 同じ局面を回した（sym）入力の並びを、base（回していない並び、n 個）から作る。打てる場所の判定は、1回で済む。
export function permuteActive(base, n, sym, out) {
  const map = SYM[sym];
  for (let k = 0; k < n; k++) {
    const a = base[k];
    out[k] = a >= 144 ? a : a - (a % 36) + map[a % 36];
  }
  return n;
}

// ---- ネットワーク ----
export function createNet(hidden1, hidden2, rng) {
  const H1 = hidden1;
  const H2 = hidden2;
  const net = { H1, H2, w1: new Float64Array(H1 * N_IN), b1: new Float64Array(H1) };
  const s1 = Math.sqrt(2 / 24) * 1.7;
  for (let i = 0; i < net.w1.length; i++) net.w1[i] = (rng() * 2 - 1) * s1;
  if (H2 > 0) {
    net.w2 = new Float64Array(H2 * H1);
    net.b2 = new Float64Array(H2);
    const s2 = Math.sqrt(2 / H1) * 1.7;
    for (let i = 0; i < net.w2.length; i++) net.w2[i] = (rng() * 2 - 1) * s2;
  }
  const last = H2 > 0 ? H2 : H1;
  net.w3 = new Float64Array(last);
  const s3 = Math.sqrt(1 / last) * 1.7;
  for (let i = 0; i < last; i++) net.w3[i] = (rng() * 2 - 1) * s3;
  net.b3 = new Float64Array(1);
  return net;
}

const scratch1 = new Float64Array(1024);
const scratch2 = new Float64Array(1024);
const scratchActive = new Int32Array(MAX_ACTIVE);

// 順伝播。active は、1になる入力の番号（n 個）。h1・h2 に、中間の値を書く。出力（-1〜+1）を返す。
export function forward(net, active, n, h1 = scratch1, h2 = scratch2) {
  const { H1, H2 } = net;
  for (let j = 0; j < H1; j++) {
    let a = net.b1[j];
    const base = j * N_IN;
    for (let k = 0; k < n; k++) a += net.w1[base + active[k]];
    h1[j] = a > 0 ? a : 0;
  }
  let sum = net.b3[0];
  if (H2 > 0) {
    for (let k = 0; k < H2; k++) {
      let a = net.b2[k];
      const base = k * H1;
      for (let j = 0; j < H1; j++) a += net.w2[base + j] * h1[j];
      const hk = a > 0 ? a : 0;
      h2[k] = hk;
      sum += net.w3[k] * hk;
    }
  } else {
    for (let j = 0; j < H1; j++) sum += net.w3[j] * h1[j];
  }
  return Math.tanh(sum);
}

export function valueOf(net, board, turn) {
  const n = activeInputs(board, turn, scratchActive);
  return forward(net, scratchActive, n);
}

// ---- 学習 ----
const PARAM_NAMES = ["w1", "b1", "w2", "b2", "w3", "b3"];
export function createAdam(net) {
  const m = {};
  const v = {};
  for (const k of PARAM_NAMES) if (net[k]) { m[k] = new Float64Array(net[k].length); v[k] = new Float64Array(net[k].length); }
  return { t: 0, m, v };
}

export function trainBatch(net, adam, samples, lr = 0.003, b1c = 0.9, b2c = 0.999, eps = 1e-8) {
  const { H1, H2 } = net;
  const g = {};
  for (const k of PARAM_NAMES) if (net[k]) g[k] = new Float64Array(net[k].length);
  const h1 = new Float64Array(H1);
  const h2 = new Float64Array(H2);
  const d1 = new Float64Array(H1);
  const d2 = new Float64Array(H2);
  let loss = 0;
  const B = samples.length;
  for (const s of samples) {
    const v = forward(net, s.active, s.n, h1, h2);
    const err = v - s.y;
    loss += err * err;
    const dv = (2 * err * (1 - v * v)) / B;
    g.b3[0] += dv;
    if (H2 > 0) {
      for (let k = 0; k < H2; k++) {
        g.w3[k] += dv * h2[k];
        d2[k] = h2[k] > 0 ? dv * net.w3[k] : 0;
      }
      d1.fill(0);
      for (let k = 0; k < H2; k++) {
        const dk = d2[k];
        if (dk === 0) continue;
        g.b2[k] += dk;
        const base = k * H1;
        for (let j = 0; j < H1; j++) {
          g.w2[base + j] += dk * h1[j];
          d1[j] += dk * net.w2[base + j];
        }
      }
    } else {
      for (let j = 0; j < H1; j++) {
        g.w3[j] += dv * h1[j];
        d1[j] = dv * net.w3[j];
      }
    }
    for (let j = 0; j < H1; j++) {
      if (!(h1[j] > 0)) continue;
      const dj = d1[j];
      if (dj === 0) continue;
      g.b1[j] += dj;
      const base = j * N_IN;
      for (let k = 0; k < s.n; k++) g.w1[base + s.active[k]] += dj;
    }
  }
  adam.t++;
  const c1 = 1 - Math.pow(b1c, adam.t);
  const c2 = 1 - Math.pow(b2c, adam.t);
  for (const name of PARAM_NAMES) {
    const p = net[name];
    if (!p) continue;
    const gr = g[name];
    const m = adam.m[name];
    const vv = adam.v[name];
    for (let i = 0; i < p.length; i++) {
      if (gr[i] === 0 && m[i] === 0) continue;
      m[i] = b1c * m[i] + (1 - b1c) * gr[i];
      vv[i] = b2c * vv[i] + (1 - b2c) * gr[i] * gr[i];
      p[i] -= (lr * (m[i] / c1)) / (Math.sqrt(vv[i] / c2) + eps);
    }
  }
  return loss / B;
}

// ---- 保存・読み込み（小数4桁） ----
const r4 = (x) => Math.round(x * 10000) / 10000;
export function netToJSON(net) {
  const j = { H1: net.H1, H2: net.H2 };
  for (const k of PARAM_NAMES) if (net[k]) j[k] = Array.from(net[k], r4);
  return j;
}
export function netFromJSON(j) {
  const net = { H1: j.H1, H2: j.H2 };
  for (const k of PARAM_NAMES) if (j[k]) net[k] = Float64Array.from(j[k]);
  return net;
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
