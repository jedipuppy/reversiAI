// モンテカルロ木探索（MCTS）：評価表を一切持たず、「ランダムに最後まで打つ」を何度も繰り返して、手を選ぶ。
//   予算は、時間ではなく「繰り返す回数（iterations）」で決める（端末の速さに関係なく、同じ種なら同じ手になる）。
import { engineFor, sizeOfBoard } from "../engine/engine.js";

// いま読んでいる盤の大きさのエンジン（mctsChoose の最初に、盤の長さ（36 か 64）から決める。6×6 でも 8×8 でも動く）
let engine = engineFor(6);

function randomPlayout(board, turn, rng) {
  const b = board.slice();
  let t = turn;
  for (;;) {
    const moves = engine.legalMoves(b, t);
    if (moves.length === 0) {
      if (!engine.hasMove(b, -t)) return engine.diff(b);
      t = -t;
      continue;
    }
    engine.applyMove(b, moves[Math.floor(rng() * moves.length)], t);
    const nt = engine.nextTurn(b, t);
    if (nt.over) return engine.diff(b);
    t = nt.turn;
  }
}

const resultFor = (diff, side) => (diff * side > 0 ? 1 : diff === 0 ? 0.5 : 0);

// board（1次元）、turn の番。戻り値：選んだマス番号。rng は 0以上1未満の乱数の関数。
export function mctsChoose(board, turn, { iterations = 200, rng, c = 1.4 } = {}) {
  engine = engineFor(sizeOfBoard(board));
  const rootMoves = engine.legalMoves(board, turn);
  if (rootMoves.length === 0) return -1; // 打てる手がない
  if (rootMoves.length === 1) return rootMoves[0];
  const root = { board, turn, parent: null, move: -1, mover: 0, children: [], untried: rootMoves.slice(), n: 0, w: 0, over: false };
  for (let it = 0; it < iterations; it++) {
    // 1. 選ぶ：まだ試していない手がない節は、いちばん良さそうな子へ進む
    let node = root;
    while (!node.over && node.untried.length === 0 && node.children.length > 0) {
      let best = null;
      let bestScore = -Infinity;
      const lnN = Math.log(node.n + 1);
      for (const ch of node.children) {
        const s = ch.w / ch.n + c * Math.sqrt(lnN / ch.n);
        if (s > bestScore) {
          bestScore = s;
          best = ch;
        }
      }
      node = best;
    }
    // 2. 広げる：試していない手を1つ打つ
    if (!node.over && node.untried.length > 0) {
      const k = Math.floor(rng() * node.untried.length);
      const m = node.untried.splice(k, 1)[0];
      const b = node.board.slice();
      engine.applyMove(b, m, node.turn);
      const nt = engine.nextTurn(b, node.turn);
      const child = {
        board: b, turn: nt.turn, parent: node, move: m, mover: node.turn, children: [], untried: nt.over ? [] : engine.legalMoves(b, nt.turn), n: 0, w: 0, over: nt.over,
      };
      node.children.push(child);
      node = child;
    }
    // 3. 最後まで、ランダムに打つ
    const diff = node.over ? engine.diff(node.board) : randomPlayout(node.board, node.turn, rng);
    // 4. 結果を、さかのぼって足す（その節に打った側にとっての勝ち）
    for (let n = node; n; n = n.parent) {
      n.n++;
      if (n.mover !== 0) n.w += resultFor(diff, n.mover);
    }
  }
  // 最もよく試された手を選ぶ（同数なら、勝率の高いほう、それも同じなら、マス番号の小さいほう）
  let best = null;
  for (const ch of root.children) {
    if (!best || ch.n > best.n || (ch.n === best.n && (ch.w / ch.n > best.w / best.n || (ch.w / ch.n === best.w / best.n && ch.move < best.move)))) best = ch;
  }
  return best.move;
}
