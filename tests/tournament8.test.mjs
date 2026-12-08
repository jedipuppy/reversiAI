// 8×8 の大会：審判・進行役・参加者（サンプルAI・NN・MCTS）が、8×8 の盤で動く。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setBoardSize, SIZE, engine, startPosition, play, parseRecord, result } from "../assets/js/game.js";
import { engineFor } from "../assets/js/engine/engine.js";
import { runTournament } from "../assets/js/tournament/runner.js";
import { playGame } from "../assets/js/tournament/referee.js";
import { mlWorkerUrl, createWorkerPlayer } from "../assets/js/tournament/player.js";
import { samplePlayer, nnPlayer, mctsPlayer, mlChoose } from "../assets/js/ml/ml-players.js";
import { mctsChoose } from "../assets/js/ml/mcts.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import M8 from "../assets/models/nn-8-v1.js";

setBoardSize(8); // 大会のページと同じ：ページを開くとき（?size=8）に、1度だけ決める
const E8 = engineFor(8);

// 棋譜（"C4D3…"）を、盤の上で打ち直して、最後の石数差を返す。途中で打てない手があれば、null
function replay(record) {
  const { moves, error } = parseRecord(record);
  if (error) return null;
  let pos = startPosition();
  for (const m of moves) {
    pos = play(pos, m);
    if (!pos) return null;
  }
  return pos.over ? result(pos) : undefined;
}

test("大会の部品は、8×8 の盤を使う（game.js の engine）", () => {
  assert.equal(SIZE, 8);
  assert.equal(engine.n, 64);
  assert.equal(startPosition().board.length, 64);
});

test("8×8 の大会：サンプルAI3人で、全部の対局が、8×8 の棋譜になり、打ち直すと、結果が合う", async () => {
  const players = { a: samplePlayer("AI1"), b: samplePlayer("AI2"), c: samplePlayer("AI3") };
  const entries = [{ id: "a", name: "AI1" }, { id: "b", name: "AI2" }, { id: "c", name: "AI3" }];
  const out = await runTournament({ entries, options: { rounds: 1, openingPlies: 4, maxConcurrent: 2, seed: 5 }, makePlayer: (e) => players[e.id] });
  assert.equal(out.results.length, 6); // 3人の総当たり、先手・後手を入れ替えて
  assert.equal(out.completedRounds, 1);
  for (const r of out.results) {
    assert.equal(r.forfeit, 0);
    assert.ok(r.record.length >= 8, "開局の4手より、長い");
    assert.equal(replay(r.record), r.diff, `棋譜を打ち直した結果と、対局の結果が違う（${r.record}）`);
    assert.ok(Math.abs(r.diff) <= 64);
  }
});

test("8×8 の大会：反則負けは、石数差 ±64（盤の全部）", async () => {
  const illegal = { id: "bad", chooseMove: async () => ({ ok: true, idx: 0 }) }; // A1 は、最初は打てない
  const res = await playGame({ black: illegal, white: samplePlayer("AI1"), opening: [], gameSeed: 1, policy: "forfeit" });
  assert.equal(res.forfeit, 1);
  assert.equal(res.diff, -64);
});

test("8×8：MCTS は、8×8 の盤でも、打てる手を返す（同じ種なら、同じ手）", () => {
  const b = E8.initialBoard();
  const legal = E8.legalMoves(b, 1);
  const m1 = mctsChoose(b, 1, { iterations: 60, rng: mulberry32(3) });
  const m2 = mctsChoose(b, 1, { iterations: 60, rng: mulberry32(3) });
  assert.ok(legal.includes(m1));
  assert.equal(m1, m2);
  assert.ok(legal.includes(mlChoose("MCTS100", b, 1, 7, {})));
  // 6×6 の盤を渡したあとでも、また 8×8 で動く（エンジンは、盤の長さで決まる）
  const b6 = engineFor(6).initialBoard();
  assert.ok(engineFor(6).legalMoves(b6, 1).includes(mctsChoose(b6, 1, { iterations: 30, rng: mulberry32(1) })));
  assert.ok(legal.includes(mctsChoose(b, 1, { iterations: 30, rng: mulberry32(1) })));
});

test("8×8 の大会：NN と MCTS と サンプルAI が、一緒に対局できる", async () => {
  const players = { n: nnPlayer(M8.net, 2, "NN"), m: mctsPlayer(30), s: samplePlayer("AI2") };
  const entries = [{ id: "n", name: "NN" }, { id: "m", name: "MCTS" }, { id: "s", name: "AI2" }];
  const out = await runTournament({ entries, options: { rounds: 1, openingPlies: 4, maxConcurrent: 3, seed: 9 }, makePlayer: (e) => players[e.id] });
  assert.equal(out.results.length, 6);
  for (const r of out.results) assert.equal(replay(r.record), r.diff);
});

test("Worker の URL：8×8 のNN（NNL）は、?model=nnl8 で先に読み込む。6×6 は、いままでどおり", () => {
  assert.equal(new URL(mlWorkerUrl("NNL5", 8)).searchParams.get("model"), "nnl8");
  assert.equal(new URL(mlWorkerUrl("NNL6")).searchParams.get("model"), "nnl");
  assert.equal(new URL(mlWorkerUrl("NNL6", 6)).searchParams.get("model"), "nnl");
  assert.equal(new URL(mlWorkerUrl("MCTS100", 8)).searchParams.get("model"), null);
  // 参加者の部品に、盤の大きさを渡せる（Worker は、makeRunner を使わないときだけ作られる）
  let got = null;
  createWorkerPlayer({ id: "e", name: "x", kind: "ml", mlName: "NNL5" }, { size: 8, makeRunner: (t) => { got = t; return { run: async () => ({}), cancel() {} }; } });
  assert.equal(got, 1000);
});

test("大会のページ（日本語・英語）：盤の大きさの注意書きと、機械学習の説明の欄がある", () => {
  for (const f of ["tournament.html", "en/tournament.html"]) {
    const html = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.match(html, /id="size-note"[^>]*hidden/, f);
    assert.match(html, /id="ml-note"/, f);
  }
});
