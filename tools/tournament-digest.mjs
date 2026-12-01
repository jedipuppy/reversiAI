// 大会の棋譜のダイジェスト（Node の同一プロセスで、サンプルAIだけの大会を走らせた結果）。
// tools/browser-check-tournament.js の「Worker 経由の結果が、同一プロセスの結果と一致する」確認の、期待値を作る。
//   使い方: node tools/tournament-digest.mjs        （種777、4ラウンド、開局4手）
import { SAMPLES } from "../assets/js/engine/samples.js";
import { toNested } from "../assets/js/engine/legacy.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { runTournament } from "../assets/js/tournament/runner.js";

const names = ["AI1", "AI2", "AI3", "AI4", "AI5"];
const label = (n) => "AIサンプル" + n.slice(2);
const player = (name) => ({
  id: name,
  async chooseMove({ board, turn, seed }) {
    const o = Math.random;
    Math.random = mulberry32(seed);
    try {
      const r = SAMPLES[name](toNested(board), turn);
      return { ok: true, idx: r[0][0] * 6 + r[0][1] };
    } finally {
      Math.random = o;
    }
  },
});
// ページの参加者の id は e0, e1, …（並び順）。割り振りは id の並びで決まるので、同じ id を使う。
const entries = names.map((n, i) => ({ id: "e" + i, name: label(n), sampleName: n }));
const out = await runTournament({ entries, options: { rounds: 4, seed: 777, openingPlies: 4, maxConcurrent: 2 }, makePlayer: (e) => player(e.sampleName) });
const nameOf = Object.fromEntries(entries.map((e) => [e.id, e.name]));
const recs = {};
for (const r of out.results) recs[`${r.round + 1}|${nameOf[r.black]}|${nameOf[r.white]}`] = r.record;
const keys = Object.keys(recs).sort();
const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
};
console.log(JSON.stringify({ games: keys.length, digest: fnv(keys.map((k) => k + "=" + recs[k]).join("\n")) }));
