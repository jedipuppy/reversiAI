// 8×8 の盤（試作）：エンジン・生徒向けAPI・サンプルAI・ひな形が、8×8 で正しく動くこと。
// あわせて、6×6 のサンプルAIのコードが、1文字も変わっていないことを確かめる（ミッション・強さの順番は、6×6 で調整してあるため）。
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { engineFor, sizeOfBoard } from "../assets/js/engine/engine.js";
import { createGame, StudentError, SOLVE_MAX_BY_SIZE } from "../assets/js/engine/student-api.js";
import { runAI, solvePosition, describeError } from "../assets/js/ai-core.js";
import { SAMPLE_CODE, SAMPLE_CODE_8, sampleCode, sampleNamesFor } from "../assets/js/engine/samples.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { findEvalBoard } from "../assets/js/lesson/code-parse.js";
import { symmetricIndices } from "../assets/js/lesson/heatmap.js";
import { STORAGE_KEY, storageKeyFor } from "../assets/js/lesson/share.js";
import { setBoardSize, SIZE, startPosition, play, parseRecord, engine as gameEngine } from "../assets/js/game.js";
import * as gameModule from "../assets/js/game.js";

const E8 = engineFor(8);
const E6 = engineFor(6);
const sha = (s) => createHash("sha256").update(s).digest("hex");

test("6×6 のサンプルAI（AI1〜AI6）のコードは、8×8 対応の前と、1文字も変わっていない", () => {
  const before = {
    AI1: "56ee678429b674df449ba607cadbd41ebebebc7e858349a556a8fcde92032eff",
    AI2: "5f4a2894d8a1f72e33fdcdf3524c14f05afd5f7591bbf373ae3d73c593f0657e",
    AI3: "eade50892e94d36f5835b6489499e0f869be6fc56eed96b0a2639583624702c6",
    AI4: "7d7d56981f79f70076c8b454ddbec59634a08cc5e4dc276d23859dc7aa7357b1",
    AI5: "7b3a786f5470a08afe29a910a9ce1607af79306bb00c7ec775d4042a6c017eb5",
    AI6: "9700ff8cb76477d527e2bae6b6ac16578898b4f3f6aada11991848af36798959",
  };
  for (const [k, h] of Object.entries(before)) assert.equal(sha(SAMPLE_CODE[k]), h, k);
  assert.deepEqual(Object.keys(SAMPLE_CODE), ["AI1", "AI2", "AI3", "AI4", "AI5", "AI6"]);
});

test("サンプルAIは、どちらの盤でも AI1〜AI6。盤の大きさごとに、コードが決まる（8×8 の AI6 は、6×6 とは別のコード）", () => {
  assert.deepEqual(sampleNamesFor(8), ["AI1", "AI2", "AI3", "AI4", "AI5", "AI6"]);
  assert.deepEqual(sampleNamesFor(6), ["AI1", "AI2", "AI3", "AI4", "AI5", "AI6"]);
  assert.equal(sampleCode("AI3", 6), SAMPLE_CODE.AI3);
  assert.equal(sampleCode("AI3", 8), SAMPLE_CODE_8.AI3);
  assert.equal(sampleCode("AI6", 8), SAMPLE_CODE_8.AI6);
  assert.notEqual(SAMPLE_CODE_8.AI6, SAMPLE_CODE.AI6);
  assert.match(SAMPLE_CODE_8.AI6, /const boardScore = \[\n    \[\n        \[ +-?[0-9.]+(, +-?[0-9.]+){7}\]/); // 8列の表
  for (const [k, code] of Object.entries(SAMPLE_CODE_8)) {
    if (k === "AI6") continue; // AI6 は、段階ごとの表が3つ（評価盤エディタの対象ではない）
    const t = findEvalBoard(code, 8);
    assert.ok(t.ok, `${k} の評価表が 8×8 として読めない`);
    assert.equal(t.cells.length, 64);
    // 8×8 の評価表は、上下左右・ななめに対称
    for (let i = 0; i < 64; i++) {
      for (const j of symmetricIndices(i, 8)) assert.equal(t.matrix[Math.floor(i / 8)][i % 8], t.matrix[Math.floor(j / 8)][j % 8], `${k} の ${i} と ${j}`);
    }
  }
});

test("盤の長さ → 大きさ（36 → 6、64 → 8）。ほかは、エラー", () => {
  assert.equal(sizeOfBoard(new Int8Array(36)), 6);
  assert.equal(sizeOfBoard(new Array(64).fill(0)), 8);
  assert.throws(() => sizeOfBoard(new Int8Array(49)));
  assert.throws(() => sizeOfBoard(new Int8Array(16)));
  assert.throws(() => engineFor(7));
  assert.equal(engineFor(8), E8); // 使い回す
});

test("8×8 の初期配置：D4・E5 が白、E4・D5 が黒（本物のオセロと同じ）。黒の最初の手は D3・C4・F5・E6", () => {
  const b = E8.initialBoard();
  assert.equal(E8.count(b).join(), "2,2,60");
  assert.equal(b[3 * 8 + 3], -1);
  assert.equal(b[4 * 8 + 4], -1);
  assert.equal(b[3 * 8 + 4], 1);
  assert.equal(b[4 * 8 + 3], 1);
  assert.deepEqual(E8.legalMoves(b, 1).map((i) => E8.moveToString(i)).sort(), ["C4", "D3", "E6", "F5"]);
  assert.equal(E8.parseMove("H8"), 63);
  assert.equal(E8.parseMove("I1"), -1);
  assert.equal(E8.parseMove("A9"), -1);
  assert.equal(E8.moveToString(63), "H8");
});

// 初期局面から depth 手進めた、すべての局面の数（本物のオセロの「perft」。公表されている値と一致する）。
// 8手目までは、パス・終局が起こらないので、パスの数え方に左右されない。
function perft(board, turn, depth) {
  if (depth === 0) return 1;
  const moves = E8.legalMoves(board, turn);
  let n = 0;
  for (const m of moves) {
    const b = board.slice();
    E8.applyMove(b, m, turn);
    n += perft(b, -turn, depth - 1);
  }
  return n;
}
test("8×8 のエンジン：perft（公表されている値 4, 12, 56, 244, 1396, 8200, 55092, 390216）と一致する", () => {
  const expected = [4, 12, 56, 244, 1396, 8200, 55092, 390216];
  expected.forEach((v, i) => assert.equal(perft(E8.initialBoard(), 1, i + 1), v, `深さ ${i + 1}`));
});

// 盤を1枚ずつ見る、素朴な実装（エンジンとは別に書いた）。挟んで返る石の番号の一覧。
function naiveFlips(board, idx, color, size) {
  if (board[idx] !== 0) return [];
  const r0 = Math.floor(idx / size);
  const c0 = idx % size;
  const out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const line = [];
      let r = r0 + dr;
      let c = c0 + dc;
      while (r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === -color) {
        line.push(r * size + c);
        r += dr;
        c += dc;
      }
      if (line.length && r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === color) out.push(...line);
    }
  }
  return out;
}

// ランダムに打ち進めた対局。各局面（打つ前）と、最後の局面（move = -1）の並び
function randomGame(E, rng, plies) {
  const board = E.initialBoard();
  let turn = 1;
  const trail = [];
  for (let i = 0; i < plies; i++) {
    const moves = E.legalMoves(board, turn);
    if (moves.length === 0) break;
    const m = moves[Math.floor(rng() * moves.length)];
    trail.push({ board: board.slice(), turn, move: m });
    E.applyMove(board, m, turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) break;
    turn = nt.turn;
  }
  trail.push({ board: board.slice(), turn, move: -1 });
  return trail;
}

test("8×8 のエンジン：打てる手・返す石が、素朴な実装と一致する（ランダムな対局 40 局）", () => {
  const rng = mulberry32(88);
  const stones = (x) => x.reduce((a, v) => a + (v !== 0 ? 1 : 0), 0);
  for (let g = 0; g < 40; g++) {
    for (const st of randomGame(E8, rng, 70)) {
      for (const color of [1, -1]) {
        for (let idx = 0; idx < 64; idx++) {
          const nf = naiveFlips(st.board, idx, color, 8);
          assert.equal(E8.flipsAt(st.board, idx, color), nf.length);
          assert.equal(E8.canMove(st.board, idx, color), nf.length > 0);
          if (nf.length > 0) {
            const b = st.board.slice();
            assert.equal(E8.applyMove(b, idx, color), nf.length);
            for (const f of nf) assert.equal(b[f], color);
            assert.equal(b[idx], color);
            assert.equal(stones(b), stones(st.board) + 1);
          }
        }
      }
    }
  }
});

// 素朴な完全読み（盤をコピーして、すべての手を調べる）
function solveRef(board, color, passed = false) {
  const moves = E8.legalMoves(board, color);
  if (moves.length === 0) {
    if (passed || !E8.hasMove(board, -color)) return E8.diff(board);
    return solveRef(board, -color, true);
  }
  let best = color === 1 ? -Infinity : Infinity;
  for (const m of moves) {
    const b = board.slice();
    E8.applyMove(b, m, color);
    const v = solveRef(b, -color, false);
    best = color === 1 ? Math.max(best, v) : Math.min(best, v);
  }
  return best;
}
test("8×8 の完全読み（solve）が、素朴な完全読みと一致する（空き 3〜9 の局面）", () => {
  const rng = mulberry32(12);
  let checked = 0;
  for (let g = 0; g < 200 && checked < 25; g++) {
    // 空きが少なくなるまで打つ（60 手まで）
    const trail = randomGame(E8, rng, 52 + Math.floor(rng() * 6));
    const st = trail[trail.length - 1];
    const e = E8.count(st.board)[2];
    if (e < 3 || e > 9 || E8.nextTurn(st.board, -st.turn).over) continue;
    const ref = solveRef(st.board, st.turn);
    assert.equal(E8.solve(st.board.slice(), st.turn), ref, `空き ${e}`);
    assert.equal(solvePosition({ board: Array.from(st.board), turn: st.turn }), ref);
    checked++;
  }
  assert.ok(checked >= 10, "確かめた局面が少なすぎる: " + checked);
});

test("8×8 の生徒向けAPI：game.board は 8×8、game.size は 8。6×6 とも混ざらない。範囲のエラーは、盤の大きさに合う", () => {
  const g = createGame(E8.initialBoard(), 1);
  assert.equal(g.size, 8);
  assert.equal(g.board.length, 8);
  assert.ok(g.board.every((r) => r.length === 8));
  assert.equal(g.empties, 60);
  assert.deepEqual(g.moves.map((m) => m.name), ["D3", "C4", "F5", "E6"].sort((a, b) => E8.parseMove(a) - E8.parseMove(b)));
  for (const m of g.moves) assert.equal(m.flips, 1);
  assert.equal(g.theirMoveCount, 4);
  const next = g.after(g.moves[0]);
  assert.equal(next.size, 8);
  assert.equal(next.score, -3); // 黒が打って、黒4・白1。次の局面は白の番なので、白から見て 1 − 4 = −3
  assert.equal(createGame(E6.initialBoard(), 1).size, 6);
  assert.throws(() => g.after({ row: 8, col: 0 }), (e) => e instanceof StudentError && /0〜7/.test(e.message));
  const g6 = createGame(E6.initialBoard(), 1);
  assert.throws(() => g6.after({ row: 6, col: 0 }), (e) => e instanceof StudentError && /0〜5/.test(e.message));
});

test("8×8 の game.solve：上限より空きが多いと、案内つきのエラー。上限以下なら、エンジンと同じ値", () => {
  const max = SOLVE_MAX_BY_SIZE[8];
  const rng = mulberry32(21);
  const trail = randomGame(E8, rng, 200);
  const early = trail[10];
  assert.throws(() => createGame(early.board, early.turn).solve(), (e) => e instanceof StudentError && new RegExp(`${max} 個以下`).test(e.message));
  const late = trail.find((st) => st.move >= 0 && E8.count(st.board)[2] <= 8 && E8.count(st.board)[2] >= 4);
  assert.ok(late, "終盤の局面が見つからない");
  assert.equal(createGame(late.board, late.turn).solve(), late.turn * E8.solve(late.board.slice(), late.turn));
});

test("8×8 で、runAI は [行, 列]（0〜7）を返す。サンプルAIも、生徒のコードも", () => {
  const rng = mulberry32(5);
  for (const name of ["AI1", "AI2", "AI3", "AI4", "AI5", "AI6"]) {
    for (let k = 0; k < 6; k++) {
      const trail = randomGame(E8, rng, 8 + k * 8);
      const st = trail[trail.length - 1];
      if (E8.nextTurn(st.board, -st.turn).over || E8.legalMoves(st.board, st.turn).length === 0) continue;
      const r = runAI({ kind: "sample", name, board: Array.from(st.board), turn: st.turn, seed: 1 });
      assert.ok(r.move[0] >= 0 && r.move[0] < 8 && r.move[1] >= 0 && r.move[1] < 8);
      assert.ok(E8.canMove(st.board, r.move[0] * 8 + r.move[1], st.turn), `${name} が打てない場所を返した`);
    }
  }
  const own = runAI({ kind: "code", code: "function chooseMove(game) { for (const m of game.moves) m.score = m.row * 8 + m.col; return bestMove(game.moves); }", board: Array.from(E8.initialBoard()), turn: 1, seed: 1 });
  assert.deepEqual(own.move, [5, 4]); // 点数が最大の E6（row 5, col 4）
  assert.equal(own.scores.length, 4);
});

test("8×8 で、6×6 用の評価表（6行）のコードを動かすと、エラーになる（黙って間違った手にならない）", () => {
  const code = SAMPLE_CODE.AI2; // 6×6 の表
  // 序盤の手は、中央に集まるので、6×6 の表の範囲に収まる。表の外（row 6〜7）を打てる局面で、エラーになる
  const rng = mulberry32(4);
  let sawError = false;
  for (let g = 0; g < 30 && !sawError; g++) {
    for (const st of randomGame(E8, rng, 60)) {
      if (st.move < 0) continue;
      try {
        runAI({ kind: "code", code, board: Array.from(st.board), turn: st.turn, seed: 1 });
      } catch (err) {
        const d = describeError(err, code);
        assert.equal(d.kind, "exception");
        assert.ok(d.message.length > 0);
        sawError = true;
        break;
      }
    }
  }
  assert.ok(sawError, "6×6 の表で、8×8 の端のマスを評価すると、エラーになるはず");
});

test("8×8 の AI1〜AI5 同士で、最後まで打てる。同じ種なら、同じ棋譜", () => {
  const playOut = (black, white, seed) => {
    const board = E8.initialBoard();
    let turn = 1;
    const record = [];
    for (;;) {
      const name = turn === 1 ? black : white;
      const r = runAI({ kind: "sample", name, board: Array.from(board), turn, seed: seed * 100 + E8.count(board)[2] });
      const idx = r.move[0] * 8 + r.move[1];
      assert.ok(E8.canMove(board, idx, turn));
      E8.applyMove(board, idx, turn);
      record.push(E8.moveToString(idx));
      const nt = E8.nextTurn(board, turn);
      if (nt.over) return { record: record.join(""), count: E8.count(board) };
      turn = nt.turn;
    }
  };
  const a = playOut("AI3", "AI4", 1);
  const b = playOut("AI3", "AI4", 1);
  assert.equal(a.record, b.record);
  assert.ok(a.record.length >= 2 * 50); // 8×8 は、60手前後（パスや早い終局があると、少し短い）
  assert.equal(a.count[0] + a.count[1] + a.count[2], 64);
  const c = playOut("AI5", "AI2", 2);
  assert.equal(c.count[0] + c.count[1] + c.count[2], 64);
});

test("8×8 のサンプルAIは、強さの順（AI1 < AI2 < AI3 < AI4 < AI5 < AI6）に並ぶ（得点の割合 0.58 以上）", (t) => {
  function play(black, white, seed, opening) {
    const board = E8.initialBoard();
    let turn = 1;
    for (const idx of opening) {
      E8.applyMove(board, idx, turn);
      turn = E8.nextTurn(board, turn).turn;
    }
    for (;;) {
      const name = turn === 1 ? black : white;
      const r = runAI({ kind: "sample", name, board: Array.from(board), turn, seed: seed * 100 + E8.count(board)[2] });
      E8.applyMove(board, r.move[0] * 8 + r.move[1], turn);
      const nt = E8.nextTurn(board, turn);
      if (nt.over) return E8.diff(board);
      turn = nt.turn;
    }
  }
  function opening(seed) {
    const rng = mulberry32(seed);
    const board = E8.initialBoard();
    let turn = 1;
    const moves = [];
    for (let i = 0; i < 4; i++) {
      const legal = E8.legalMoves(board, turn);
      const idx = legal[Math.floor(rng() * legal.length)];
      moves.push(idx);
      E8.applyMove(board, idx, turn);
      turn = E8.nextTurn(board, turn).turn;
    }
    return moves;
  }
  function winRate(upper, lower, games) {
    let s = 0;
    for (let g = 0; g < games; g++) {
      const op = opening(7000 + g);
      const d1 = play(upper, lower, 9000 + g, op);
      s += d1 > 0 ? 1 : d1 === 0 ? 0.5 : 0;
      const d2 = play(lower, upper, 9500 + g, op);
      s += d2 < 0 ? 1 : d2 === 0 ? 0.5 : 0;
    }
    return s / (2 * games);
  }
  for (const [lo, hi, games] of [["AI1", "AI2", 30], ["AI2", "AI3", 30], ["AI3", "AI4", 30], ["AI4", "AI5", 12], ["AI5", "AI6", 12]]) {
    const r = winRate(hi, lo, games);
    t.diagnostic(`8×8：${hi} が ${lo} に勝つ割合: ${r.toFixed(2)}`);
    assert.ok(r >= 0.58, `${hi} が ${lo} に勝つ割合が ${r.toFixed(2)}（0.58 未満）`);
  }
});

test("8×8 のひな形（othello-AI-8.js）：評価表は 8×8。6×6 のひな形とは、表の大きさと見出し以外は同じ。そのまま動く", () => {
  const t6 = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const t8 = readFileSync(new URL("../assets/js/othello-AI-8.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const tab8 = findEvalBoard(t8, 8);
  assert.ok(tab8.ok);
  assert.equal(tab8.cells.length, 64);
  assert.equal(findEvalBoard(t8, 6).ok, false); // 6×6 としては、読めない
  assert.equal(findEvalBoard(t6, 6).ok, true);
  assert.equal(findEvalBoard(t6, 8).ok, false);
  const strip = (s) => s.replace(/const boardScore = \[[\s\S]*?\n\];/, "const boardScore = TABLE;").replace("自分のAI（8×8の盤）：", "自分のAI：");
  assert.equal(strip(t8), strip(t6));
  const r = runAI({ kind: "code", code: t8, board: Array.from(E8.initialBoard()), turn: 1, seed: 3 });
  assert.ok(E8.canMove(E8.initialBoard(), r.move[0] * 8 + r.move[1], 1));
});

test("自動保存のキー：6×6 は、これまでのキーのまま（保存してあるコードが消えない）。8×8 は、別のキー", () => {
  assert.equal(storageKeyFor(6), STORAGE_KEY);
  assert.notEqual(storageKeyFor(8), STORAGE_KEY);
});

test("game.js：ふだんは 6×6。setBoardSize(8) で、8×8 になる（その盤で、手を打てる・棋譜を読める）", () => {
  assert.equal(SIZE, 6);
  assert.equal(gameEngine.size, 6);
  assert.equal(startPosition().board.length, 36);
  setBoardSize(8);
  // 生きた束縛：import した側も、新しい値を見る
  assert.equal(gameModule.SIZE, 8);
  assert.equal(gameModule.engine.size, 8);
  const p0 = startPosition();
  assert.equal(p0.board.length, 64);
  const parsed = parseRecord("D3C5");
  assert.equal(parsed.error, null);
  let p = p0;
  for (const idx of parsed.moves) {
    const q = play(p, idx);
    assert.ok(q, "打てるはず");
    p = q;
  }
  assert.equal(parseRecord("H8").moves[0], 63);
  assert.ok(parseRecord("I1").error);
  setBoardSize(6);
  assert.equal(gameModule.SIZE, 6);
  assert.equal(startPosition().board.length, 36);
});
