// 大会の対戦の割り振り（画面に依存しない部分）。
//
// ・ラウンド制：1ラウンドで、全員が全員と、先手・後手を入れ替えて2局ずつ戦う。
//   どのラウンドで止めても、先手・後手が釣り合った表になる。
// ・同じ組の2局（先手・後手を入れ替えたもの）は、同じ「最初のランダムな数手」から始める。
//   （乱数を使わない（毎回同じ手を打つ）AIでも、ラウンドごとに違う対局になり、先手・後手の有利不利も打ち消される。）
// ・種（seed）から、すべてが決まる。同じ種なら、同じ対局の組み合わせ・同じ開局になる。
import { engine, startPosition, play } from "../game.js";
import { mulberry32 } from "../engine/prng.js";

// 数の並びから、32bit の種を作る
export function hash32(...nums) {
  let h = 0x811c9dc5;
  for (const n of nums) {
    let x = Math.floor(Number(n)) >>> 0;
    for (let i = 0; i < 4; i++) {
      h ^= x & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      x >>>= 8;
    }
  }
  return h >>> 0;
}

// 種から、開局のランダムな手（マス番号の並び）を作る。パスや終局になったら、そこまで。
export function makeOpening(seed, plies) {
  const rng = mulberry32(seed);
  let pos = startPosition();
  const moves = [];
  for (let i = 0; i < plies; i++) {
    const legal = engine.legalMoves(pos.board, pos.turn);
    if (legal.length === 0) break;
    const next = play(pos, legal[Math.floor(rng() * legal.length)]);
    if (next.over) break;
    pos = next;
    moves.push(next.move);
  }
  return moves;
}

// ラウンドの一覧。entryIds は参加者の識別子（文字列）の並び。
//   戻り値: [{ round, games: [{ id, round, a, b, black, white, opening, gameSeed }] }]
//   a, b は組の2人（a は ids の順で先）。black / white は、その対局での先手・後手。
export function buildRounds({ entryIds, rounds, seed = 1, openingPlies = 4 }) {
  const out = [];
  for (let r = 0; r < rounds; r++) {
    const games = [];
    for (let i = 0; i < entryIds.length; i++) {
      for (let j = i + 1; j < entryIds.length; j++) {
        const a = entryIds[i];
        const b = entryIds[j];
        const openingSeed = hash32(seed, r, i, j);
        const opening = makeOpening(openingSeed, openingPlies);
        // ラウンドごとに、a が先手の対局と、後手の対局を、1局ずつ
        for (const aBlack of [true, false]) {
          games.push({
            id: `r${r}:${i}-${j}:${aBlack ? "a" : "b"}`,
            round: r,
            a,
            b,
            black: aBlack ? a : b,
            white: aBlack ? b : a,
            opening,
            gameSeed: hash32(seed, r, i, j, aBlack ? 1 : 2),
          });
        }
      }
    }
    // 同じ人が続けて当たらないように、並び順を種で混ぜる（結果には関係しない。待ち時間をならすため）
    const rng = mulberry32(hash32(seed, r, 99));
    for (let k = games.length - 1; k > 0; k--) {
      const m = Math.floor(rng() * (k + 1));
      [games[k], games[m]] = [games[m], games[k]];
    }
    out.push({ round: r, games });
  }
  return out;
}

// 待っている対局のうち、いま始められるもの（2人とも空いている）の位置。なければ -1。
//   busy は、いま対局中の参加者の Set。先頭に近いものを優先する。
export function pickRunnable(queue, busy) {
  for (let i = 0; i < queue.length; i++) {
    if (!busy.has(queue[i].black) && !busy.has(queue[i].white)) return i;
  }
  return -1;
}
