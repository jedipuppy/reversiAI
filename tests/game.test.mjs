import test from "node:test";
import assert from "node:assert/strict";
import { engine, startPosition, play, parseRecord, recordString, result } from "../assets/js/game.js";
import { mulberry32 } from "../assets/js/engine/prng.js";

test("play：打つと次の局面になり、元の局面は変わらない。置けない手は null", () => {
  const p0 = startPosition();
  const before = Array.from(p0.board);
  assert.equal(play(p0, 0), null); // 角には打てない
  const idx = engine.legalMoves(p0.board, 1)[0];
  const p1 = play(p0, idx);
  assert.ok(p1);
  assert.deepEqual(Array.from(p0.board), before);
  assert.equal(p1.turn, -1);
  assert.equal(p1.mover, 1);
  assert.equal(p1.move, idx);
  assert.equal(p1.passed, 0);
  assert.equal(p1.over, false);
});

test("パスと終局：ランダムな対局を最後まで進めて、パスと終局が現れる", () => {
  const rng = mulberry32(61);
  let sawPass = 0;
  let sawOver = 0;
  for (let g = 0; g < 400; g++) {
    let pos = startPosition();
    for (let i = 0; i < 80 && !pos.over; i++) {
      const moves = engine.legalMoves(pos.board, pos.turn);
      assert.ok(moves.length > 0, "turn の側は必ず打てる（打てないならパスで相手の番になっている）");
      const next = play(pos, moves[Math.floor(rng() * moves.length)]);
      if (next.passed) {
        sawPass++;
        assert.equal(next.turn, pos.turn, "パスのとき、次も同じ側");
        assert.equal(next.mover, pos.turn);
        assert.equal(next.passed, -pos.turn);
      }
      pos = next;
    }
    if (pos.over) {
      sawOver++;
      assert.ok(!engine.hasMove(pos.board, 1) && !engine.hasMove(pos.board, -1));
      assert.equal(play(pos, 0), null);
      const [b, w] = engine.count(pos.board);
      assert.equal(result(pos), b - w);
    }
  }
  assert.ok(sawPass > 0 && sawOver > 100, `pass=${sawPass} over=${sawOver}`);
});

test("棋譜：文字列にして読み込むと、同じ局面になる（パスをまたぐ対局も）", () => {
  const rng = mulberry32(62);
  for (let g = 0; g < 100; g++) {
    const positions = [startPosition()];
    while (!positions[positions.length - 1].over) {
      const pos = positions[positions.length - 1];
      const moves = engine.legalMoves(pos.board, pos.turn);
      positions.push(play(pos, moves[Math.floor(rng() * moves.length)]));
    }
    const text = recordString(positions);
    const parsed = parseRecord(text);
    assert.equal(parsed.error, null);
    let pos = startPosition();
    for (const idx of parsed.moves) pos = play(pos, idx);
    assert.deepEqual(Array.from(pos.board), Array.from(positions[positions.length - 1].board));
    assert.equal(pos.over, true);
  }
});

test("棋譜の読み取り：空白・改行・小文字を受け付け、読めない所は位置を返す", () => {
  assert.deepEqual(parseRecord("c4 D3\n e2").moves, [3 * 6 + 2, 2 * 6 + 3, 1 * 6 + 4]);
  assert.equal(parseRecord("").moves.length, 0);
  const bad = parseRecord("C4Z9D3");
  assert.deepEqual(bad.moves, [3 * 6 + 2]);
  assert.deepEqual(bad.error, { index: 1, text: "Z9" });
  assert.equal(parseRecord("C4D").error.text, "D");
});
