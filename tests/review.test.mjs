// 振り返り：局面の値と、各手の損（最善手なら損0、どの手も損は0以上、値は子の最善値と一致）。
import test from "node:test";
import assert from "node:assert/strict";
import { engine, startPosition, play } from "../assets/js/game.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import {
  REVIEW_MAX_EMPTIES, reviewTargets, exactValue, computeLosses, biggestLosses,
} from "../assets/js/lesson/review.js";

// 終盤（空き maxEmpties 以下）だけ求めた値の並び
function valuesFor(positions) {
  const values = new Array(positions.length).fill(null);
  for (const i of reviewTargets(positions)) values[i] = exactValue(positions[i]);
  return values;
}

function randomGame(rng, chooser) {
  const ps = [startPosition()];
  while (!ps[ps.length - 1].over) {
    const p = ps[ps.length - 1];
    const moves = engine.legalMoves(p.board, p.turn);
    ps.push(play(p, chooser ? chooser(p, moves, rng) : moves[Math.floor(rng() * moves.length)]));
  }
  return ps;
}

test("対象の局面は、終局側の連続した部分で、空きマスが上限以下", () => {
  const ps = randomGame(mulberry32(91));
  const targets = reviewTargets(ps);
  assert.ok(targets.length >= REVIEW_MAX_EMPTIES, "終局までに、12個以上の局面がある");
  assert.equal(targets[0], ps.length - 1);
  targets.forEach((i, k) => {
    assert.ok(engine.count(ps[i].board)[2] <= REVIEW_MAX_EMPTIES);
    if (k > 0) assert.equal(i, targets[k - 1] - 1);
  });
  const first = targets[targets.length - 1];
  if (first > 0) assert.ok(engine.count(ps[first - 1].board)[2] > REVIEW_MAX_EMPTIES);
});

test("局面の値は、打てる手それぞれの次の局面の値のうち、打つ側にとって最善のものと等しい", () => {
  const rng = mulberry32(92);
  for (let g = 0; g < 8; g++) {
    const ps = randomGame(rng);
    for (const i of reviewTargets(ps)) {
      const pos = ps[i];
      if (pos.over) continue;
      const children = engine.legalMoves(pos.board, pos.turn).map((m) => exactValue(play(pos, m)));
      const best = pos.turn === 1 ? Math.max(...children) : Math.min(...children);
      assert.equal(exactValue(pos), best, `対局${g} 手${i}`);
    }
  }
});

test("各手の損は、どれも0以上（読み切れた範囲）。範囲の外は null", () => {
  const rng = mulberry32(93);
  for (let g = 0; g < 12; g++) {
    const ps = randomGame(rng);
    const values = valuesFor(ps);
    const losses = computeLosses(ps, values);
    const targets = reviewTargets(ps);
    const first = targets[targets.length - 1];
    losses.forEach((l, k) => {
      if (k > first) assert.ok(l !== null && l >= 0, `対局${g} ${k}手目の損 ${l}`);
      else assert.equal(l, null);
    });
  }
});

test("読み切りの最善手だけで打つと、損はすべて0。最善でない手を打つと、損が出る", () => {
  const rng = mulberry32(94);
  const best = (p, moves) => {
    const vals = moves.map((m) => exactValue(play(p, m)));
    const b = p.turn === 1 ? Math.max(...vals) : Math.min(...vals);
    return moves[vals.indexOf(b)];
  };
  // 終盤だけ最善手：序中盤はランダム
  const chooser = (p, moves, r) => (engine.count(p.board)[2] <= REVIEW_MAX_EMPTIES ? best(p, moves) : moves[Math.floor(r() * moves.length)]);
  const ps = randomGame(rng, chooser);
  const losses = computeLosses(ps, valuesFor(ps));
  assert.ok(losses.every((l) => l === null || l === 0), JSON.stringify(losses));
  // ランダムな終盤：損が出る対局がある
  let withLoss = 0;
  for (let g = 0; g < 10; g++) {
    const p2 = randomGame(rng);
    if (computeLosses(p2, valuesFor(p2)).some((l) => l > 0)) withLoss++;
  }
  assert.ok(withLoss > 3, "ランダムに打つ終盤では、損が出る: " + withLoss);
});

test("損の大きい順の一覧（0は含まない）。パスをまたぐ対局でも、打った側（mover）が正しい", () => {
  const rng = mulberry32(95);
  let sawPass = false;
  for (let g = 0; g < 30; g++) {
    const ps = randomGame(rng);
    if (ps.some((p) => p.passed)) sawPass = true;
    const losses = computeLosses(ps, valuesFor(ps));
    const rows = biggestLosses(ps, losses, 3);
    assert.ok(rows.length <= 3);
    rows.forEach((r, i) => {
      assert.ok(r.loss > 0);
      assert.equal(r.mover, ps[r.ply].mover);
      if (i > 0) assert.ok(rows[i - 1].loss >= r.loss);
    });
  }
  assert.ok(sawPass, "パスのある対局を含めた");
});
