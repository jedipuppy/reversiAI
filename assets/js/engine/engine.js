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
    const base = idx * 8;
    for (let d = 0; d < 8; d++) {
      const ray = rays[base + d];
      const len = ray.length;
      let k = 0;
      while (k < len && board[ray[k]] === opp) k++;
      if (k > 0 && k < len && board[ray[k]] === color) flips += k;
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
    const base = idx * 8;
    for (let d = 0; d < 8; d++) {
      const ray = rays[base + d];
      const len = ray.length;
      let k = 0;
      while (k < len && board[ray[k]] === opp) k++;
      if (k > 0 && k < len && board[ray[k]] === color) {
        for (let j = 0; j < k; j++) board[ray[j]] = color;
        flips += k;
      }
    }
    if (flips > 0) board[idx] = color;
    return flips;
  }

  function hasMove(board, color) {
    for (let idx = 0; idx < n; idx++) if (board[idx] === EMPTY && flipsAt(board, idx, color) > 0) return true;
    return false;
  }

  // 打てるマス番号（番号の小さい順＝行、列の順）
  function legalMoves(board, color) {
    const res = [];
    for (let idx = 0; idx < n; idx++) if (board[idx] === EMPTY && flipsAt(board, idx, color) > 0) res.push(idx);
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
  function solve(board, color, alpha = -n, beta = n, passed = false) {
    // 先に打てる手を集める
    const moves = [];
    for (let idx = 0; idx < n; idx++) if (board[idx] === EMPTY && flipsAt(board, idx, color) > 0) moves.push(idx);
    if (moves.length === 0) {
      if (passed) return diff(board);
      if (!hasMove(board, -color)) return diff(board);
      return solve(board, -color, alpha, beta, true);
    }
    if (color === BLACK) {
      let best = -Infinity;
      for (let i = 0; i < moves.length; i++) {
        const child = board.slice();
        applyMove(child, moves[i], color);
        const v = solve(child, -color, alpha, beta, false);
        if (v > best) best = v;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }
    let best = Infinity;
    for (let i = 0; i < moves.length; i++) {
      const child = board.slice();
      applyMove(child, moves[i], color);
      const v = solve(child, -color, alpha, beta, false);
      if (v < best) best = v;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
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
    count, diff, solve, nextTurn, moveToString, parseMove,
  };
}
