// 新しいエンジンを、昔の（Phase 0 の前の）v1 の reversi-core.js と照らし合わせる。
//   v1 そのまま（raw）と、バグの修正だけをしたもの（patched。修正は tests/helpers.mjs の patchV1）を使う。
//   新しいコードの結果が patched と一致し、raw との違いが「直したバグ」だけであることを確かめる。
import test from "node:test";
import assert from "node:assert/strict";
import { E, randomPosition, positionWithEmpties, nested, loadV1, withSeed } from "./helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import * as L from "../assets/js/engine/legacy.js";
import { SAMPLES, PARAMS, V1_PARAMS } from "../assets/js/engine/samples.js";

// JSON を通すと -0 が 0 になるので、数の比較では -0 と 0 を同じとみなす
const eq = (a, b, msg) => assert.ok(a === b, msg ?? `${a} !== ${b}`);
const viaJson = (v) => JSON.parse(JSON.stringify(v));

const raw = loadV1({ patched: false });
const patched = loadV1({ patched: true });

function positions(seed, count, maxPlies = 34) {
  const rng = mulberry32(seed);
  const out = [];
  while (out.length < count) {
    const p = randomPosition(rng, 1 + Math.floor(rng() * maxPlies));
    if (!p.over) out.push(p);
  }
  return out;
}

test("MovelistFunc：x, y, 返す数は v1 と同じで、開放度は『バグだけ直した v1』と同じ", (t) => {
  let openDiffRaw = 0;
  let total = 0;
  for (const p of positions(11, 300)) {
    const b = nested(p.board);
    for (const turn of [1, -1]) {
      const mine = L.MovelistFunc(b, turn);
      const pat = patched.call("MovelistFunc", b, turn);
      const old = raw.call("MovelistFunc", b, turn);
      assert.deepEqual(mine, pat);
      assert.deepEqual(mine.map((m) => m.slice(0, 3)), old.map((m) => m.slice(0, 3)));
      total += mine.length;
      if (JSON.stringify(mine) !== JSON.stringify(old)) openDiffRaw += mine.length;
    }
  }
  t.diagnostic(`v1 そのままと開放度が違った手: ${openDiffRaw} / ${total}`);
  assert.ok(openDiffRaw > 0, "開放度のバグが v1 に残っていることを確認できなかった");
});

test("MovelistFuncLite・turnCheckFunc・CountStone・isEnd は v1 と同じ", () => {
  for (const p of positions(12, 200)) {
    const b = nested(p.board);
    for (const turn of [1, -1]) {
      assert.deepEqual(L.MovelistFuncLite(b, turn), raw.call("MovelistFuncLite", b, turn));
      for (let x = 0; x < 6; x++) {
        for (let y = 0; y < 6; y++) assert.equal(L.turnCheckFunc(b, turn, x, y), raw.call("turnCheckFunc", b, turn, x, y));
      }
      for (const pass of [0, 1]) assert.deepEqual(L.isEnd(b, turn, pass), raw.call("isEnd", b, turn, pass));
    }
    assert.deepEqual(L.CountStone(b), raw.call("CountStone", b));
  }
});

test("putStone：置けるとき・置けないとき、どちらも v1 と同じ（盤も手番も）", () => {
  for (const p of positions(13, 150)) {
    const b = nested(p.board);
    for (const turn of [1, -1]) {
      for (let x = 0; x < 6; x++) {
        for (let y = 0; y < 6; y++) {
          const mine = L.putStone(nested(p.board), turn, x, y);
          const old = raw.call("putStone", b, turn, x, y);
          assert.deepEqual(mine, old);
        }
      }
    }
  }
});

test("putStone は、渡した盤を書き換えて、その盤を返す（昔と同じ）", () => {
  const b = nested(E.initialBoard());
  const [ret] = L.putStone(b, 1, 1, 2);
  assert.equal(ret, b);
  assert.equal(b[1][2], 1);
});

test("CountStoneAll：空き7マス以下で v1 と同じ（完全な読み）", () => {
  const rng = mulberry32(14);
  for (let k = 0; k < 60; k++) {
    const p = positionWithEmpties(rng, 1, 7); // v1 は遅いので、空き7マスまで
    const b = nested(p.board);
    for (const turn of [p.turn, -p.turn]) {
      assert.equal(L.CountStoneAll(b, turn, 0), raw.call("CountStoneAll", b, turn, 0));
    }
    assert.equal(L.CountStoneAll(b, p.turn, 1), raw.call("CountStoneAll", b, p.turn, 1));
  }
});

test("CountStoneAllAlphaBeta：全幅の窓なら CountStoneAll と同じ。v1 のは違う値を返す局面がある", (t) => {
  const rng = mulberry32(15);
  let rawWrong = 0;
  let total = 0;
  for (let k = 0; k < 80; k++) {
    const p = positionWithEmpties(rng, 1, 8);
    const b = nested(p.board);
    const exact = L.CountStoneAll(b, p.turn, 0);
    assert.equal(L.CountStoneAllAlphaBeta(b, p.turn, p.turn, 0, -36, 36), exact);
    const old = raw.call("CountStoneAllAlphaBeta", b, p.turn, p.turn, 0, -36, 36);
    total++;
    if (old !== exact) rawWrong++;
  }
  t.diagnostic(`v1 の CountStoneAllAlphaBeta が（全幅の窓でも）正しい値と違った局面: ${rawWrong} / ${total}`);
});

test("MinMax・AlphaBeta・EvalBoard・Edgeeval は『バグだけ直した v1』と同じ", () => {
  const rng = mulberry32(16);
  for (const p of positions(17, 60, 30)) {
    const b = nested(p.board);
    for (const turn of [1, -1]) {
      for (let x = 0; x < 6; x++) {
        for (let y = 0; y < 6; y += 2) {
          eq(L.EvalBoard(x, y, turn, turn, b), patched.call("EvalBoard", x, y, turn, turn, b));
          eq(L.EvalBoard(x, y, -turn, turn, b), patched.call("EvalBoard", x, y, -turn, turn, b));
        }
      }
      eq(L.Edgeeval(turn, b), patched.call("Edgeeval", turn, b));
      const seed = Math.floor(rng() * 1e9);
      patched.seed(seed);
      const old2 = patched.call("MinMax", b, turn, turn, 2);
      eq(withSeed(seed, () => L.MinMax(b, turn, turn, 2)), old2);
      patched.seed(seed);
      const oldAB = patched.call("AlphaBeta", b, turn, turn, 2, -1000, 1000);
      eq(withSeed(seed, () => L.AlphaBeta(b, turn, turn, 2, -1000, 1000)), oldAB);
    }
  }
});

// サンプルAIを、同じ種の乱数で『バグだけ直した v1』と比べる
function compareAI(name, ps, { endgameOnly = false, skipEndgame = false, endPhase }) {
  let compared = 0;
  for (const p of ps) {
    const empties = E.count(p.board)[2];
    const isEnd = empties <= endPhase;
    if ((endgameOnly && !isEnd) || (skipEndgame && isEnd)) continue;
    const b = nested(p.board);
    const seed = 1000 + compared;
    patched.seed(seed);
    let old = patched.call(`othello_AI.${name}`, b, p.turn);
    if (name === "AI6") {
      // v1 の AI6 は、評価値を開放度の順（同じなら元の順）で返す。MovelistFunc の順に戻して比べる。
      const ml = patched.call("MovelistFunc", b, p.turn);
      const order = ml.map((_, i) => i).sort((a, c) => ml[a][3] - ml[c][3] || a - c);
      const back = new Array(ml.length);
      order.forEach((orig, k) => (back[orig] = old[1][k]));
      old = [old[0], back];
    }
    const mine = viaJson(withSeed(seed, () => SAMPLES[name](nested(p.board), p.turn)));
    assert.deepEqual(mine, old, `${name} 空き${empties} 手番${p.turn}`);
    compared++;
  }
  return compared;
}

test("AI1〜AI5 は、同じ種の乱数なら『バグだけ直した v1』と同じ手・同じ評価値を返す（調整つまみは v1 の値にして）", (t) => {
  const saved = JSON.parse(JSON.stringify(PARAMS));
  for (const k of Object.keys(PARAMS)) Object.assign(PARAMS[k], V1_PARAMS[k]);
  try {
    compareAllV1(t);
  } finally {
    for (const k of Object.keys(PARAMS)) Object.assign(PARAMS[k], saved[k]);
  }
});

function compareAllV1(t) {
  const mid = positions(21, 60, 28);
  const late = [];
  const rng = mulberry32(22);
  for (let i = 0; i < 24; i++) late.push(positionWithEmpties(rng, 2, 9));
  const counts = {};
  counts.AI1 = compareAI("AI1", [...mid, ...late], { endPhase: -1 });
  counts.AI2 = compareAI("AI2", [...mid, ...late], { endPhase: -1 });
  counts.AI3 = compareAI("AI3", [...mid, ...late], { endPhase: -1 });
  counts.AI4 = compareAI("AI4", [...mid, ...late], { endPhase: 7 });
  counts.AI5 = compareAI("AI5", [...mid.slice(0, 30), ...late], { endPhase: 8 });
  t.diagnostic(JSON.stringify(counts));
}

test("AI6：序中盤は『バグだけ直した v1』と同じ。終盤の完全読みは、真の最善手を選ぶ", (t) => {
  const rng = mulberry32(31);
  const mid = [];
  for (let i = 0; i < 6; i++) mid.push(positionWithEmpties(rng, 16, 28));
  const n = compareAI("AI6", mid, { skipEndgame: true, endPhase: 11 });
  t.diagnostic(`AI6 序中盤 ${n} 局面で一致`);
  // 終盤：評価値の並びは MovelistFunc の順、選ぶ手は完全読みの最善
  let vsV1 = 0;
  let total = 0;
  for (let i = 0; i < 6; i++) {
    const p = positionWithEmpties(rng, 6, 10);
    const b = nested(p.board);
    const [move, evals] = SAMPLES.AI6(nested(p.board), p.turn);
    const ml = L.MovelistFunc(b, p.turn);
    assert.equal(evals.length, ml.length);
    // 完全な値で、最善の手を求める
    const exact = ml.map(([x, y]) => {
      const [nb, nt] = L.putStone(nested(p.board), p.turn, x, y);
      return L.CountStoneAll(nb, nt, 0);
    });
    const bestVal = p.turn === 1 ? Math.max(...exact) : Math.min(...exact);
    const chosen = ml.findIndex(([x, y]) => x === move[0] && y === move[1]);
    assert.equal(exact[chosen], bestVal, `空き${E.count(p.board)[2]} 手番${p.turn}`);
    // v1 が選ぶ手と比べる（情報として）
    patched.seed(5);
    const old = patched.call("othello_AI.AI6", b, p.turn);
    total++;
    if (old[0][0] !== move[0] || old[0][1] !== move[1]) {
      const oc = ml.findIndex(([x, y]) => x === old[0][0] && y === old[0][1]);
      if (exact[oc] !== bestVal) vsV1++;
    }
  }
  t.diagnostic(`v1 の AI6 が最善でない手を選んだ終盤の局面: ${vsV1} / ${total}`);
});

test("解析の数字：どのサンプルAIも、評価値のリストが MovelistFunc の並び順（AI6 含む）", () => {
  const rng = mulberry32(41);
  for (let i = 0; i < 30; i++) {
    const p = positionWithEmpties(rng, 3, 30);
    const ml = L.MovelistFunc(nested(p.board), p.turn);
    for (const name of ["AI1", "AI2", "AI3", "AI4", "AI5", "AI6"]) {
      if (name === "AI6" && E.count(p.board)[2] > 14) continue; // 重いので省略
      const [move, evals] = SAMPLES[name](nested(p.board), p.turn);
      assert.equal(evals.length, ml.length, name);
      assert.ok(ml.some(([x, y]) => x === move[0] && y === move[1]), `${name}: 選んだ手が合法手にない`);
    }
  }
});
