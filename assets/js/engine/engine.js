// リバーシのルールエンジン（共通）。
//
// 盤は Int8Array（1次元）。マス番号 idx = 行 * size + 列。値は 空き=0、黒=1、白=-1。
// （6×6 = 36マスは、JavaScript のビット演算（32bit）に収まらないのでビットボードにはしていません。）
// 行は、昔のコードの board[x][y] の x、列は y に当たります。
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
    count, diff, solve, nextTurn, moveToString, parseMove, canMove,
  };
}
