// ニューラルネットワーク：盤面のすべてに加えて、「打てる場所」と「ゲームの進み具合」も入力にする。
//
//   入力（0か1の、全部で 152 個）：
//     盤面       72個：手番の側の石が36マス ＋ 相手の石が36マス
//     打てる場所 72個：手番の側が打てる36マス ＋ 相手が（もし打つなら）打てる36マス
//     進み具合    8個：空きマスの数（4つずつ区切った、どの区切りか）
//   中間層：H1 個（ReLU）→ H2 個（ReLU。0なら、なし）→ 出力1個（tanh。-1〜+1。石数差÷36 を目指す）。
//   学習：Adam（誤差逆伝播を、ここに手で書いてある）。
//   盤を回したり裏返したりしても、価値は同じ（8通り）。学習のとき、回した盤も使うと、少ない対局で、よく覚える。
import { engineFor, sizeOfBoard } from "../engine/engine.js";
import { t } from "../i18n.js";

// 盤の大きさ（6 か 8）ごとの決まり。入力の数は 4n + 8（n = マスの数）：盤面 2n ＋ 打てる場所 2n ＋ 進み具合 8。
//   盤の大きさは、盤の長さ（36 か 64）で決まる。ネットの大きさは、ネットの入りの数字の数（w1 の長さ ÷ H1）で決まる。
//   6×6 の決まりは、昔と同じ（下の N_IN・MAX_ACTIVE・SYM）。
//   進み具合：空きの数を、8つに区切る。6×6 は 4つずつ（1〜32 を 8つ。33 以上は、最後の区切り）、8×8 は 8つずつ（1〜64 を 8つ）。
const CLASS_TABLE_BY_SIZE = {
  6: [[0, 1, 2], [1, 3, 4], [2, 4, 5]],
  8: [[0, 1, 2, 2], [1, 3, 4, 4], [2, 4, 5, 5], [2, 4, 5, 5]],
};
// 手を調べる順番（枝刈りがよく効くように）：角 → 辺の中ほど → 内側 → 角のとなり → 角のななめとなり、の順
const PRIORITY_OF_CLASS = [5, -1, 3, -3, 1, 2];

function makeSym(size) {
  const out = [];
  for (let t = 0; t < 8; t++) {
    const m = new Int8Array(size * size);
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++) {
        let rr = r;
        let cc = c;
        if (t & 1) cc = size - 1 - cc; // 左右反転
        if (t & 2) rr = size - 1 - rr; // 上下反転
        if (t & 4) [rr, cc] = [cc, rr]; // 斜めに反転
        m[r * size + c] = rr * size + cc;
      }
    out.push(m);
  }
  return out;
}

function makeSpec(size) {
  const n = size * size;
  const table = CLASS_TABLE_BY_SIZE[size];
  const last = size - 1;
  const priority = Int8Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / size);
    const c = i % size;
    const a = Math.min(r, last - r);
    const b = Math.min(c, last - c);
    return PRIORITY_OF_CLASS[table[Math.min(a, b)][Math.max(a, b)]];
  });
  return { size, n, nStones: 2 * n, nIn: 4 * n + 8, maxActive: 2 * n + 1, phaseShift: size === 6 ? 2 : 3, sym: makeSym(size), priority, engine: engineFor(size) };
}
const SPECS = { 6: makeSpec(6), 8: makeSpec(8) };
export function nnSpec(size) {
  const s = SPECS[size];
  if (!s) throw new Error(t("盤の大きさは 6 か 8 です（{size} は使えません）。", { size }));
  return s;
}
const specOfBoard = (board) => nnSpec(sizeOfBoard(board));

export const N_STONES = SPECS[6].nStones;
export const N_IN = SPECS[6].nIn;
export const MAX_ACTIVE = SPECS[6].maxActive;
// 8通りの回し方（マス番号の入れ替え表）：SYM[t][i] = 回したあとの、マス i の場所（6×6。8×8 は nnSpec(8).sym）
export const SYM = SPECS[6].sym;

// ネット net の盤の大きさ（入りの数字の数から）
export const netSize = (net) => {
  const nIn = net.w1.length / net.H1;
  return nIn === SPECS[6].nIn ? 6 : nIn === SPECS[8].nIn ? 8 : 0;
};

// 盤 board（手番 turn の側から見る）を、入力の「1になる番号」の並びにする。個数を返す。
//   sym：回し方（0〜7。0 は、そのまま）
export function activeInputs(board, turn, out, sym = 0) {
  const sp = specOfBoard(board);
  const { n: cells, sym: syms, engine } = sp;
  const map = syms[sym];
  const o2 = 2 * cells;
  const o3 = 3 * cells;
  let n = 0;
  let empties = 0;
  for (let i = 0; i < cells; i++) {
    const v = board[i];
    if (v === 0) {
      empties++;
      if (engine.canMove(board, i, turn)) out[n++] = o2 + map[i];
      if (engine.canMove(board, i, -turn)) out[n++] = o3 + map[i];
    } else out[n++] = (v === turn ? 0 : cells) + map[i];
  }
  // 空きの数を区切る：6×6（4つずつ）1〜4 → 0、5〜8 → 1、…、29〜32 → 7。8×8（8つずつ）1〜8 → 0、…、57〜64 → 7
  out[n++] = 4 * cells + Math.max(0, Math.min(7, (empties - 1) >> sp.phaseShift));
  return n;
}

// 同じ局面を回した（sym）入力の並びを、base（回していない並び、n 個）から作る。打てる場所の判定は、1回で済む。
//   size：盤の大きさ（初めは 6）
export function permuteActive(base, n, sym, out, size = 6) {
  const { n: cells, sym: syms } = nnSpec(size);
  const map = syms[sym];
  const phase = 4 * cells;
  for (let k = 0; k < n; k++) {
    const a = base[k];
    out[k] = a >= phase ? a : a - (a % cells) + map[a % cells];
  }
  return n;
}

// ---- ネットワーク ----
// 構造：入力152個 →（0か1の入力なので、足し算だけ）中間層1（H1個）→ 中間層2（H2個、0ならなし）→ 中間層3（H3個、0ならなし）→ 出力1個（tanh）。
//   中間層は、すべて ReLU。入りの数字（w1・w2・wm）と、足す数字（b1・b2・bm）、出力の数字（w3・b3）。
export function createNet(hidden1, hidden2, rng, hidden3 = 0, size = 6) {
  const N_IN = nnSpec(size).nIn;
  const H1 = hidden1;
  const H2 = hidden2;
  const H3 = hidden2 > 0 ? hidden3 : 0;
  const net = { H1, H2, H3, w1: new Float64Array(H1 * N_IN), b1: new Float64Array(H1) };
  const s1 = Math.sqrt(2 / 24) * 1.7;
  for (let i = 0; i < net.w1.length; i++) net.w1[i] = (rng() * 2 - 1) * s1;
  if (H2 > 0) {
    net.w2 = new Float64Array(H2 * H1);
    net.b2 = new Float64Array(H2);
    const s2 = Math.sqrt(2 / H1) * 1.7;
    for (let i = 0; i < net.w2.length; i++) net.w2[i] = (rng() * 2 - 1) * s2;
  }
  if (H3 > 0) {
    net.wm = new Float64Array(H3 * H2);
    net.bm = new Float64Array(H3);
    const sm = Math.sqrt(2 / H2) * 1.7;
    for (let i = 0; i < net.wm.length; i++) net.wm[i] = (rng() * 2 - 1) * sm;
  }
  const last = H3 > 0 ? H3 : H2 > 0 ? H2 : H1;
  net.w3 = new Float64Array(last);
  const s3 = Math.sqrt(1 / last) * 1.7;
  for (let i = 0; i < last; i++) net.w3[i] = (rng() * 2 - 1) * s3;
  net.b3 = new Float64Array(1);
  return net;
}

// 中間層1のあとの、全結合の層の一覧（速く動かすため、ネットごとに、1度だけ作って、覚えておく）
function denseLayers(net) {
  if (net._dense) return net._dense;
  const L = [];
  if (net.H2 > 0) L.push({ W: net.w2, b: net.b2, nin: net.H1, nout: net.H2, wName: "w2", bName: "b2" });
  if (net.H3 > 0) L.push({ W: net.wm, b: net.bm, nin: net.H2, nout: net.H3, wName: "wm", bName: "bm" });
  Object.defineProperty(net, "_dense", { value: L, enumerable: false });
  return L;
}

const scratchH = [new Float64Array(1024), new Float64Array(1024), new Float64Array(1024)];
const scratchActive = new Int32Array(SPECS[8].maxActive);

// 順伝播。active は、1になる入力の番号（n 個）。hs[0]・hs[1]・hs[2] に、各層の値を書く。出力（-1〜+1）を返す。
export function forward(net, active, n, hs = scratchH) {
  const H1 = net.H1;
  const h1 = hs[0];
  const N_IN = net.w1.length / H1;
  for (let j = 0; j < H1; j++) {
    let a = net.b1[j];
    const base = j * N_IN;
    for (let k = 0; k < n; k++) a += net.w1[base + active[k]];
    h1[j] = a > 0 ? a : 0;
  }
  const L = denseLayers(net);
  for (let li = 0; li < L.length; li++) {
    const { W, b, nin, nout } = L[li];
    const prev = hs[li];
    const cur = hs[li + 1];
    for (let k = 0; k < nout; k++) {
      let a = b[k];
      const base = k * nin;
      for (let j = 0; j < nin; j++) a += W[base + j] * prev[j];
      cur[k] = a > 0 ? a : 0;
    }
  }
  const last = hs[L.length];
  const nLast = L.length ? L[L.length - 1].nout : H1;
  let sum = net.b3[0];
  for (let k = 0; k < nLast; k++) sum += net.w3[k] * last[k];
  return Math.tanh(sum);
}

export function valueOf(net, board, turn) {
  const n = activeInputs(board, turn, scratchActive);
  return forward(net, scratchActive, n);
}

// ---- 学習 ----
const PARAM_NAMES = ["w1", "b1", "w2", "b2", "wm", "bm", "w3", "b3"];
export function createAdam(net) {
  const m = {};
  const v = {};
  for (const k of PARAM_NAMES) if (net[k]) { m[k] = new Float64Array(net[k].length); v[k] = new Float64Array(net[k].length); }
  return { t: 0, m, v };
}

export function trainBatch(net, adam, samples, lr = 0.003, b1c = 0.9, b2c = 0.999, eps = 1e-8) {
  const H1 = net.H1;
  const N_IN = net.w1.length / H1;
  const L = denseLayers(net);
  const g = {};
  for (const k of PARAM_NAMES) if (net[k]) g[k] = new Float64Array(net[k].length);
  const hs = [new Float64Array(H1), ...L.map((l) => new Float64Array(l.nout))];
  const ds = [new Float64Array(H1), ...L.map((l) => new Float64Array(l.nout))]; // 各層の、出力に対する微分
  const nLast = L.length ? L[L.length - 1].nout : H1;
  let loss = 0;
  const B = samples.length;
  for (const s of samples) {
    const v = forward(net, s.active, s.n, hs);
    const err = v - s.y;
    loss += err * err;
    const dv = (2 * err * (1 - v * v)) / B;
    g.b3[0] += dv;
    const last = hs[L.length];
    const dLast = ds[L.length];
    for (let k = 0; k < nLast; k++) {
      g.w3[k] += dv * last[k];
      dLast[k] = last[k] > 0 ? dv * net.w3[k] : 0;
    }
    // 後ろの層から、前の層へ
    for (let li = L.length - 1; li >= 0; li--) {
      const { W, nin, nout, wName, bName } = L[li];
      const prev = hs[li];
      const dPrev = ds[li];
      const dCur = ds[li + 1];
      dPrev.fill(0);
      for (let k = 0; k < nout; k++) {
        const dk = dCur[k];
        if (dk === 0) continue;
        g[bName][k] += dk;
        const base = k * nin;
        for (let j = 0; j < nin; j++) {
          g[wName][base + j] += dk * prev[j];
          dPrev[j] += dk * W[base + j];
        }
      }
      // dPrev は、「前の層の出力」に対する微分。ReLU の外側（0以下）は、止める
      for (let j = 0; j < nin; j++) if (!(prev[j] > 0)) dPrev[j] = 0;
    }
    // 中間層1（足し算だけの層）：dLast が中間層1のとき（中間層が1つだけ）は、上で、止めてある
    const d1 = ds[0];
    for (let j = 0; j < H1; j++) {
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
  if (net.H3 > 0) j.H3 = net.H3;
  for (const k of PARAM_NAMES) if (net[k]) j[k] = Array.from(net[k], r4);
  return j;
}
export function netFromJSON(j) {
  const net = { H1: j.H1, H2: j.H2, H3: j.H3 || 0 };
  for (const k of PARAM_NAMES) if (j[k]) net[k] = Float64Array.from(j[k]);
  return net;
}

// ---- ネットワークを使った、手の選び方（読み） ----
// 局面 board で side の番のとき、side から見た価値。depth 手読んで、先の局面をネットで評価する。
//   終局したら、本当の石数差÷36 を使う。パスは、手を読む深さを1つ使う。
function negamax(engine, valueFn, board, side, depth) {
  const moves = engine.legalMoves(board, side);
  if (moves.length === 0) {
    // 手番の側が打てない：相手が打てるなら、相手の番。どちらも打てないなら終局。
    if (!engine.hasMove(board, -side)) return (side * engine.diff(board)) / engine.n;
    return -negamax(engine, valueFn, board, -side, depth);
  }
  if (depth <= 0) return valueFn(board, side);
  let best = -Infinity;
  for (const m of moves) {
    const child = board.slice();
    engine.applyMove(child, m, side);
    const v = -negamax(engine, valueFn, child, -side, depth - 1);
    if (v > best) best = v;
  }
  return best;
}

// 打てる手（マス番号の小さい順）それぞれの価値（side から見た）。depth=1：1手読み（打った直後の局面を、ネットで評価）
// 価値を出す関数（valueFn(盤, 手番) → turn の側から見た価値）を、渡して使う。ネットワークでも、辺のモデルでも、同じ読み方になる。
export function moveValuesWith(valueFn, board, turn, depth = 1) {
  const engine = engineFor(sizeOfBoard(board));
  const moves = engine.legalMoves(board, turn);
  return moves.map((m) => {
    const child = board.slice();
    engine.applyMove(child, m, turn);
    return -negamax(engine, valueFn, child, -turn, depth - 1);
  });
}
export const moveValues = (net, board, turn, depth = 1) => moveValuesWith((b, t) => valueOf(net, b, t), board, turn, depth);

// ---- 枝刈りつきの読み（深く読むとき用） ----
// 手を調べる順番は、nnSpec(size).priority（上の PRIORITY_OF_CLASS）：角 → 辺の中ほど → 内側 → 角のとなり → 角のななめとなり
const byPriorityOf = (priority) => (a, b) => priority[b] - priority[a] || a - b;

// negamax に、アルファ・ベータ法の枝刈りをつけたもの。値は、枝刈りをしない negamax と同じ（窓の中なら）。
function alphaBeta(engine, byPriority, valueFn, board, side, depth, alpha, beta) {
  const moves = engine.legalMoves(board, side);
  if (moves.length === 0) {
    if (!engine.hasMove(board, -side)) return (side * engine.diff(board)) / engine.n;
    return -alphaBeta(engine, byPriority, valueFn, board, -side, depth, -beta, -alpha);
  }
  if (depth <= 0) return valueFn(board, side);
  moves.sort(byPriority);
  let best = -Infinity;
  for (const m of moves) {
    const child = board.slice();
    engine.applyMove(child, m, side);
    const v = -alphaBeta(engine, byPriority, valueFn, child, -side, depth - 1, -beta, -alpha);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

// 最も価値の高い手（マス番号）。同じ価値なら、マス番号の小さいほう（moveValuesWith で選ぶのと、同じ手）。
// 2手め以降は、いまの最善より、ほんの少し下まで窓を広げて調べる（同じ価値の手を、正確に見分けるため）。
export function searchMove(valueFn, board, turn, depth) {
  const sp = specOfBoard(board);
  const engine = sp.engine;
  const byPriority = byPriorityOf(sp.priority);
  const moves = engine.legalMoves(board, turn);
  if (moves.length <= 1) return moves.length ? moves[0] : -1;
  const EPS = 1e-9;
  let bestMove = -1;
  let best = -Infinity;
  for (const m of [...moves].sort(byPriority)) {
    const child = board.slice();
    engine.applyMove(child, m, turn);
    const v = -alphaBeta(engine, byPriority, valueFn, child, -turn, depth - 1, -Infinity, -(best - EPS));
    if (v > best + 1e-12 || (Math.abs(v - best) <= 1e-12 && m < bestMove)) {
      best = v;
      bestMove = m;
    }
  }
  return bestMove;
}
