// 大会の核：割り振り・審判・集計・進行役。サンプルAIは、Worker を使わず、同じプロセスの中で動かす。
import test from "node:test";
import assert from "node:assert/strict";
import { engine, startPosition, play } from "../assets/js/game.js";
import { SAMPLES } from "../assets/js/engine/samples.js";
import { toNested } from "../assets/js/engine/legacy.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { hash32, makeOpening, buildRounds, pickRunnable } from "../assets/js/tournament/schedule.js";
import { playGame } from "../assets/js/tournament/referee.js";
import { summarize, rank, fitRatings, findUpsets, outcomeOf } from "../assets/js/tournament/standings.js";
import { runTournament } from "../assets/js/tournament/runner.js";

// サンプルAIを、その場で動かす審判用の player
function samplePlayer(name) {
  return {
    id: name,
    async chooseMove({ board, turn, seed }) {
      const orig = Math.random;
      Math.random = mulberry32(seed);
      try {
        const out = SAMPLES[name](toNested(board), turn);
        return { ok: true, idx: out[0][0] * 6 + out[0][1] };
      } finally {
        Math.random = orig;
      }
    },
  };
}
const scripted = (id, fn) => ({ id, chooseMove: async (ctx) => fn(ctx) });
const firstLegal = (ctx) => ({ ok: true, idx: engine.legalMoves(ctx.board, ctx.turn)[0] });

// ---- 割り振り ----
test("hash32：同じ入力は同じ値、違う入力は（ほぼ）違う値", () => {
  assert.equal(hash32(1, 2, 3), hash32(1, 2, 3));
  assert.notEqual(hash32(1, 2, 3), hash32(1, 2, 4));
  assert.notEqual(hash32(1, 2, 3), hash32(3, 2, 1));
  assert.ok(Number.isInteger(hash32(0)) && hash32(0) >= 0);
});

test("開局：種が同じなら同じ手、すべて打てる手で、指定の手数まで（終局・パスの手前で止まることはある）", () => {
  const a = makeOpening(5, 4);
  assert.deepEqual(a, makeOpening(5, 4));
  assert.equal(a.length, 4);
  assert.notDeepEqual(makeOpening(6, 4), a);
  // 打てる手だけ
  let board = engine.initialBoard();
  let turn = 1;
  for (const idx of a) {
    assert.ok(engine.flipsAt(board, idx, turn) > 0);
    engine.applyMove(board, idx, turn);
    turn = engine.nextTurn(board, turn).turn;
  }
  assert.equal(makeOpening(1, 0).length, 0);
  // 手数が多くても、終局・パスの手前までで止まる（例外にならない）
  assert.ok(makeOpening(3, 80).length <= 80);
});

test("ラウンド：全員が全員と2局（先後入れ替え）。どのラウンドで止めても、先手・後手が釣り合う", () => {
  const ids = ["A", "B", "C", "D", "E"];
  const rounds = buildRounds({ entryIds: ids, rounds: 6, seed: 3, openingPlies: 4 });
  assert.equal(rounds.length, 6);
  const black = Object.fromEntries(ids.map((i) => [i, 0]));
  const white = Object.fromEntries(ids.map((i) => [i, 0]));
  rounds.forEach((r, k) => {
    assert.equal(r.games.length, 10 * 2);
    const seen = new Set();
    for (const g of r.games) {
      assert.ok(!seen.has(g.id));
      seen.add(g.id);
      black[g.black]++;
      white[g.white]++;
      assert.notEqual(g.black, g.white);
    }
    // 各ラウンドの終わりで、全員の先手の数と後手の数が同じ
    for (const i of ids) assert.equal(black[i], white[i], `ラウンド${k}の後`);
    // 同じ組の2局は、同じ開局
    const byPair = {};
    for (const g of r.games) (byPair[g.a + g.b] ||= []).push(g);
    for (const p of Object.values(byPair)) {
      assert.equal(p.length, 2);
      assert.deepEqual(p[0].opening, p[1].opening);
      assert.notEqual(p[0].black, p[1].black);
    }
  });
  // 種が同じなら、割り振りも同じ。ラウンドが違えば、開局も違う
  assert.deepEqual(rounds, buildRounds({ entryIds: ids, rounds: 6, seed: 3, openingPlies: 4 }));
  const o0 = rounds[0].games.find((g) => g.a === "A" && g.b === "B").opening;
  const o1 = rounds[1].games.find((g) => g.a === "A" && g.b === "B").opening;
  assert.notDeepEqual(o0, o1);
});

test("pickRunnable：2人とも空いている最初の対局", () => {
  const q = [{ black: "A", white: "B" }, { black: "C", white: "D" }, { black: "A", white: "C" }];
  assert.equal(pickRunnable(q, new Set()), 0);
  assert.equal(pickRunnable(q, new Set(["A"])), 1);
  assert.equal(pickRunnable(q, new Set(["A", "C"])), -1);
  assert.equal(pickRunnable([], new Set()), -1);
});

// ---- 審判 ----
test("審判：サンプルAI同士で、最後まで打てる。同じ種なら、同じ棋譜", async () => {
  const run = () => playGame({ black: samplePlayer("AI3"), white: samplePlayer("AI2"), opening: makeOpening(9, 4), gameSeed: 77 });
  const a = await run();
  const b = await run();
  assert.equal(a.cancelled, false);
  assert.equal(a.record, b.record);
  assert.equal(a.diff, b.diff);
  assert.equal(a.forfeit, 0);
  assert.ok(a.record.length >= 2 * 20);
  assert.deepEqual(a.fails, { 1: { timeout: 0, error: 0, illegal: 0 }, [-1]: { timeout: 0, error: 0, illegal: 0 } });
});

test("審判：棋譜は、開局の手から始まり、主ページの棋譜の形（A1 形式）", async () => {
  const opening = makeOpening(4, 4);
  const res = await playGame({ black: scripted("x", firstLegal), white: scripted("y", firstLegal), opening, gameSeed: 1 });
  const head = opening.map((m) => engine.moveToString(m)).join("");
  assert.ok(res.record.startsWith(head));
  assert.match(res.record, /^([A-F][1-6])+$/);
});

test("審判：打てない場所を返したら、失敗に数えて、random ならランダムな手で続ける。forfeit なら、その対局は負け", async () => {
  const illegal = scripted("bad", () => ({ ok: true, idx: 0 })); // 角（初期局面では打てない）
  const r1 = await playGame({ black: illegal, white: scripted("ok", firstLegal), opening: [], gameSeed: 3, policy: "random" });
  assert.equal(r1.forfeit, 0);
  assert.ok(r1.fails[1].illegal > 0);
  assert.equal(r1.fails[-1].illegal, 0);
  const r2 = await playGame({ black: illegal, white: scripted("ok", firstLegal), opening: [], gameSeed: 3, policy: "forfeit" });
  assert.equal(r2.forfeit, 1);
  assert.equal(r2.fails[1].illegal, 1);
  assert.ok(r2.diff < 0);
  assert.deepEqual(outcomeOf({ ...r2, black: "bad", white: "ok" }), { black: 0, white: 1 });
});

test("審判：時間切れ・エラー・例外を、種類ごとに数える。中止は、そこで止まる", async () => {
  const kinds = [{ ok: false, kind: "timeout" }, { ok: false, kind: "error" }];
  let n = 0;
  const flaky = scripted("flaky", (ctx) => (n++ % 3 === 0 ? kinds[(n / 3) % 2 | 0] : firstLegal(ctx)));
  const thrower = scripted("thr", () => {
    throw new Error("boom");
  });
  const r = await playGame({ black: flaky, white: thrower, opening: [], gameSeed: 5, policy: "random" });
  assert.ok(r.fails[1].timeout + r.fails[1].error > 0);
  assert.ok(r.fails[-1].error > 0 && r.fails[-1].timeout === 0);
  assert.equal(r.cancelled, false);
  let calls = 0;
  const c = await playGame({
    black: scripted("a", firstLegal), white: scripted("b", firstLegal), opening: [], gameSeed: 1,
    isCancelled: () => ++calls > 5,
  });
  assert.equal(c.cancelled, true);
  const c2 = await playGame({ black: scripted("a", () => ({ ok: false, kind: "cancelled" })), white: scripted("b", firstLegal), gameSeed: 1 });
  assert.equal(c2.cancelled, true);
});

test("審判：パスのある対局でも、最後まで進む（返事を信用せず、打てる手を確かめる）", async () => {
  // Phase 1 で使った、途中（31手目のあと）に白のパスが入る棋譜を、台本どおりに打たせる
  const PASS_GAME = "B3B4C5B6A4A3A2B2E4D5C2A1B5A5A6D1E5E6C1E3F4F5E2F3F6C6F1D6E1B1F2D2";
  const script = PASS_GAME.match(/.{2}/g).map((m) => engine.parseMove(m));
  const reader = (id) => scripted(id, (ctx) => ({ ok: true, idx: script[ctx.ply] }));
  // 台本の棋譜に、パスがあることを、別の方法で確かめる
  let p = startPosition();
  let passes = 0;
  for (const idx of script) {
    p = play(p, idx);
    if (p.passed) passes++;
  }
  assert.equal(passes, 1);
  const res = await playGame({ black: reader("a"), white: reader("b"), opening: [], gameSeed: 1 });
  assert.equal(res.cancelled, false);
  assert.equal(res.record, PASS_GAME, "パスをまたいでも、棋譜どおりに進む");
  assert.equal(res.plies, 32);
  assert.deepEqual([res.fails[1].illegal, res.fails[-1].illegal], [0, 0]);
  // 台本と違う手（打てない手）が混ざると、審判は、失敗として扱う
  const wrong = scripted("w", (ctx) => ({ ok: true, idx: ctx.ply === 31 ? 0 : script[ctx.ply] }));
  const res2 = await playGame({ black: wrong, white: reader("b"), opening: [], gameSeed: 1, policy: "forfeit" });
  assert.equal(res2.forfeit, 1);
});

// ---- 集計 ----
function fakeResults() {
  // A は B に 3勝、B は C に 2勝1分、A は C に 1勝2敗
  const g = (black, white, diff, extra = {}) => ({ black, white, diff, forfeit: 0, fails: null, ...extra });
  return [
    g("A", "B", 6), g("B", "A", -4), g("A", "B", 2),
    g("B", "C", 8), g("C", "B", -2), g("B", "C", 0),
    g("A", "C", 10), g("C", "A", 4), g("C", "A", 6),
  ];
}

test("集計：勝ち・引き分け・負け・得点・平均の石差・組ごとの成績", () => {
  const { stats, cells } = summarize(fakeResults(), ["A", "B", "C"]);
  assert.deepEqual([stats.A.w, stats.A.d, stats.A.l, stats.A.points, stats.A.games], [4, 0, 2, 4, 6]);
  assert.deepEqual([stats.B.w, stats.B.d, stats.B.l, stats.B.points], [2, 1, 3, 2.5]);
  assert.deepEqual([stats.C.w, stats.C.d, stats.C.l, stats.C.points], [2, 1, 3, 2.5]);
  assert.deepEqual(cells.A.B, { w: 3, d: 0, l: 0 });
  assert.deepEqual(cells.B.A, { w: 0, d: 0, l: 3 });
  assert.deepEqual(cells.B.C, { w: 2, d: 1, l: 0 });
  assert.deepEqual(cells.A.C, { w: 1, d: 0, l: 2 });
  // 得点の合計は、対局数と同じ（1局で、2人の得点を足すと1）
  assert.equal(stats.A.points + stats.B.points + stats.C.points, fakeResults().length);
  // 平均の石差：A の B 戦は、先手6、後手+4、先手2 → 合計12
  assert.ok(stats.A.marginSum > 0);
});

test("集計：失敗の回数、反則負け、不戦（失格）を数える", () => {
  const rs = [
    { black: "A", white: "B", diff: 0, forfeit: 1, fails: { 1: { timeout: 1, error: 0, illegal: 0 }, [-1]: { timeout: 0, error: 0, illegal: 0 } } },
    { black: "B", white: "A", diff: 0, forfeit: 0, walkover: true, fails: null },
    { black: "A", white: "B", diff: 4, forfeit: 0, fails: { 1: { timeout: 0, error: 2, illegal: 1 }, [-1]: { timeout: 0, error: 0, illegal: 0 } } },
  ];
  const { stats } = summarize(rs, ["A", "B"]);
  assert.equal(stats.A.forfeits, 1);
  assert.equal(stats.A.timeout, 1);
  assert.equal(stats.A.error, 2);
  assert.equal(stats.A.illegal, 1);
  assert.equal(stats.A.l, 1);
  assert.equal(stats.B.walkovers, 1);
  assert.equal(stats.A.walkovers, 1);
  // 反則負け・不戦は、石差の平均に入れない
  assert.equal(stats.A.marginGames, 1);
});

test("レーティング：対局の順番を入れ替えても、同じ値。全勝の人でも、有限の値", () => {
  const ids = ["A", "B", "C"];
  const rs = fakeResults();
  const r1 = fitRatings(summarize(rs, ids).cells, ids);
  const shuffled = [...rs].reverse();
  const r2 = fitRatings(summarize(shuffled, ids).cells, ids);
  for (const i of ids) assert.equal(r1[i], r2[i]);
  // 全勝
  const sweep = [];
  for (let k = 0; k < 40; k++) sweep.push({ black: "X", white: "Y", diff: 10, forfeit: 0 }, { black: "Y", white: "X", diff: -10, forfeit: 0 });
  const r = fitRatings(summarize(sweep, ["X", "Y"]).cells, ["X", "Y"]);
  assert.ok(Number.isFinite(r.X) && Number.isFinite(r.Y));
  assert.ok(r.X > r.Y + 200);
  assert.ok(r.X < 3000, "発散しない: " + r.X);
  // 得点が高いほど、レーティングも高い
  const ord = rank(summarize(rs, ids).stats, r1);
  assert.equal(ord[0].id, "A");
});

test("相性の目立つ組：順位が下の人が、十分な局数で、はっきり勝ち越しているときだけ", () => {
  const cells = {
    top: { low: { w: 13, d: 0, l: 27 }, mid: { w: 30, d: 0, l: 10 } },
    low: { top: { w: 27, d: 0, l: 13 }, mid: { w: 20, d: 0, l: 20 } },
    mid: { top: { w: 10, d: 0, l: 30 }, low: { w: 20, d: 0, l: 20 } },
  };
  const ups = findUpsets(cells, ["top", "mid", "low"]);
  assert.equal(ups.length, 1);
  assert.deepEqual([ups[0].winner, ups[0].loser, ups[0].n], ["low", "top", 40]);
  // 局数が少ないとき・割合が低いときは、出さない
  const few = { ...cells, low: { ...cells.low, top: { w: 5, d: 0, l: 1 } }, top: { ...cells.top, low: { w: 1, d: 0, l: 5 } } };
  assert.equal(findUpsets(few, ["top", "mid", "low"]).length, 0);
  const weak = { top: { low: { w: 19, d: 0, l: 21 } }, low: { top: { w: 21, d: 0, l: 19 } } };
  assert.equal(findUpsets(weak, ["top", "low"]).length, 0);
});

// ---- 進行役 ----
const entriesOf = (names) => names.map((n) => ({ id: n, name: n }));

test("進行役：同じ種なら、同じ表。サンプルAIだけの大会で、AI1〜AI5が強さの順に並ぶ", async () => {
  const names = ["AI1", "AI2", "AI3", "AI4", "AI5"];
  const run = (rounds, concurrent) => runTournament({ entries: entriesOf(names), options: { rounds, seed: 11, maxConcurrent: concurrent }, makePlayer: (e) => samplePlayer(e.id) });
  const byId = (rs) => [...rs].sort((x, y) => (x.id < y.id ? -1 : 1)).map((r) => [r.id, r.diff, r.record]);
  // 同じ種なら、同時に進める数が違っても、同じ結果（小さい大会で確かめる）
  const small1 = await run(3, 1);
  const small2 = await run(3, 4);
  assert.deepEqual(byId(small1.results), byId(small2.results), "同じ種なら、同じ結果");
  const a = await run(20, 3);
  assert.equal(a.results.length, 20 * 10 * 2);
  assert.equal(a.completedRounds, 20);
  const { stats, cells } = summarize(a.results, names);
  const ids = rank(stats, fitRatings(cells, names)).map((s) => s.id);
  assert.deepEqual(ids, ["AI5", "AI4", "AI3", "AI2", "AI1"], "順位: " + ids.join(">"));
  // 得点の合計は、対局数
  assert.equal(Object.values(stats).reduce((s, x) => s + x.points, 0), a.results.length);
});

test("進行役：同じ人は、同時に2局に出ない。同時に進める数の上限を守る", async () => {
  const active = {};
  let running = 0;
  let maxRunning = 0;
  let overlap = false;
  const slow = (id) => ({
    id,
    async chooseMove(ctx) {
      active[id] = (active[id] || 0) + 1;
      if (active[id] > 1) overlap = true;
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 1));
      running--;
      active[id]--;
      return firstLegal(ctx);
    },
  });
  const names = ["a", "b", "c", "d", "e", "f"];
  await runTournament({ entries: entriesOf(names), options: { rounds: 1, maxConcurrent: 3 }, makePlayer: (e) => slow(e.id) });
  assert.equal(overlap, false);
  // 1局の中では、一度に考えているのは1人だけ。だから「同時に考えている人の数」＝「同時に進んでいる対局の数」
  assert.equal(maxRunning, 3, "同時に進んだ対局の数は、上限ちょうど: " + maxRunning);
  running = 0;
  maxRunning = 0;
  await runTournament({ entries: entriesOf(names), options: { rounds: 1, maxConcurrent: 1 }, makePlayer: (e) => slow(e.id) });
  assert.equal(maxRunning, 1);
});

test("進行役：失敗ばかりの参加者は、上限に達したら失格。残りの対局は、打たずに相手の勝ち", async () => {
  const dead = scripted("dead", () => ({ ok: false, kind: "error", message: "x" }));
  const makePlayer = (e) => (e.id === "dead" ? dead : samplePlayer("AI1"));
  const names = ["dead", "p", "q"];
  const out = await runTournament({ entries: entriesOf(names), options: { rounds: 6, maxFailures: 20, maxConcurrent: 2 }, makePlayer });
  assert.ok(out.disqualified.dead, "失格になる");
  assert.ok(!out.disqualified.p && !out.disqualified.q);
  // 失敗の数は、上限（20）ちょうどで止まる（対局の途中で打ち切られる）
  assert.equal(summarize(out.results, names).stats.dead.error, 20);
  const played = out.results.filter((r) => (r.black === "dead" || r.white === "dead") && !r.walkover);
  const walkovers = out.results.filter((r) => r.walkover);
  assert.ok(walkovers.length > 0, "不戦の対局がある");
  assert.ok(played.length < 6 * 2 * 2, "全部は打っていない: " + played.length);
  // 不戦は、失格でない側の勝ち（打った対局では、失敗を審判がランダムな手で代わりに打つので、運で勝つことはある）
  for (const r of walkovers) {
    const o = outcomeOf(r);
    const deadScore = r.black === "dead" ? o.black : o.white;
    assert.equal(deadScore, 0);
  }
  assert.equal(out.results.length, 6 * 3 * 2, "対局の数は、全部そろう（不戦を含む）");
});

test("進行役：時間切れが続く参加者は、時間切れの回数で失格になる（失敗の合計より早く）", async () => {
  const hang = scripted("hang", () => ({ ok: false, kind: "timeout" }));
  const makePlayer = (e) => (e.id === "hang" ? hang : samplePlayer("AI2"));
  const out = await runTournament({ entries: entriesOf(["hang", "ok"]), options: { rounds: 5, maxTimeouts: 4, maxFailures: 1000 }, makePlayer });
  assert.match(out.disqualified.hang, /時間切れ/);
  const { stats } = summarize(out.results, ["hang", "ok"]);
  // 時間切れは、上限（4回）ちょうどで失格になり、その対局は打ち切られる（1局で、自分の手番すべて＝約16回は使わせない）
  assert.equal(stats.hang.timeout, 4);
  const aborted = out.results.filter((r) => !r.walkover && r.disqualified);
  assert.equal(aborted.length, 1, "打ち切られた対局は1局");
  assert.equal(aborted[0].forfeit, aborted[0].black === "hang" ? 1 : -1);
});

test("進行役：途中で止めると、完了したラウンドまでの結果が返る（先手・後手は釣り合っている）", async () => {
  let games = 0;
  const names = ["AI1", "AI2", "AI3", "AI4"];
  const out = await runTournament({
    entries: entriesOf(names),
    options: { rounds: 30, maxConcurrent: 2 },
    makePlayer: (e) => samplePlayer(e.id),
    onGame: () => games++,
    isCancelled: () => games >= 40,
  });
  assert.equal(out.cancelled, true);
  assert.ok(out.completedRounds >= 1 && out.completedRounds < 30);
  const complete = out.results.filter((r) => r.round < out.completedRounds);
  assert.equal(complete.length, out.completedRounds * 6 * 2);
  const black = {};
  const white = {};
  for (const r of complete) {
    black[r.black] = (black[r.black] || 0) + 1;
    white[r.white] = (white[r.white] || 0) + 1;
  }
  for (const n of names) assert.equal(black[n], white[n]);
});

test("進行役：進み具合（完了した数・残りの見込み）を知らせる。players の後片づけ（dispose）を呼ぶ", async () => {
  const seen = [];
  let disposed = 0;
  const makePlayer = (e) => ({ ...samplePlayer(e.id), dispose() { disposed++; } });
  await runTournament({ entries: entriesOf(["AI1", "AI2", "AI3"]), options: { rounds: 2 }, makePlayer, onProgress: (p) => seen.push(p) });
  assert.equal(seen.length, 2 * 3 * 2);
  assert.equal(seen[seen.length - 1].done, seen[seen.length - 1].total);
  assert.equal(seen[seen.length - 1].etaMs, 0);
  assert.equal(disposed, 3);
});
