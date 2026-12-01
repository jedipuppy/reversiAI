// ミッションの、しきい値を決めるための測定：ひな形・模範解答が、サンプルAIに対して、どれだけ得点するか。
//   使い方: node tools/missions-calibrate.mjs [対局数（偶数）] [種の数]
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { runAI } from "../assets/js/ai-core.js";
import { toNested } from "../assets/js/engine/legacy.js";
import { runTournament } from "../assets/js/tournament/runner.js";
import { samplePlayer } from "../assets/js/ml/ml-players.js";
import { TEMPLATE, withTable, withOpenness, withEndgame, lookahead, TABLE_CORNER, TABLE_STRONG } from "../tests/mission-solutions.mjs";

export function codePlayer(code, id = "me") {
  return {
    id,
    async chooseMove({ board, turn, seed }) {
      const orig = Math.random;
      try {
        const r = runAI({ kind: "code", code, board: toNested(board), turn, seed });
        if (!r.move) return { ok: false, kind: "error", message: "no move" };
        return { ok: true, idx: r.move[0] * 6 + r.move[1] };
      } catch (e) {
        return { ok: false, kind: "error", message: String(e && e.message ? e.message : e) };
      } finally {
        Math.random = orig;
      }
    },
  };
}

// code が、サンプルAI opp と games 局（先後半分ずつ）戦った、得点の割合
export async function pointsRate(code, opp, games, seed) {
  const res = await runTournament({
    entries: [{ id: "me" }, { id: "opp" }],
    options: { rounds: games / 2, seed, openingPlies: 4, policy: "forfeit", maxConcurrent: 1 },
    makePlayer: (e) => (e.id === "me" ? codePlayer(code) : samplePlayer(opp)),
  });
  let pts = 0;
  for (const r of res.results) {
    const myBlack = r.black === "me";
    const d = myBlack ? r.diff : -r.diff;
    pts += r.forfeit ? (r.forfeit === (myBlack ? 1 : -1) ? 0 : 1) : d > 0 ? 1 : d === 0 ? 0.5 : 0;
  }
  return pts / res.results.length;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const games = Number(process.argv[2] ?? 30);
  const nSeeds = Number(process.argv[3] ?? 3);
  const sols = {
    "Se 強い表+終盤12": withEndgame(withTable(TABLE_STRONG, 0), 12),
    "Se10 強い表+終盤10": withEndgame(withTable(TABLE_STRONG, 0), 10),
    "R4 MinMax3+終盤12": lookahead({ depth: 3, empties: 12 }),
    "R4b MinMax2+終盤12": lookahead({ depth: 2, empties: 12 }),
    "R5 AlphaBeta4+終盤12": lookahead({ depth: 4, empties: 12, alphabeta: true }),
  };
  for (const [name, code] of Object.entries(sols)) {
    const row = [];
    for (const opp of ["AI1", "AI2", "AI3", "AI4", "AI5"]) {
      const rs = [];
      for (let s = 1; s <= nSeeds; s++) rs.push(await pointsRate(code, opp, games, 100 + s));
      row.push(`${opp}:${rs.map((x) => x.toFixed(2)).join("/")}`);
    }
    console.log(name.padEnd(22), row.join("  "));
  }
}
