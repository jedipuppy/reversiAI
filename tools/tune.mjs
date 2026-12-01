// サンプルAIの調整用：設定を変えて、AI同士の勝率を測る。
//   使い方: node tools/tune.mjs '<上書きのJSON>' <1組あたりの対局数（先後入れ替えで2倍）> [AI名,AI名,...]
//   例:     node tools/tune.mjs '{"AI4":{"ENDGAMEPHASE":9}}' 100 AI2,AI3,AI4,AI5
//   出力: 隣り合うAI同士の勝率（上の番号が下の番号に勝つ割合）と、全体の勝率
import { E, nested } from "../tests/helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { SAMPLES, PARAMS } from "../assets/js/engine/samples.js";

const [overrideJson = "{}", gamesArg = "100", namesArg = "AI1,AI2,AI3,AI4,AI5"] = process.argv.slice(2);
const over = JSON.parse(overrideJson);
for (const [ai, p] of Object.entries(over)) Object.assign(PARAMS[ai], p);
const names = namesArg.split(",");
const N = parseInt(gamesArg, 10);

function play(black, white, seed) {
  Math.random = mulberry32(seed);
  const board = E.initialBoard();
  let turn = 1;
  for (;;) {
    const out = SAMPLES[turn === 1 ? black : white](nested(board), turn);
    const idx = out[0][0] * 6 + out[0][1];
    E.applyMove(board, idx, turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return E.diff(board);
    turn = nt.turn;
  }
}
const score = {};
const games = {};
for (const a of names) for (const b of names) if (a !== b) { score[a + b] = 0; games[a + b] = 0; }
for (const a of names) for (const b of names) {
  if (a === b) continue;
  for (let g = 0; g < N; g++) {
    const d = play(a, b, 5000 + g);
    const pa = d > 0 ? 1 : d === 0 ? 0.5 : 0;
    score[a + b] += pa; score[b + a] += 1 - pa; games[a + b]++; games[b + a]++;
  }
}
const wr = (a, b) => score[a + b] / games[a + b];
const adj = [];
for (let i = 0; i + 1 < names.length; i++) adj.push(`${names[i + 1]}>${names[i]} ${wr(names[i + 1], names[i]).toFixed(2)}`);
const overall = names.map((a) => {
  let s = 0, n = 0;
  for (const b of names) if (a !== b) { s += score[a + b]; n += games[a + b]; }
  return `${a} ${(s / n).toFixed(2)}`;
});
console.log(JSON.stringify(over), "\n  隣同士:", adj.join("  "), "\n  全体:", overall.join("  "));
