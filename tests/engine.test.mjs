import test from "node:test";
import assert from "node:assert/strict";
import { E, randomPosition, nested, solveReference } from "./helpers.mjs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { createEngine } from "../assets/js/engine/engine.js";

// エンジンとは別に書いた、いちばん素朴なルール（ここと比べる）。盤は board[x][y]。
function naiveFlip(b, x, y, color) {
  if (b[x][y] !== 0) return { flips: 0, board: b };
  const out = b.map((r) => r.slice());
  let flips = 0;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (dx === 0 && dy === 0) continue;
      const line = [];
      let i = x + dx;
      let j = y + dy;
      while (i >= 0 && i < 6 && j >= 0 && j < 6 && b[i][j] === -color) {
        line.push([i, j]);
        i += dx;
        j += dy;
      }
      if (line.length > 0 && i >= 0 && i < 6 && j >= 0 && j < 6 && b[i][j] === color) {
        for (const [a, c] of line) out[a][c] = color;
        flips += line.length;
      }
    }
  }
  if (flips > 0) out[x][y] = color;
  return { flips, board: out };
}

test("初期局面", () => {
  const b = nested(E.initialBoard());
  assert.equal(b[2][3], 1);
  assert.equal(b[3][2], 1);
  assert.equal(b[2][2], -1);
  assert.equal(b[3][3], -1);
  assert.deepEqual(E.count(E.initialBoard()), [2, 2, 32]);
  assert.equal(E.legalMoves(E.initialBoard(), 1).length, 4);
  assert.equal(E.legalMoves(E.initialBoard(), -1).length, 4);
});

test("返す石と置いたあとの盤が、素朴な実装と一致する（ランダムな局面・全マス・両色）", () => {
  const rng = mulberry32(1);
  let checked = 0;
  for (let k = 0; k < 400; k++) {
    const p = randomPosition(rng, Math.floor(rng() * 33));
    const b2 = nested(p.board);
    for (const color of [1, -1]) {
      for (let x = 0; x < 6; x++) {
        for (let y = 0; y < 6; y++) {
          const naive = naiveFlip(b2, x, y, color);
          assert.equal(E.flipsAt(p.board, x * 6 + y, color), naive.flips);
          const copy = p.board.slice();
          const flips = E.applyMove(copy, x * 6 + y, color);
          assert.equal(flips, naive.flips);
          assert.deepEqual(nested(copy), naive.board);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 10000);
});

test("打てる手のリストは、番号の小さい順で、返す石が1つ以上のマスだけ", () => {
  const rng = mulberry32(2);
  for (let k = 0; k < 200; k++) {
    const p = randomPosition(rng, Math.floor(rng() * 30));
    for (const color of [1, -1]) {
      const moves = E.legalMoves(p.board, color);
      assert.deepEqual(moves, [...moves].sort((a, b) => a - b));
      for (const idx of moves) assert.ok(E.flipsAt(p.board, idx, color) > 0);
      assert.equal(E.hasMove(p.board, color), moves.length > 0);
      assert.deepEqual(E.moveList(p.board, color).map((m) => m[0]), moves);
    }
  }
});

test("開放度：返した石それぞれの周囲の空きマス（着手前の盤）の合計", () => {
  const rng = mulberry32(3);
  for (let k = 0; k < 300; k++) {
    const p = randomPosition(rng, Math.floor(rng() * 30));
    const b2 = nested(p.board);
    for (const color of [1, -1]) {
      for (const [idx, flips, open] of E.moveList(p.board, color)) {
        const x = Math.floor(idx / 6);
        const y = idx % 6;
        const { flips: nf, board: after } = naiveFlip(b2, x, y, color);
        assert.equal(flips, nf);
        // 変わったマス（置いたマスは除く）が返した石
        let expected = 0;
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 6; j++) {
            if ((i !== x || j !== y) && b2[i][j] !== after[i][j]) {
              for (let di = -1; di <= 1; di++) {
                for (let dj = -1; dj <= 1; dj++) {
                  const a = i + di;
                  const c = j + dj;
                  if ((di || dj) && a >= 0 && a < 6 && c >= 0 && c < 6 && b2[a][c] === 0) expected++;
                }
              }
            }
          }
        }
        assert.equal(open, expected);
      }
    }
  }
});

test("石の数は、1手ごとに（返した数 + 1）だけ変わり、全体の数は1つ増える", () => {
  const rng = mulberry32(4);
  for (let k = 0; k < 200; k++) {
    const p = randomPosition(rng, Math.floor(rng() * 30));
    const moves = E.legalMoves(p.board, p.turn);
    if (!moves.length) continue;
    const [b0, w0] = E.count(p.board);
    const copy = p.board.slice();
    const flips = E.applyMove(copy, moves[0], p.turn);
    const [b1, w1] = E.count(copy);
    if (p.turn === 1) assert.deepEqual([b1 - b0, w0 - w1], [flips + 1, flips]);
    else assert.deepEqual([w1 - w0, b0 - b1], [flips + 1, flips]);
  }
});

test("置けない場所に打っても盤は変わらない", () => {
  const b = E.initialBoard();
  const before = Array.from(b);
  assert.equal(E.applyMove(b, 0, 1), 0); // 角（何も挟めない）
  assert.equal(E.applyMove(b, 2 * 6 + 3, 1), 0); // すでに石がある
  assert.deepEqual(Array.from(b), before);
});

test("次の手番：普通の交代、パス、終局が現れる", () => {
  const rng = mulberry32(5);
  const seen = { normal: 0, pass: 0, over: 0 };
  for (let k = 0; k < 3000 && (!seen.pass || !seen.over); k++) {
    const board = E.initialBoard();
    let turn = 1;
    for (let ply = 0; ply < 40; ply++) {
      const moves = E.legalMoves(board, turn);
      assert.ok(moves.length > 0);
      E.applyMove(board, moves[Math.floor(rng() * moves.length)], turn);
      const nt = E.nextTurn(board, turn);
      if (nt.over) {
        seen.over++;
        assert.ok(!E.hasMove(board, 1) && !E.hasMove(board, -1));
        break;
      }
      if (nt.passed) {
        seen.pass++;
        assert.equal(nt.turn, turn);
        assert.equal(nt.passed, -turn);
        assert.ok(!E.hasMove(board, -turn) && E.hasMove(board, turn));
      } else {
        seen.normal++;
        assert.equal(nt.turn, -turn);
        assert.ok(E.hasMove(board, -turn));
      }
      turn = nt.turn;
    }
  }
  assert.ok(seen.normal > 0 && seen.pass > 0 && seen.over > 0, JSON.stringify(seen));
});

test("棋譜の表記（A1 形式）", () => {
  for (let idx = 0; idx < 36; idx++) assert.equal(E.parseMove(E.moveToString(idx)), idx);
  assert.equal(E.moveToString(0), "A1");
  assert.equal(E.moveToString(1), "B1"); // 列が英字
  assert.equal(E.moveToString(6), "A2"); // 行が数字
  assert.equal(E.parseMove("c4"), 3 * 6 + 2);
  assert.equal(E.parseMove("G1"), -1);
  assert.equal(E.parseMove("A7"), -1);
  assert.equal(E.parseMove("zz"), -1);
});

test("完全読み：窓の外では上限・下限、窓の中では正確な値（フェイルソフト）", () => {
  const rng = mulberry32(6);
  let n = 0;
  for (let k = 0; k < 60; k++) {
    const emp = 4 + Math.floor(rng() * 5);
    const p = randomPosition(rng, 36 - emp);
    if (p.over) continue;
    const exact = E.solve(p.board.slice(), p.turn);
    for (let t = 0; t < 8; t++) {
      const a = Math.floor(rng() * 20) - 10;
      const b = a + 1 + Math.floor(rng() * 12);
      const v = E.solve(p.board.slice(), p.turn, a, b);
      if (v <= a) assert.ok(exact <= v, `fail-low: exact ${exact} v ${v} a ${a}`);
      else if (v >= b) assert.ok(exact >= v, `fail-high: exact ${exact} v ${v} b ${b}`);
      else assert.equal(v, exact);
      n++;
    }
  }
  assert.ok(n > 100);
});

test("完全読み：素朴な全探索と同じ値（空き1〜11、パスを含む局面も）。盤を書き換えない", () => {
  const rng = mulberry32(21);
  let withPass = 0;
  for (let k = 0; k < 120; k++) {
    const emp = 1 + Math.floor(rng() * 11);
    const p = randomPosition(rng, 36 - emp);
    const before = p.board.slice();
    const a = E.solve(p.board, p.turn);
    assert.deepEqual(p.board, before, "solve が盤を書き換えた");
    assert.equal(a, solveReference(p.board.slice(), p.turn), `空き ${E.count(p.board)[2]}`);
    // どちらの色の番でも（打てなければパスになる）
    assert.equal(E.solve(p.board, -p.turn), solveReference(p.board.slice(), -p.turn));
    if (!E.hasMove(p.board, p.turn) || !E.hasMove(p.board, -p.turn)) withPass++;
  }
  assert.ok(withPass >= 1, "パスのある局面が、試せていない");
});

test("完全読み：終局の局面は石数差そのもの、パスをまたぐ読みもできる", () => {
  const rng = mulberry32(7);
  let over = 0;
  for (let k = 0; k < 40; k++) {
    const p = randomPosition(rng, 60);
    if (!p.over) continue;
    over++;
    const [b, w] = E.count(p.board);
    assert.equal(E.solve(p.board.slice(), p.turn), b - w);
  }
  assert.ok(over > 10, "終局の局面が作れていない");
});

test("盤の大きさを変えたエンジン（4×4、8×8）でも、初期局面と手の数が正しい", () => {
  for (const size of [4, 8]) {
    const e = createEngine(size);
    const b = e.initialBoard();
    assert.deepEqual(e.count(b), [2, 2, size * size - 4]);
    assert.equal(e.legalMoves(b, 1).length, 4);
  }
});
