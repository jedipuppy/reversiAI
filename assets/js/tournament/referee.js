// 審判：盤と手番を持ち、AIの返事を毎回確かめる（AIの返事は、信用しない）。
//
// player = { id, chooseMove({ board（1次元）, turn, seed, ply }) => Promise<{ ok: true, idx } | { ok: false, kind, message? }> }
//   kind: "timeout"（時間切れ）／ "error"（エラー・手を返さない）／ "illegal"（打てない場所）／ "cancelled"（中止）
//
// 失敗したとき（policy）：
//   "random"  … 審判が、ランダムな手を代わりに打つ（失敗は数える）
//   "forfeit" … その対局は、失敗した側の負け
import { engine, startPosition, play, result } from "../game.js";
import { mulberry32 } from "../engine/prng.js";
import { hash32 } from "./schedule.js";

const emptyFails = () => ({ timeout: 0, error: 0, illegal: 0 });

// 戻り値:
//   { cancelled: true }
//   { cancelled: false, diff（黒−白）, forfeit（負けにした側の 1 / -1、なければ 0）, record（"C4D3…"）, fails: { 1: {...}, -1: {...} }, plies }
//   onFailure(side, kind, fails): 失敗のたびに呼ばれる。true を返すと、その場で対局を打ち切り、失敗した側の負けにする
//   （失格の上限に達した参加者に、対局の残りの手ぶんの時間を使わせないため）。このとき forfeit は失敗した側、disqualified: true。
export async function playGame({ black, white, opening = [], gameSeed = 1, policy = "random", isCancelled = () => false, onFailure = () => false }) {
  const players = { 1: black, [-1]: white };
  const fails = { 1: emptyFails(), [-1]: emptyFails() };
  let pos = startPosition();
  const moves = [];
  // 開局：決まった手を、そのまま並べる
  for (const idx of opening) {
    const next = play(pos, idx);
    if (!next) break;
    pos = next;
    moves.push(idx);
  }
  const rec = () => moves.map((m) => engine.moveToString(m)).join("");
  while (!pos.over) {
    if (isCancelled()) return { cancelled: true };
    const side = pos.turn;
    const legal = engine.legalMoves(pos.board, side);
    const ply = moves.length;
    let reply;
    try {
      reply = await players[side].chooseMove({ board: pos.board.slice(), turn: side, seed: hash32(gameSeed, ply), ply });
    } catch (e) {
      reply = { ok: false, kind: "error", message: String(e && e.message ? e.message : e) };
    }
    if (reply && reply.kind === "cancelled") return { cancelled: true };
    let idx = -1;
    if (reply && reply.ok && legal.includes(reply.idx)) {
      idx = reply.idx;
    } else {
      const kind = !reply || reply.ok ? "illegal" : reply.kind === "timeout" ? "timeout" : reply.kind === "illegal" ? "illegal" : "error";
      fails[side][kind]++;
      const abort = onFailure(side, kind, fails[side]) === true;
      if (policy === "forfeit" || abort) {
        return { cancelled: false, diff: side === 1 ? -engine.n : engine.n, forfeit: side, record: rec(), fails, plies: ply, disqualified: abort };
      }
      const rng = mulberry32(hash32(gameSeed, ply, 7));
      idx = legal[Math.floor(rng() * legal.length)];
    }
    pos = play(pos, idx);
    moves.push(idx);
  }
  return { cancelled: false, diff: result(pos), forfeit: 0, record: rec(), fails, plies: moves.length };
}
