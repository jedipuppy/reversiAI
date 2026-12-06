// tests/lv6-parity.test.mjs から、盤の大きさごとに別のプロセスで動かす（tools/lv6/features.mjs は、環境変数 LV6_SIZE で大きさが決まるため）。
// めいじん（AI6）のコードの evaluate が、評価の数字（lv6-weights*.js）と、tools/lv6/features.mjs の材料から求めた値と、同じになることを確かめる。
// ずれていると、評価の数字を求めたときと違う評価で打つことになり、AI が静かに弱くなる。
import { vector, SIZE, E, NUM_CLASSES } from "../tools/lv6/features.mjs";
import { SAMPLE_CODE, SAMPLE_CODE_8 } from "../assets/js/engine/samples.js";
import { LV6_CONFIG } from "../assets/js/engine/lv6-config.js";
import W6 from "../assets/js/engine/lv6-weights.js";
import W8 from "../assets/js/engine/lv6-weights-8.js";
import { createGame, bestMove } from "../assets/js/engine/student-api.js";
import { mulberry32 } from "../assets/js/engine/prng.js";

const code = (SIZE === 6 ? SAMPLE_CODE : SAMPLE_CODE_8).AI6;
const W = SIZE === 6 ? W6 : W8;
const mins = LV6_CONFIG[SIZE].phases;
const evaluate = new Function("bestMove", '"use strict";' + code + "\n;return evaluate;")(bestMove);
const rng = mulberry32(1234);
let maxDiff = 0;
let checked = 0;
const phasesSeen = new Set();
for (let g = 0; g < 400; g++) {
  const b = E.initialBoard();
  let turn = 1;
  const plies = 1 + Math.floor(rng() * (SIZE * SIZE - 6));
  for (let i = 0; i < plies; i++) {
    const m = E.legalMoves(b, turn);
    if (m.length === 0) break;
    E.applyMove(b, m[Math.floor(rng() * m.length)], turn);
    const nt = E.nextTurn(b, turn);
    if (nt.over) break;
    turn = nt.turn;
  }
  const empties = E.count(b)[2];
  const phase = mins.findIndex((m) => empties >= m) < 0 ? mins.length - 1 : mins.findIndex((m) => empties >= m);
  phasesSeen.add(phase);
  const mine = Int8Array.from(b, (v) => v * turn);
  const v = vector(mine);
  const p = W.phases[phase];
  const q = NUM_CLASSES;
  let expected = p.bias;
  for (let i = 0; i < q; i++) expected += p.cells[i] * v[i];
  expected += p.mobility * v[q] + p.frontier * v[q + 1] + p.xsquare * v[q + 2] + p.csquare * v[q + 3] + p.edge * v[q + 4];
  const got = evaluate(createGame(b, turn));
  maxDiff = Math.max(maxDiff, Math.abs(got - expected));
  checked++;
}
console.log(JSON.stringify({ size: SIZE, checked, maxDiff, phases: [...phasesSeen].sort(), nPhases: mins.length, weightPhases: W.phases.length }));
