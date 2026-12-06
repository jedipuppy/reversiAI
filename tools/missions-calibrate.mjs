// ミッションの、しきい値を決めるための測定：ひな形・答えのコードが、サンプルAIに対して、どれだけ得点するか。
//   使い方: node tools/missions-calibrate.mjs [対局数（偶数）] [種の数]
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { runAI } from "../assets/js/ai-core.js";
import { sizeOfBoard } from "../assets/js/engine/engine.js";
import { runTournament } from "../assets/js/tournament/runner.js";
import { samplePlayer } from "../assets/js/ml/ml-players.js";
import { SAMPLE_NAMES } from "../assets/js/engine/samples.js";
import { CODE_OPENNESS, CODE_MOBILITY, CODE_STABLE, CODE_ENDGAME, CODE_LOOKAHEAD, CODE_PRUNING } from "../assets/js/lesson/missions.js";
import { TEMPLATE, withTable, TABLE_CORNER } from "../tests/mission-solutions.mjs";

export function codePlayer(code, id = "me") {
  return {
    id,
    async chooseMove({ board, turn, seed }) {
      const orig = Math.random;
      try {
        const r = runAI({ kind: "code", code, board, turn, seed });
        return { ok: true, idx: r.move[0] * sizeOfBoard(board) + r.move[1] };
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
  const games = Number(process.argv[2] ?? 40);
  const nSeeds = Number(process.argv[3] ?? 4);
  const sols = {
    "ひな形": TEMPLATE,
    "S1 角の表": withTable(TABLE_CORNER, 0),
    "S2 表+開放度": CODE_OPENNESS,
    "S2b 表+相手の手の数": CODE_MOBILITY,
    "S2c +確定石": CODE_STABLE,
    "S3 表+終盤12": CODE_ENDGAME,
    "S4 4手読み+終盤12": CODE_LOOKAHEAD,
    "S5 枝刈り5手+終盤12": CODE_PRUNING,
  };
  for (const [name, code] of Object.entries(sols)) {
    const row = [];
    for (const opp of SAMPLE_NAMES) {
      const rs = [];
      for (let s = 1; s <= nSeeds; s++) rs.push(await pointsRate(code, opp, games, 100 + s));
      const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
      row.push(`${opp}:${mean.toFixed(2)}[${Math.min(...rs).toFixed(2)}-${Math.max(...rs).toFixed(2)}]`);
    }
    console.log(name.padEnd(20), row.join("  "));
  }
}
