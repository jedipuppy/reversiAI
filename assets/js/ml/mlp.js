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

// ---- ネット専用の、速い読み ----
// searchMove（どんな価値の関数でも使える読み）と、「同じ手」を選ぶ。速くするための工夫：
//   ・盤を1枚ずつ使い回す（読みの途中で、盤や手の配列を作らない）
//   ・中間層1の足し算は、手を打つたびに、入力が変わったところだけを足し引きする（毎回、最初からは足さない）。
//     手番の側から見た入力なので、「黒から見た足し算」と「白から見た足し算」を、両方持つ。
//   ・中間層2は、ReLU で 0 になった中間層1の値を飛ばす（だいたい8割が 0）
//   ・反復深化（浅い読みから順に）と、置換表（前に見つけた最善手を、先に調べる）で、枝刈りがよく効くようにする
// 価値は、searchMove と同じ式（足す順番が違うので、1e-13 ぐらいの誤差は出る）。
export const fastSearchStats = { leaves: 0, nodes: 0 };
const fastCache = new WeakMap();
const FAST_MAXPLY = 16;
function buildFast(net, size) {
  const sp = nnSpec(size);
  const n = sp.n;
  const engine = sp.engine;
  const H1 = net.H1;
  const H2 = net.H2;
  const NIN = net.w1.length / H1;
  const w1T = new Float64Array(NIN * H1); // 入力の番号ごとに、中間層1の H1 個が並ぶ
  for (let j = 0; j < H1; j++) for (let i = 0; i < NIN; i++) w1T[i * H1 + j] = net.w1[j * NIN + i];
  const W2T = new Float64Array(H1 * H2); // 中間層1の番号ごとに、中間層2の H2 個が並ぶ
  for (let k = 0; k < H2; k++) for (let j = 0; j < H1; j++) W2T[j * H2 + k] = net.w2[k * H1 + j];
  const { b1, b2, w3 } = net;
  const b3 = net.b3[0];
  const priority = sp.priority;
  const canMove = engine.canMove;
  const applyMove = engine.applyMove;
  const phaseShift = sp.phaseShift;

  const board = Array.from({ length: FAST_MAXPLY }, () => new Int8Array(n));
  const legal = Array.from({ length: FAST_MAXPLY }, () => new Uint8Array(2 * n)); // [0, n)：黒が打てる、[n, 2n)：白が打てる
  const acc = [Array.from({ length: FAST_MAXPLY }, () => new Float64Array(H1)), Array.from({ length: FAST_MAXPLY }, () => new Float64Array(H1))]; // [黒から見た, 白から見た][深さ]
  const have = new Uint8Array(FAST_MAXPLY * 2); // その深さの、その見方の足し算が、できているか
  const empt = new Int16Array(FAST_MAXPLY); // 深さごとの、空きの数
  const moveBuf = Array.from({ length: FAST_MAXPLY }, () => new Int8Array(n));
  const keyBuf = Array.from({ length: FAST_MAXPLY }, () => new Int16Array(n));
  const hid2 = new Float64Array(H2);
  // 入力の変わったところ（手を打つたびに、作り直す）。dIdx[0]・dIdx[1]：黒から見た・白から見た入力の番号、dSign：+1（入った）か -1（消えた）
  const dIdx = [new Int16Array(4 * n), new Int16Array(4 * n)];
  const dSign = new Int8Array(4 * n);
  let nd = 0;
  const stoneIdx = (v, s, sq) => (s === (v === 0 ? 1 : -1) ? sq : n + sq); // 見方 v（0 = 黒）の入力：自分の石 [0, n)、相手の石 [n, 2n)
  const legalIdx = (v, c, sq) => (c === (v === 0 ? 1 : -1) ? 2 * n + sq : 3 * n + sq); // 自分が打てる [2n, 3n)、相手が打てる [3n, 4n)
  function addDelta(sq, isStone, s, sign) {
    if (isStone) {
      dIdx[0][nd] = stoneIdx(0, s, sq);
      dIdx[1][nd] = stoneIdx(1, s, sq);
    } else {
      dIdx[0][nd] = legalIdx(0, s, sq);
      dIdx[1][nd] = legalIdx(1, s, sq);
    }
    dSign[nd++] = sign;
  }
  // 深さ p の盤と「打てる場所」から、見方 v の足し算を、最初から作る
  function fullView(p, v) {
    const dst = acc[v][p];
    dst.set(b1);
    const b = board[p];
    const lg = legal[p];
    const add = (idx) => {
      const o = idx * H1;
      for (let j = 0; j < H1; j++) dst[j] += w1T[o + j];
    };
    for (let i = 0; i < n; i++) {
      if (b[i] !== 0) add(stoneIdx(v, b[i], i));
      else {
        if (lg[i]) add(legalIdx(v, 1, i));
        if (lg[n + i]) add(legalIdx(v, -1, i));
      }
    }
    have[p * 2 + v] = 1;
  }
  function viewFromParent(p, v) {
    const dst = acc[v][p];
    dst.set(acc[v][p - 1]);
    const ix = dIdx[v];
    for (let d = 0; d < nd; d++) {
      const o = ix[d] * H1;
      if (dSign[d] > 0) for (let j = 0; j < H1; j++) dst[j] += w1T[o + j];
      else for (let j = 0; j < H1; j++) dst[j] -= w1T[o + j];
    }
    have[p * 2 + v] = 1;
  }
  // 深さ p の盤（と、打てる場所）を、深さ p-1 から作る。color が sq に打つ。needBoth：両方の見方の足し算を作るか（false なら、color の相手から見た足し算だけ）
  function makeChild(p, sq, color, needBoth) {
    const pb = board[p - 1];
    const cb = board[p];
    cb.set(pb);
    applyMove(cb, sq, color);
    const pl = legal[p - 1];
    const cl = legal[p];
    nd = 0;
    let e = 0;
    for (let i = 0; i < n; i++) {
      const o = pb[i];
      const c = cb[i];
      if (o !== c) {
        if (o !== 0) addDelta(i, true, o, -1);
        addDelta(i, true, c, 1);
      }
      if (c === 0) {
        e++;
        cl[i] = canMove(cb, i, 1) ? 1 : 0;
        cl[n + i] = canMove(cb, i, -1) ? 1 : 0;
      } else {
        cl[i] = 0;
        cl[n + i] = 0;
      }
      if (pl[i] !== cl[i]) addDelta(i, false, 1, cl[i] - pl[i]);
      if (pl[n + i] !== cl[n + i]) addDelta(i, false, -1, cl[n + i] - pl[n + i]);
    }
    empt[p] = e;
    have[p * 2] = 0;
    have[p * 2 + 1] = 0;
    if (needBoth) {
      viewFromParent(p, 0);
      viewFromParent(p, 1);
    } else viewFromParent(p, color === 1 ? 1 : 0); // 次に打つのは、color の相手
  }
  // 深さ p で side の番の価値（side から見た）
  function evalNode(p, side) {
    fastSearchStats.leaves++;
    const v = side === 1 ? 0 : 1;
    if (!have[p * 2 + v]) fullView(p, v);
    const a = acc[v][p];
    const ph = (4 * n + Math.max(0, Math.min(7, (empt[p] - 1) >> phaseShift))) * H1;
    hid2.set(b2);
    for (let j = 0; j < H1; j++) {
      const x = a[j] + w1T[ph + j];
      if (x > 0) {
        const o = j * H2;
        for (let k = 0; k < H2; k++) hid2[k] += x * W2T[o + k];
      }
    }
    let sum = b3;
    for (let k = 0; k < H2; k++) if (hid2[k] > 0) sum += w3[k] * hid2[k];
    return Math.tanh(sum);
  }

  // 置換表：前に見つけた最善手（先に調べるため）。読みごとに、作り直す（世代番号で区別）。
  const TT_MASK = (1 << 15) - 1;
  const ttA = new Int32Array(TT_MASK + 1);
  const ttB = new Int32Array(TT_MASK + 1);
  const ttMv = new Int8Array(TT_MASK + 1);
  const ttGen = new Int32Array(TT_MASK + 1);
  let gen = 0;
  const zA = new Int32Array(n * 2);
  const zB = new Int32Array(n * 2);
  {
    let s = 7654321;
    const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) ^ (s >>> 13)) | 0;
    for (let i = 0; i < n * 2; i++) {
      zA[i] = rnd();
      zB[i] = rnd();
    }
  }
  let hA = 0;
  let hB = 0;
  function hashNode(p, side) {
    const b = board[p];
    let a = 0;
    let c = 0;
    for (let i = 0; i < n; i++) {
      const v = b[i];
      if (v !== 0) {
        const o = i * 2 + (v === 1 ? 0 : 1);
        a ^= zA[o];
        c ^= zB[o];
      }
    }
    hA = side === 1 ? a : ~a;
    hB = c;
  }

  function negamax(p, side, depth, alpha, beta) {
    fastSearchStats.nodes++;
    const lg = legal[p];
    const off = side === 1 ? 0 : n;
    const mv = moveBuf[p];
    let cnt = 0;
    for (let i = 0; i < n; i++) if (lg[off + i]) mv[cnt++] = i;
    if (cnt === 0) {
      const off2 = n - off;
      let any = false;
      for (let i = 0; i < n; i++) {
        if (lg[off2 + i]) {
          any = true;
          break;
        }
      }
      if (!any) {
        let d = 0;
        const b = board[p];
        for (let i = 0; i < n; i++) d += b[i];
        return (side * d) / n; // 終局：本当の石数差 ÷ マスの数
      }
      return -negamax(p, -side, depth, -beta, -alpha); // パス
    }
    if (depth <= 0) return evalNode(p, side);
    hashNode(p, side);
    const ia = hA;
    const ib = hB;
    const ti = ia & TT_MASK;
    const ttMove = ttGen[ti] === gen && ttA[ti] === ia && ttB[ti] === ib ? ttMv[ti] : -1;
    if (cnt > 1) {
      const key = keyBuf[p];
      for (let i = 0; i < cnt; i++) key[i] = -priority[mv[i]] * 4 - (mv[i] === ttMove ? 1000 : 0); // 小さいほうが先
      for (let i = 1; i < cnt; i++) {
        const m = mv[i];
        const kk = key[i];
        let j = i - 1;
        while (j >= 0 && key[j] > kk) {
          mv[j + 1] = mv[j];
          key[j + 1] = key[j];
          j--;
        }
        mv[j + 1] = m;
        key[j + 1] = kk;
      }
    }
    const a0 = alpha;
    let best = -Infinity;
    let bestMv = -1;
    for (let i = 0; i < cnt; i++) {
      const m = mv[i];
      makeChild(p + 1, m, side, depth - 1 > 0);
      const v = -negamax(p + 1, -side, depth - 1, -beta, -alpha);
      if (v > best) {
        best = v;
        bestMv = m;
      }
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    if (best > a0) {
      // 窓より良い手があった：その手を覚える（全部が窓より悪いときの「最善手」は、あてにならないので、覚えない）
      ttGen[ti] = gen;
      ttA[ti] = ia;
      ttB[ti] = ib;
      ttMv[ti] = bestMv;
    }
    return best;
  }

  return {
    choose(b, turn, depth) {
      gen++;
      if (gen > 2000000000) gen = 1;
      board[0].set(b);
      const lg = legal[0];
      let e = 0;
      for (let i = 0; i < n; i++) {
        if (b[i] === 0) {
          e++;
          lg[i] = canMove(board[0], i, 1) ? 1 : 0;
          lg[n + i] = canMove(board[0], i, -1) ? 1 : 0;
        } else {
          lg[i] = 0;
          lg[n + i] = 0;
        }
      }
      empt[0] = e;
      fullView(0, 0);
      fullView(0, 1);
      const off = turn === 1 ? 0 : n;
      const roots = [];
      for (let i = 0; i < n; i++) if (lg[off + i]) roots.push(i);
      if (roots.length <= 1) return roots.length ? roots[0] : -1;
      roots.sort((x, y) => priority[y] - priority[x] || x - y);
      const EPS = 1e-9;
      const vals = new Float64Array(n);
      for (let d = 1; d <= depth; d++) {
        let best = -Infinity;
        let bestMove = -1;
        for (const m of roots) {
          makeChild(1, m, turn, d - 1 > 0);
          const v = -negamax(1, -turn, d - 1, -Infinity, -(best - EPS));
          vals[m] = v;
          if (v > best + 1e-12 || (Math.abs(v - best) <= 1e-12 && m < bestMove)) {
            best = v;
            bestMove = m;
          }
        }
        if (d === depth) return bestMove;
        roots.sort((x, y) => vals[y] - vals[x] || priority[y] - priority[x] || x - y); // 浅い読みで、よかった手から
      }
      return -1;
    },
  };
}

// 最も価値の高い手（マス番号）。searchMove(ネットの価値の関数, board, turn, depth) と、同じ手。
// 速い読みが使えないネット（中間層が2つ以外、盤の大きさが合わない、深すぎる読み）は、searchMove で読む。
export function searchMoveNet(net, board, turn, depth) {
  const size = sizeOfBoard(board);
  if (!(net.H2 > 0) || net.H3 > 0 || netSize(net) !== size || depth < 1 || depth > FAST_MAXPLY - 3) {
    return searchMove((b, t) => valueOf(net, b, t), board, turn, depth);
  }
  let f = fastCache.get(net);
  if (!f) {
    f = buildFast(net, size);
    fastCache.set(net, f);
  }
  return f.choose(board, turn, depth);
}
