// 授業で使うサンプルAI（AIサンプル1〜5）が、強さの順に並んでいること。
// 同じ種の乱数で先後を入れ替えて戦うので、結果は毎回同じ。サンプルAIや調整つまみ（PARAMS）を変えたときの確認用。
import test from "node:test";
import assert from "node:assert/strict";
import { E, nested } from "./helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { SAMPLES } from "../assets/js/engine/samples.js";

function play(black, white, seed) {
  Math.random = mulberry32(seed);
  const board = E.initialBoard();
  let turn = 1;
  for (;;) {
    const out = SAMPLES[turn === 1 ? black : white](nested(board), turn);
    E.applyMove(board, out[0][0] * 6 + out[0][1], turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return E.diff(board);
    turn = nt.turn;
  }
}

// upper が lower に勝つ割合（先後を入れ替えて、それぞれ games 局）
function winRate(upper, lower, games) {
  let s = 0;
  for (let g = 0; g < games; g++) {
    const d1 = play(upper, lower, 9000 + g); // upper が黒
    s += d1 > 0 ? 1 : d1 === 0 ? 0.5 : 0;
    const d2 = play(lower, upper, 9500 + g); // upper が白
    s += d2 < 0 ? 1 : d2 === 0 ? 0.5 : 0;
  }
  return s / (2 * games);
}

test("隣り合うサンプルAIは、番号が大きいほうが強い（勝率 0.6 以上）", (t) => {
  const orig = Math.random;
  try {
    for (const [lo, hi] of [["AI1", "AI2"], ["AI2", "AI3"], ["AI3", "AI4"], ["AI4", "AI5"]]) {
      const r = winRate(hi, lo, 60);
      t.diagnostic(`${hi} が ${lo} に勝つ割合: ${r.toFixed(2)}`);
      assert.ok(r >= 0.6, `${hi} が ${lo} に勝つ割合が ${r.toFixed(2)}（0.6 未満）`);
    }
  } finally {
    Math.random = orig;
  }
});
