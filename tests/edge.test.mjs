// 辺のパターンの学習：特徴の対称性、学習で損失が下がること、保存・読み込み、同梱モデル、「辺を覚えた効果」。
import test from "node:test";
import assert from "node:assert/strict";
import { E, randomPosition } from "./helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import {
  N_PATTERNS, N_FEATURES, MAX_ACTIVE, edgeIndex, patternCells, features, createEdgeModel, createAdam, trainBatch, valueOf, modelToJSON, modelFromJSON, rankedPatterns,
} from "../assets/js/ml/edge-model.js";
import { trainSelfPlay, edgeLearner } from "../assets/js/ml/td-train.js";
import { edgePlayer, samplePlayer, randomPlayer, mlChoose } from "../assets/js/ml/ml-players.js";
import { playGame } from "../assets/js/tournament/referee.js";
import { hash32, makeOpening } from "../assets/js/tournament/schedule.js";
import edgeData from "../assets/models/edge-v1.js";

async function rate(a, b, games, seed = 5) {
  let pts = 0;
  for (let g = 0; g < games; g++) {
    const meBlack = g % 2 === 0;
    const op = makeOpening(hash32(seed, g >> 1), 4);
    const r = await playGame({ black: meBlack ? a : b, white: meBlack ? b : a, opening: op, gameSeed: hash32(seed, g) });
    const d = meBlack ? r.diff : -r.diff;
    pts += d > 0 ? 1 : d === 0 ? 0.5 : 0;
  }
  return pts / games;
}

const sortedFeatures = (board, turn, withEdges = true) => {
  const out = new Int32Array(MAX_ACTIVE);
  const n = features(board, turn, out, withEdges);
  return Array.from(out.slice(0, n)).sort((a, b) => a - b);
};

test("辺のパターン：逆から読んでも同じ番号。全部で、729通り → 378通り", () => {
  const seen = new Set();
  for (let i = 0; i < N_PATTERNS; i++) {
    // 番号 i の並びを、盤の上辺に置いて、番号を求める（逆向きに置いても、同じ番号）
    const cells = patternCells(i);
    const b = new Int8Array(36);
    const rb = new Int8Array(36);
    cells.forEach((d, k) => {
      b[k] = d === 0 ? 0 : d === 1 ? 1 : -1;
      rb[5 - k] = b[k];
    });
    const top = [0, 1, 2, 3, 4, 5];
    const a = edgeIndex(top, b, 1);
    assert.equal(a, edgeIndex(top, rb, 1));
    seen.add(a);
  }
  assert.equal(seen.size, 378);
});

test("特徴：盤を回転・反転しても、同じ特徴の並び（辺4つが、同じ表を使うため）。黒白を入れ替えて手番も替えても、同じ", () => {
  const rng = mulberry32(3);
  for (let k = 0; k < 25; k++) {
    const p = randomPosition(rng, 6 + Math.floor(rng() * 24));
    const rot = new Int8Array(36);
    const flip = new Int8Array(36);
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 6; c++) {
        rot[c * 6 + (5 - r)] = p.board[r * 6 + c]; // 90度回転
        flip[r * 6 + (5 - c)] = p.board[r * 6 + c]; // 左右反転
      }
    const base = sortedFeatures(p.board, p.turn);
    assert.deepEqual(sortedFeatures(rot, p.turn), base);
    assert.deepEqual(sortedFeatures(flip, p.turn), base);
    assert.deepEqual(sortedFeatures(Int8Array.from(p.board, (v) => -v), -p.turn), base);
  }
  // 辺のモデルは、辺のマスを、辺のパターンだけで評価する（辺のマスの種類の特徴は、出さない：二重に数えない）
  const fe = sortedFeatures(E.initialBoard(), 1, true).filter((i) => i >= N_PATTERNS);
  assert.ok(fe.every((i) => i >= N_PATTERNS + 3 * 2), "辺のモデルが、辺のマスの種類の特徴を出している");
  // 辺なしのモデルは、辺のパターンの特徴を出さない
  const f = sortedFeatures(E.initialBoard(), 1, false);
  assert.ok(f.every((i) => i >= N_PATTERNS));
});

test("学習：辺のパターンで表せる正解に、損失が下がる", () => {
  const rng = mulberry32(4);
  // 正解：自分の角を持つ辺の数 × 0.2（辺のパターンがないと、表せない種類の差）
  const samples = (kind) => {
    const out = [];
    for (let k = 0; k < 400; k++) {
      const p = randomPosition(rng, 8 + Math.floor(rng() * 22));
      const edges = [[0, 1, 2, 3, 4, 5], [30, 31, 32, 33, 34, 35], [0, 6, 12, 18, 24, 30], [5, 11, 17, 23, 29, 35]];
      const y = edges.filter((c) => p.board[c[0]] === p.turn && p.board[c[5]] === p.turn).length * 0.2 - 0.1;
      const active = new Int32Array(MAX_ACTIVE);
      out.push({ active, n: features(p.board, p.turn, active, kind === "edge"), y });
    }
    return out;
  };
  const fit = (kind) => {
    const model = createEdgeModel(kind);
    const adam = createAdam(model);
    const data = samples(kind);
    const first = trainBatch(model, adam, data, 0.05);
    let last = first;
    for (let i = 0; i < 300; i++) last = trainBatch(model, adam, data, 0.05);
    return { first, last };
  };
  const e = fit("edge");
  assert.ok(e.last < e.first * 0.3, `edge: ${e.first} -> ${e.last}`);
});

test("保存して読み込んでも、ほぼ同じ価値（小数3桁）。出てきた回数も、残る", () => {
  const model = createEdgeModel("edge");
  const rng = mulberry32(5);
  for (let i = 0; i < N_FEATURES; i++) model.w[i] = (rng() - 0.5) * 2;
  model.counts[10] = 77;
  const back = modelFromJSON(JSON.parse(JSON.stringify(modelToJSON(model))));
  const p = randomPosition(mulberry32(6), 14);
  assert.ok(Math.abs(valueOf(model, p.board, p.turn) - valueOf(back, p.board, p.turn)) < 0.05);
  assert.equal(back.counts[10], 77);
  assert.equal(back.kind, "edge");
});

test("rankedPatterns：出てきた回数が少ないものは、入れない。点数の高い順", () => {
  const model = createEdgeModel("edge");
  model.w[1] = 0.5; model.counts[1] = 500;
  model.w[2] = 0.9; model.counts[2] = 10;
  model.w[3] = -0.4; model.counts[3] = 300;
  const r = rankedPatterns(model, { min: 200 });
  assert.deepEqual(r.map((x) => x.idx), [1, 3]);
  assert.equal(r[0].cells.length, 6);
});

test("自己対戦の学習（辺のモデル）：同じ種なら同じ結果。チェックポイントが出る。出てきた回数がたまる", async () => {
  const run = async (kind) => {
    const cps = [];
    const r = await trainSelfPlay({ seed: 3, iterations: 3, gamesPerIter: 6, stepsPerIter: 5, batch: 32, checkpoints: [0, 2], learner: edgeLearner(kind), onCheckpoint: (iter, model) => cps.push({ iter, model }) });
    return { r, cps };
  };
  const a = await run("edge");
  const b = await run("edge");
  assert.deepEqual(a.cps, b.cps);
  assert.deepEqual(a.cps.map((c) => c.iter), [0, 2, 3]);
  assert.ok(a.cps[2].model.counts.reduce((x, y) => x + y, 0) > 0);
  assert.equal(a.cps[2].model.kind, "edge");
  const p = await run("pos");
  assert.equal(p.cps[2].model.kind, "pos");
  assert.ok(p.cps[2].model.counts.slice(0, N_PATTERNS).every((c) => c === 0), "辺なしのモデルは、辺のパターンを使わない");
});

test("mlChoose：EG・PS の名前で、辺のモデルの手を選ぶ。知らない回数・データなしは -1", () => {
  const p = randomPosition(mulberry32(8), 12);
  const models = { edge: { edge: { checkpoints: [edgeData.models.edge.checkpoints[2]] }, pos: { checkpoints: [edgeData.models.pos.checkpoints[2]] } } };
  const it = edgeData.models.edge.checkpoints[2].iter;
  for (const name of [`EG${it}d1`, `EG${it}d2`, `PS${it}d2`]) assert.ok(E.legalMoves(p.board, p.turn).includes(mlChoose(name, p.board, p.turn, 1, models)), name);
  assert.equal(mlChoose("EG9999d1", p.board, p.turn, 1, models), -1);
  assert.equal(mlChoose(`EG${it}d1`, p.board, p.turn, 1, null), -1);
});

test("同梱した辺のモデル：形が正しい。辺を覚えたモデルは、辺なしのモデルより、サンプルAIによく勝つ", async () => {
  for (const kind of ["pos", "edge"]) {
    const cps = edgeData.models[kind].checkpoints;
    assert.deepEqual(cps.map((c) => c.iter), [0, 10, 30, 100, 300]);
    for (const c of cps) {
      assert.equal(c.model.kind, kind);
      assert.equal(c.model.w.length, N_FEATURES);
      assert.equal(c.model.counts.length, N_FEATURES);
      assert.ok(c.model.w.every(Number.isFinite));
    }
  }
  assert.ok(edgeData.meta.seed !== undefined && edgeData.meta.games > 0 && edgeData.meta.commit);
  const eg = edgePlayer(edgeData.models.edge.checkpoints[4].model, 2, "EG");
  const ps = edgePlayer(edgeData.models.pos.checkpoints[4].model, 2, "PS");
  assert.ok((await rate(eg, randomPlayer, 20)) >= 0.9, "辺のモデルが、ランダムに勝てない");
  const lv3 = samplePlayer("AI3");
  const withEdge = await rate(eg, lv3, 30);
  const without = await rate(ps, lv3, 30);
  assert.ok(withEdge >= without + 0.15, `辺を覚えた効果が見えない：辺あり ${withEdge.toFixed(2)}、辺なし ${without.toFixed(2)}`);
});
