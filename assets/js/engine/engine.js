// リバーシのルールエンジン（共通）。
//
// 盤は Int8Array（1次元）。マス番号 idx = 行 * size + 列。値は 空き=0、黒=1、白=-1。
// （6×6 = 36マスは、JavaScript のビット演算（32bit）に収まらないのでビットボードにはしていません。）
// 行は、昔のコードの board[x][y] の x、列は y に当たります。
import { t } from "../i18n.js";
export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = -1;

// 8方向（行の増分, 列の増分）
const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
];

export function createEngine(size = 6) {
  const n = size * size;

  // rays[idx * 8 + d] = idx から d 方向に盤の端まで並ぶマス番号
  const rays = new Array(n * 8);
  // neigh[idx] = idx の周囲（盤の中にある）マス番号
  const neigh = new Array(n);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const idx = r * size + c;
      const nb = [];
      DIRS.forEach(([dr, dc], d) => {
        const ray = [];
        let rr = r + dr;
        let cc = c + dc;
        while (rr >= 0 && rr < size && cc >= 0 && cc < size) {
          ray.push(rr * size + cc);
          rr += dr;
          cc += dc;
        }
        rays[idx * 8 + d] = Int16Array.from(ray);
        if (ray.length > 0) nb.push(ray[0]);
      });
      neigh[idx] = Int16Array.from(nb);
    }
  }

  // 速く調べるための表：挟める可能性のある方向（盤の端まで2マス以上ある方向）だけを、1本の配列にまとめる。
  //   dirFirst[idx]〜dirFirst[idx+1]-1 が、idx の方向の番号。rayStart / rayLen は、その方向のマスが、rayCells のどこから、何個並ぶか。
  const dirFirst = new Int32Array(n + 1);
  const rayStart = [];
  const rayLen = [];
  const rayCells = [];
  for (let idx = 0; idx < n; idx++) {
    dirFirst[idx] = rayStart.length;
    for (let d = 0; d < 8; d++) {
      const ray = rays[idx * 8 + d];
      if (ray.length < 2) continue;
      rayStart.push(rayCells.length);
      rayLen.push(ray.length);
      for (let j = 0; j < ray.length; j++) rayCells.push(ray[j]);
    }
  }
  dirFirst[n] = rayStart.length;
  const dStart = Int16Array.from(rayStart);
  const dLen = Int8Array.from(rayLen);
  const dCells = Int16Array.from(rayCells);

  // idx に color が打てるか（1つでも挟めれば、すぐに true）。盤は変えない。
  function canMove(board, idx, color) {
    if (board[idx] !== EMPTY) return false;
    const opp = -color;
    for (let q = dirFirst[idx], end = dirFirst[idx + 1]; q < end; q++) {
      const s = dStart[q];
      const len = dLen[q];
      let k = 0;
      while (k < len && board[dCells[s + k]] === opp) k++;
      if (k > 0 && k < len && board[dCells[s + k]] === color) return true;
    }
    return false;
  }

  function initialBoard() {
    const b = new Int8Array(n);
    const h = size / 2;
    b[(h - 1) * size + h] = BLACK;
    b[h * size + (h - 1)] = BLACK;
    b[(h - 1) * size + (h - 1)] = WHITE;
    b[h * size + h] = WHITE;
    return b;
  }

  function emptyNeighbors(board, sq) {
    let k = 0;
    const nb = neigh[sq];
    for (let i = 0; i < nb.length; i++) if (board[nb[i]] === EMPTY) k++;
    return k;
  }

  // idx に color が打ったときに返せる石の数（打てなければ0）。盤は変えない。
  function flipsAt(board, idx, color) {
    if (board[idx] !== EMPTY) return 0;
    const opp = -color;
    let flips = 0;
    for (let q = dirFirst[idx], end = dirFirst[idx + 1]; q < end; q++) {
      const s = dStart[q];
      const len = dLen[q];
      let k = 0;
      while (k < len && board[dCells[s + k]] === opp) k++;
      if (k > 0 && k < len && board[dCells[s + k]] === color) flips += k;
    }
    return flips;
  }

  // 返す石の数と開放度を調べる。[flips, openness]
  //   開放度 = 返す石それぞれの周囲8マス（盤の外は数えない）のうち、着手前の盤で空いているマスの数の合計。
  //   （着手するマス自身も、着手前は空いているので数に入ります。昔のコードと同じ定義です。）
  function flipsAndOpenness(board, idx, color) {
    if (board[idx] !== EMPTY) return [0, 0];
    const opp = -color;
    let flips = 0;
    let open = 0;
    const base = idx * 8;
    for (let d = 0; d < 8; d++) {
      const ray = rays[base + d];
      const len = ray.length;
      let k = 0;
      while (k < len && board[ray[k]] === opp) k++;
      if (k > 0 && k < len && board[ray[k]] === color) {
        flips += k;
        for (let j = 0; j < k; j++) open += emptyNeighbors(board, ray[j]);
      }
    }
    return [flips, open];
  }

  // idx に color の石を置いて、挟んだ石を返す（盤を直接書き換える）。返した数を返す。打てなければ0で盤は変わらない。
  function applyMove(board, idx, color) {
    if (board[idx] !== EMPTY) return 0;
    const opp = -color;
    let flips = 0;
    for (let q = dirFirst[idx], end = dirFirst[idx + 1]; q < end; q++) {
      const s = dStart[q];
      const len = dLen[q];
      let k = 0;
      while (k < len && board[dCells[s + k]] === opp) k++;
      if (k > 0 && k < len && board[dCells[s + k]] === color) {
        for (let j = 0; j < k; j++) board[dCells[s + j]] = color;
        flips += k;
      }
    }
    if (flips > 0) board[idx] = color;
    return flips;
  }

  function hasMove(board, color) {
    for (let idx = 0; idx < n; idx++) if (canMove(board, idx, color)) return true;
    return false;
  }

  // 打てるマス番号（番号の小さい順＝行、列の順）
  function legalMoves(board, color) {
    const res = [];
    for (let idx = 0; idx < n; idx++) if (canMove(board, idx, color)) res.push(idx);
    return res;
  }

  // 打てるマスと、返す数・開放度。[[idx, flips, openness], ...]
  function moveList(board, color) {
    const res = [];
    for (let idx = 0; idx < n; idx++) {
      if (board[idx] !== EMPTY) continue;
      const [f, o] = flipsAndOpenness(board, idx, color);
      if (f > 0) res.push([idx, f, o]);
    }
    return res;
  }

  // [黒, 白, 空き]
  function count(board) {
    let b = 0;
    let w = 0;
    for (let i = 0; i < n; i++) {
      if (board[i] === BLACK) b++;
      else if (board[i] === WHITE) w++;
    }
    return [b, w, n - b - w];
  }

  function diff(board) {
    let s = 0;
    for (let i = 0; i < n; i++) s += board[i];
    return s;
  }

  // 完全読み。color の番から最後まで両者が最善を尽くしたときの（黒 − 白）の石数差を返す。
  //   alpha, beta は探索の窓（枝刈り用）。窓の外になる場合は、真の値の上限・下限を返す。
  //   passed は「直前に相手がパスした」かどうか。
  //   内部は、盤を書き換えては元に戻す方式（新しい盤を作らない）で、手の順番は「相手の打てる手が少なくなる手」から。
  //   結果（窓の中の値）は、すべての手を調べた場合と、同じ。
  const flipStack = new Int16Array(n * (n + 4)); // 返した石の記録（手ごとに積んで、戻すときに使う）
  const moveBuf = Array.from({ length: n + 4 }, () => new Int16Array(n)); // 深さごとの、打てる手
  const keyBuf = Array.from({ length: n + 4 }, () => new Int16Array(n)); // 深さごとの、並べ替えの点数
  const ORDER_MIN = 5; // 空きがこれ以上のときだけ、手を並べ替える（少ないときは、並べ替えのほうが高くつく）

  function doMove(board, idx, color, sp) {
    const opp = -color;
    board[idx] = color;
    for (let q = dirFirst[idx], end = dirFirst[idx + 1]; q < end; q++) {
      const s = dStart[q];
      const len = dLen[q];
      let k = 0;
      while (k < len && board[dCells[s + k]] === opp) k++;
      if (k > 0 && k < len && board[dCells[s + k]] === color) {
        for (let j = 0; j < k; j++) {
          const sq = dCells[s + j];
          board[sq] = color;
          flipStack[sp++] = sq;
        }
      }
    }
    return sp;
  }
  function undoMove(board, idx, color, sp0, sp1) {
    for (let i = sp0; i < sp1; i++) board[flipStack[i]] = -color;
    board[idx] = EMPTY;
  }
  function legalInto(board, color, out) {
    let k = 0;
    for (let idx = 0; idx < n; idx++) if (canMove(board, idx, color)) out[k++] = idx;
    return k;
  }
  function countMoves(board, color) {
    let k = 0;
    for (let idx = 0; idx < n; idx++) if (canMove(board, idx, color)) k++;
    return k;
  }

  // color から見た値（color の石 − 相手の石）。val は、いまの石数差（color から見た）、empties は空きの数。
  function negamax(board, color, alpha, beta, passed, ply, sp, val, empties) {
    const mv = moveBuf[ply];
    const cnt = legalInto(board, color, mv);
    if (cnt === 0) {
      if (passed) return val;
      if (empties === 0) return val;
      return -negamax(board, -color, -beta, -alpha, true, ply, sp, -val, empties);
    }
    if (empties >= ORDER_MIN && cnt > 1) {
      const key = keyBuf[ply];
      for (let i = 0; i < cnt; i++) {
        const sp1 = doMove(board, mv[i], color, sp);
        key[i] = countMoves(board, -color) * 4 + (mv[i] === 0 || mv[i] === size - 1 || mv[i] === n - size || mv[i] === n - 1 ? -3 : 0); // 角は、少し先に
        undoMove(board, mv[i], color, sp, sp1);
      }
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
    let best = -Infinity;
    for (let i = 0; i < cnt; i++) {
      const idx = mv[i];
      const sp1 = doMove(board, idx, color, sp);
      const flips = sp1 - sp;
      const v = -negamax(board, -color, -beta, -alpha, false, ply + 1, sp1, -(val + 1 + 2 * flips), empties - 1);
      undoMove(board, idx, color, sp, sp1);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  function solve(board, color, alpha = -n, beta = n, passed = false) {
    let val = 0;
    let empties = 0;
    for (let i = 0; i < n; i++) {
      const v = board[i];
      if (v === EMPTY) empties++;
      else val += v === color ? 1 : -1;
    }
    // 窓を、color から見た向きに直して、結果を、黒 − 白 に戻す
    const r = color === BLACK ? negamax(board, color, alpha, beta, passed, 0, 0, val, empties) : -negamax(board, color, -beta, -alpha, passed, 0, 0, val, empties);
    return r + 0; // -0 を 0 にする
  }

  // 局面の次の手番を決める。打った直後の局面から、次に打つ側（パスなら同じ側）と、終局かどうか。
  //   戻り値: { turn, over, passed }  passed = パスした側（なければ0）
  function nextTurn(board, justMoved) {
    const opp = -justMoved;
    if (hasMove(board, opp)) return { turn: opp, over: false, passed: 0 };
    if (hasMove(board, justMoved)) return { turn: justMoved, over: false, passed: opp };
    return { turn: opp, over: true, passed: 0 };
  }

  // 確定石（もう裏返されない石）を数えるための表：4本の筋（横・縦・ななめ2本）ごとに、
  //   axNb[idx * 8 + a * 2 + (0|1)] = idx の、その筋の両どなりのマス番号（盤の外は -1）、axLine[idx * 4 + a] = その筋の線の番号、
  //   lineCells[線の番号] = その線のマス番号。
  const AXES = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const axNb = new Int16Array(n * 8).fill(-1);
  const axLine = new Int16Array(n * 4);
  const lineCells = [];
  {
    const key = new Map();
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const idx = r * size + c;
        AXES.forEach(([dr, dc], a) => {
          const r0 = r - dr, c0 = c - dc, r1 = r + dr, c1 = c + dc;
          if (r0 >= 0 && r0 < size && c0 >= 0 && c0 < size) axNb[idx * 8 + a * 2] = r0 * size + c0;
          if (r1 >= 0 && r1 < size && c1 >= 0 && c1 < size) axNb[idx * 8 + a * 2 + 1] = r1 * size + c1;
          // 線の名前：筋の向きと、線が通る位置（横なら行、縦なら列、ななめなら r-c か r+c）
          const k = a + ":" + (a === 0 ? r : a === 1 ? c : a === 2 ? r - c : r + c);
          let li = key.get(k);
          if (li === undefined) {
            li = lineCells.length;
            key.set(k, li);
            lineCells.push([]);
          }
          lineCells[li].push(idx);
          axLine[idx * 4 + a] = li;
        });
      }
    }
  }
  const lineFull = new Uint8Array(lineCells.length);
  const stableMark = new Uint8Array(n);

  // 辺（盤のふち）の、確定石の表。辺の石は、その辺の線の上でしか、裏返されない（ほかの3本の筋では、辺の石は、線の端だから）。
  //   そこで、辺1本（size マス）の「黒・白・空」の組み合わせ（3の size 乗通り）ごとに、「この先、どんな順番で、辺に石が置かれても、
  //   一度も裏返されない石」を、あらかじめ調べておく。置ける場所・置ける色は、ぜんぶ許す（本当に置けるかは調べない）ので、
  //   「たしかに裏返されない」ことだけが言える（数え漏れはあっても、数えすぎはない）。
  const edgeLines = [
    Array.from({ length: size }, (_, i) => i),
    Array.from({ length: size }, (_, i) => (size - 1) * size + i),
    Array.from({ length: size }, (_, i) => i * size),
    Array.from({ length: size }, (_, i) => i * size + size - 1),
  ];
  let edgeStable = null; // edgeStable[組み合わせ] = 裏返されない石のビット（ビット i = 辺の i 番目のマス）
  function buildEdgeTable() {
    const L = size;
    const total = 3 ** L;
    const pow = Array.from({ length: L }, (_, i) => 3 ** i);
    const flippedEver = new Int32Array(total).fill(-1);
    const digits = (code) => Array.from({ length: L }, (_, i) => Math.floor(code / pow[i]) % 3); // 0 空、1 黒、2 白
    const ever = (code) => {
      if (flippedEver[code] >= 0) return flippedEver[code];
      const d = digits(code);
      let res = 0;
      for (let i = 0; i < L; i++) {
        if (d[i] !== 0) continue;
        for (let k = 1; k <= 2; k++) {
          const nd = d.slice();
          nd[i] = k;
          let fm = 0;
          for (const step of [-1, 1]) {
            let j = i + step;
            let run = 0;
            while (j >= 0 && j < L && d[j] === 3 - k) { run |= 1 << j; j += step; }
            if (run && j >= 0 && j < L && d[j] === k) { fm |= run; for (let t = 0; t < L; t++) if (run >> t & 1) nd[t] = k; }
          }
          let nc = 0;
          for (let t = 0; t < L; t++) nc += nd[t] * pow[t];
          res |= fm | ever(nc);
        }
      }
      flippedEver[code] = res;
      return res;
    };
    const table = new Int32Array(total);
    for (let code = 0; code < total; code++) {
      const d = digits(code);
      let occ = 0;
      for (let i = 0; i < L; i++) if (d[i] !== 0) occ |= 1 << i;
      table[code] = occ & ~ever(code);
    }
    return table;
  }

  // 確定石の数を数える。[黒の確定石, 白の確定石]。盤は変えない。
  //   確定石＝もう裏返されない石。ここでは、「たしかに裏返されない石」だけを数える（数え漏れは、あってもよい）。
  //   はじめに、辺の石のうち、辺の表（上）で「裏返されない」と分かる石に、印をつける（角の石は、いつも印がつく）。
  //   そのあと、つぎの石にも、印をつけていく。4本の筋（横・縦・ななめ2本）の、どれについても、つぎのどれかが成り立つ石：
  //     ・その筋の線が、すべて埋まっている　・その筋の片どなりが、盤の外　・その筋の片どなりが、同じ色の確定石
  //     ・その筋の両どなりが、どちらも確定石（色は問わない。間にはさまれた石は、裏返す場所がない）
  //   空の状態から、確定石を増やしていくので、「確定石だから確定石」という、ぐるぐる回りの判定にはならない。
  //   例：角の石、角から同じ色が続く辺の石、盤が埋まったときの全部の石。
  function stableCounts(board) {
    if (edgeStable === null) edgeStable = buildEdgeTable();
    for (let li = 0; li < lineCells.length; li++) {
      const cells = lineCells[li];
      let full = 1;
      for (let j = 0; j < cells.length; j++) if (board[cells[j]] === EMPTY) { full = 0; break; }
      lineFull[li] = full;
    }
    stableMark.fill(0);
    for (let e = 0; e < 4; e++) {
      const cells = edgeLines[e];
      let code = 0;
      let mul = 1;
      for (let i = 0; i < size; i++) {
        const v = board[cells[i]];
        code += (v === EMPTY ? 0 : v === BLACK ? 1 : 2) * mul;
        mul *= 3;
      }
      const bits = edgeStable[code];
      if (bits) for (let i = 0; i < size; i++) if (bits >> i & 1) stableMark[cells[i]] = 1;
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (let idx = 0; idx < n; idx++) {
        const col = board[idx];
        if (col === EMPTY || stableMark[idx]) continue;
        let ok = true;
        for (let a = 0; a < 4 && ok; a++) {
          if (lineFull[axLine[idx * 4 + a]]) continue;
          const p = axNb[idx * 8 + a * 2];
          const q = axNb[idx * 8 + a * 2 + 1];
          if (p < 0 || q < 0) continue;
          if ((stableMark[p] && board[p] === col) || (stableMark[q] && board[q] === col)) continue;
          if (stableMark[p] && stableMark[q]) continue;
          ok = false;
        }
        if (ok) { stableMark[idx] = 1; changed = true; }
      }
    }
    let b = 0, w = 0;
    for (let idx = 0; idx < n; idx++) if (stableMark[idx]) { if (board[idx] === BLACK) b++; else w++; }
    return [b, w];
  }
  // どのマスが確定石か（1 = 確定石）。試験と、図を作るための道具。
  function stableCells(board) {
    stableCounts(board);
    return Uint8Array.from(stableMark);
  }

  // 8方向のとなり（盤の外は -1）。外側の石と、空きのかたまりの計算に使う。
  const nb8 = new Int16Array(n * 8).fill(-1);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let k = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < size && cc >= 0 && cc < size) nb8[(r * size + c) * 8 + k] = rr * size + cc;
          k++;
        }
      }
    }
  }
  // 外側の石の数。[黒, 白]。「外側の石」＝ まわり8マスのどこかに、空きマスがある石。
  //   外側の石が多いと、相手に打てる場所を、たくさんあげることになる。
  function frontierCounts(board) {
    let b = 0, w = 0;
    for (let idx = 0; idx < n; idx++) {
      const col = board[idx];
      if (col === EMPTY) continue;
      for (let k = 0; k < 8; k++) {
        const q = nb8[idx * 8 + k];
        if (q >= 0 && board[q] === EMPTY) { if (col === BLACK) b++; else w++; break; }
      }
    }
    return [b, w];
  }
  // idx（空きマス）を含む、空きマスのかたまり（ななめにもつながっている空きマスの集まり）の大きさ。idx が空きでなければ 0。
  const regionSeen = new Uint8Array(n);
  const regionStack = new Int16Array(n);
  function emptyRegionSize(board, idx) {
    if (board[idx] !== EMPTY) return 0;
    regionSeen.fill(0);
    let top = 0, count = 0;
    regionStack[top++] = idx;
    regionSeen[idx] = 1;
    while (top > 0) {
      const cur = regionStack[--top];
      count++;
      for (let k = 0; k < 8; k++) {
        const q = nb8[cur * 8 + k];
        if (q >= 0 && !regionSeen[q] && board[q] === EMPTY) { regionSeen[q] = 1; regionStack[top++] = q; }
      }
    }
    return count;
  }

  // マス番号 <-> "A1" 形式（列が英字、行が数字）
  function moveToString(idx) {
    return String.fromCharCode(65 + (idx % size)) + (Math.floor(idx / size) + 1);
  }
  function parseMove(str) {
    const m = /^([A-Za-z])([0-9]+)$/.exec(str);
    if (!m) return -1;
    const c = m[1].toUpperCase().charCodeAt(0) - 65;
    const r = parseInt(m[2], 10) - 1;
    if (c < 0 || c >= size || r < 0 || r >= size) return -1;
    return r * size + c;
  }

  return {
    size, n, initialBoard, flipsAt, flipsAndOpenness, applyMove, hasMove, legalMoves, moveList,
    count, diff, solve, nextTurn, moveToString, parseMove, canMove, stableCounts, stableCells, frontierCounts, emptyRegionSize,
  };
}

// 盤の大きさごとのエンジン（1度だけ作って使い回す。Worker の中でも、盤の長さから大きさを決めて、これを使う）。
export const BOARD_SIZES = [6, 8];
const engines = new Map();
export function engineFor(size) {
  let e = engines.get(size);
  if (!e) {
    if (!BOARD_SIZES.includes(size)) throw new Error(t("盤の大きさは 6 か 8 です（{size} は使えません）。", { size }));
    e = createEngine(size);
    engines.set(size, e);
  }
  return e;
}
// 1次元の盤の長さ（36 か 64）から、盤の大きさ（6 か 8）を求める。合わなければ、エラー。
export function sizeOfBoard(board) {
  const size = Math.round(Math.sqrt(board.length));
  if (size * size !== board.length || !BOARD_SIZES.includes(size)) throw new Error(t("盤の長さが正しくありません（{len}。36 か 64 です）。", { len: board.length }));
  return size;
}
