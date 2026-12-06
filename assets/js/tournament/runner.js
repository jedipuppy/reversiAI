// 大会の進行役：ラウンドごとに、対局を並行して進める。画面にも Worker にも依存しない（players を渡してもらう）。
//
//   entries:   [{ id, name }]
//   makePlayer(entry) => player（referee.js を参照）。{ dispose() } があれば、終わりに呼ぶ。
//   policy:    失敗のときの扱い（"random" か "forfeit"）
//   maxFailures / maxTimeouts: 失敗の合計・時間切れの回数が、この数に達した参加者は「失格」にして、残りの対局は、打たずに負けにする
//   maxConcurrent: 同時に進める対局の数の上限（同じ人は、同時に2局には出ない）
import { buildRounds, pickRunnable } from "./schedule.js";
import { playGame } from "./referee.js";
import { t } from "../i18n.js";

export const DEFAULT_OPTIONS = {
  rounds: 10,
  seed: 1,
  openingPlies: 4,
  policy: "random",
  maxFailures: 30,
  maxTimeouts: 8,
  maxConcurrent: 4,
};

// 戻り値: { results, disqualified: { id: 理由 }, cancelled, completedRounds, totalRounds, elapsedMs }
//   results の各要素: { id, round, black, white, diff, forfeit, walkover, record, fails, opening, gameSeed }
export async function runTournament({ entries, options = {}, makePlayer, onProgress = () => {}, onGame = () => {}, isCancelled = () => false }) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const ids = entries.map((e) => e.id);
  const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
  const schedule = buildRounds({ entryIds: ids, rounds: o.rounds, seed: o.seed, openingPlies: o.openingPlies });
  const totalGames = schedule.reduce((a, r) => a + r.games.length, 0);
  const players = {};
  const getPlayer = (id) => (players[id] ||= makePlayer(byId[id]));
  const counts = Object.fromEntries(ids.map((id) => [id, { failures: 0, timeouts: 0 }]));
  const disqualified = {};
  const results = [];
  const t0 = Date.now();
  let completedRounds = 0;
  let cancelled = false;

  const record = (res) => {
    results.push(res);
    onGame(res);
    const done = results.length;
    const elapsed = Date.now() - t0;
    onProgress({ done, total: totalGames, round: res.round, elapsedMs: elapsed, etaMs: done > 0 ? (elapsed / done) * (totalGames - done) : null, disqualified: { ...disqualified } });
  };
  // 失敗は、起きた瞬間に数える（対局の途中でも、上限に達したら、すぐ失格にして、その対局を打ち切る）
  const countFailure = (id, kind) => {
    counts[id].failures++;
    if (kind === "timeout") counts[id].timeouts++;
    if (!disqualified[id]) {
      if (counts[id].timeouts >= o.maxTimeouts) disqualified[id] = t("時間切れが{n}回になったため、失格", { n: counts[id].timeouts });
      else if (counts[id].failures >= o.maxFailures) disqualified[id] = t("失敗が{n}回になったため、失格", { n: counts[id].failures });
    }
    return !!disqualified[id];
  };

  for (const round of schedule) {
    if (isCancelled()) {
      cancelled = true;
      break;
    }
    const queue = [...round.games];
    const busy = new Set();
    let active = 0;
    await new Promise((resolve) => {
      const pump = () => {
        if (isCancelled()) {
          cancelled = true;
          if (active === 0) resolve();
          return;
        }
        // 失格の人が出る対局は、打たずに、相手の勝ちにする
        for (let i = queue.length - 1; i >= 0; i--) {
          const g = queue[i];
          const bDq = !!disqualified[g.black];
          const wDq = !!disqualified[g.white];
          if (!bDq && !wDq) continue;
          queue.splice(i, 1);
          record({
            id: g.id, round: g.round, black: g.black, white: g.white, diff: 0,
            forfeit: bDq && !wDq ? 1 : wDq && !bDq ? -1 : 0, walkover: true, record: "", fails: null, opening: g.opening, gameSeed: g.gameSeed,
          });
        }
        while (active < o.maxConcurrent) {
          const i = pickRunnable(queue, busy);
          if (i < 0) break;
          const g = queue.splice(i, 1)[0];
          busy.add(g.black);
          busy.add(g.white);
          active++;
          playGame({
            black: getPlayer(g.black), white: getPlayer(g.white), opening: g.opening, gameSeed: g.gameSeed, policy: o.policy, isCancelled,
            onFailure: (side, kind) => countFailure(side === 1 ? g.black : g.white, kind),
          }).then(
            (res) => res,
            (err) => ({ cancelled: false, diff: 0, forfeit: 0, record: "", fails: null, crashed: String(err && err.message ? err.message : err) })
          ).then((res) => {
            busy.delete(g.black);
            busy.delete(g.white);
            active--;
            if (!res.cancelled) {
              record({ id: g.id, round: g.round, black: g.black, white: g.white, walkover: false, opening: g.opening, gameSeed: g.gameSeed, ...res });
            } else {
              cancelled = true;
            }
            pump();
          });
        }
        if (queue.length === 0 && active === 0) resolve();
      };
      pump();
    });
    if (cancelled) break;
    completedRounds++;
  }
  for (const p of Object.values(players)) {
    try {
      if (p && p.dispose) p.dispose();
    } catch (e) {
      // 後片づけの失敗は、無視する
    }
  }
  return { results, disqualified, cancelled, completedRounds, totalRounds: o.rounds, elapsedMs: Date.now() - t0 };
}
