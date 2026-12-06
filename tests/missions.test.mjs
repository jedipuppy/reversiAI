// ミッション：しきい値の較正（ひな形は不合格、答えのコードは合格）、集計、進み具合の保存、失敗・中止の扱い。
import test from "node:test";
import assert from "node:assert/strict";
import { MISSIONS, MISSION_GAMES, CODE_OPENNESS, CODE_MOBILITY, CODE_STABLE, CODE_ENDGAME, CODE_LOOKAHEAD, CODE_PRUNING, scoreMission, judge, runMission, createMissionStore } from "../assets/js/lesson/missions.js";
import { samplePlayer } from "../assets/js/ml/ml-players.js";
import { codePlayer } from "../tools/missions-calibrate.mjs";
import { TEMPLATE, withTable, TABLE_CORNER } from "./mission-solutions.mjs";


const makePlayerFor = (codeOf) => (entry) => (entry.id === "me" ? codePlayer(codeOf(entry), "me") : samplePlayer(entry.sampleName));
const play = (mission, code, extra = {}) => runMission({ mission, code, makePlayer: makePlayerFor((e) => e.code), ...extra });
const byId = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

// ---- 較正 ----
test("ひな形のままでは、どのミッションも、クリアできない", async () => {
  for (const m of MISSIONS) {
    const r = await play(m, TEMPLATE);
    assert.equal(r.passed, false, `${m.id}: ひな形が合格してしまう（得点の割合 ${r.score.rate}）`);
    assert.ok(r.score.rate < m.pass - 0.1, `${m.id}: ひな形の得点の割合 ${r.score.rate} が、しきい値 ${m.pass} に近すぎる`);
  }
});

test("答えのコードで、各ミッションをクリアできる（このミッションの種で）", async () => {
  const solutions = {
    m1: withTable(TABLE_CORNER, 0),
    m2: CODE_OPENNESS,
    m6: CODE_MOBILITY,
    m7: CODE_STABLE,
    m3: CODE_ENDGAME,
    m4: CODE_LOOKAHEAD,
    m5: CODE_PRUNING,
  };
  for (const m of MISSIONS) {
    const r = await play(m, solutions[m.id]);
    assert.equal(r.passed, true, `${m.id}: 答えのコードが不合格（得点の割合 ${r.score.rate}、しきい値 ${m.pass}）`);
    assert.equal(r.score.games, MISSION_GAMES);
    assert.equal(r.score.forfeits, 0, `${m.id}: 反則負けがある`);
  }
});

test("答えのコードは、ほかの種でも、しきい値を下回らない（余裕がある）", async () => {
  // 種を変えても、平均が、しきい値以上（運で不合格になりにくいことの確認）。ミッション5は時間がかかるので、2つだけ。
  const cases = [["m1", withTable(TABLE_CORNER, 0), [1, 2, 3]], ["m2", CODE_OPENNESS, [1, 2, 3, 4]], ["m6", CODE_MOBILITY, [1, 2, 3, 4]], ["m7", CODE_STABLE, [1, 2, 3, 4]], ["m3", CODE_ENDGAME, [1, 2, 3]], ["m4", CODE_LOOKAHEAD, [1, 2]], ["m5", CODE_PRUNING, [1, 2]]];
  for (const [id, code, seeds] of cases) {
    let sum = 0;
    for (const s of seeds) sum += (await play({ ...byId[id], seed: byId[id].seed + 100 * s }, code)).score.rate;
    const mean = sum / seeds.length;
    assert.ok(mean >= byId[id].pass + 0.03, `${id}: 平均 ${mean.toFixed(2)} が、しきい値 ${byId[id].pass} に近すぎる`);
  }
});

test("同じコード・同じ種なら、同じ結果", async () => {
  const code = withTable(TABLE_CORNER, 0);
  const a = await play(byId.m1, code);
  const b = await play(byId.m1, code);
  assert.deepEqual(a.score, b.score);
});

// ---- 集計・判定 ----
test("scoreMission: 先手・後手、引き分け、反則負け、不戦敗を、自分から見て数える", () => {
  const rs = [
    { black: "me", white: "opp", diff: 4 }, // 勝ち
    { black: "opp", white: "me", diff: -2 }, // 勝ち
    { black: "me", white: "opp", diff: 0 }, // 引き分け
    { black: "opp", white: "me", diff: 6 }, // 負け
    { black: "me", white: "opp", diff: 0, forfeit: 1 }, // 自分の反則負け
    { black: "opp", white: "me", diff: 0, forfeit: 1, walkover: true }, // 相手の失格（自分の勝ち）
    { black: "me", white: "opp", diff: 0, forfeit: 1, walkover: true }, // 自分の失格（不戦敗）
  ];
  const s = scoreMission(rs, "me");
  assert.deepEqual({ w: s.wins, d: s.draws, l: s.losses, f: s.forfeits, g: s.games, p: s.points }, { w: 3, d: 1, l: 3, f: 2, g: 7, p: 3.5 });
  assert.equal(s.rate, 0.5);
});

test("judge: しきい値ちょうどはクリア。局数が足りない・途中で止めたものは、クリアにしない", () => {
  const m = { pass: 0.6 };
  assert.equal(judge(m, { games: MISSION_GAMES, rate: 0.6 }), true);
  assert.equal(judge(m, { games: MISSION_GAMES, rate: 0.5999 }), false);
  assert.equal(judge(m, { games: 20, rate: 1 }), false);
  assert.equal(judge(m, { games: MISSION_GAMES, rate: 1 }, { completed: false }), false);
});

// ---- 失敗・中止 ----
test("時間切れを繰り返すコードは、失格になり、残りは負け（クリアしない）", async () => {
  const dead = { id: "me", chooseMove: async () => ({ ok: false, kind: "timeout", message: "遅すぎる" }) };
  const r = await runMission({ mission: byId.m1, code: "x", makePlayer: (e) => (e.id === "me" ? dead : samplePlayer(e.sampleName)) });
  assert.equal(r.passed, false);
  assert.ok(r.disqualified.me);
  assert.equal(r.score.games, MISSION_GAMES);
  assert.equal(r.score.wins, 0);
});

test("相手のAIが時間切れで反則負けになっても、クリアにしない（判定できない）", async () => {
  const dead = { id: "opp", chooseMove: async () => ({ ok: false, kind: "timeout", message: "遅い" }) };
  // 自分のAIは、とても強い答え（ふつうなら全勝）。それでも、相手が動かないなら、クリアにしない
  const r = await runMission({ mission: byId.m1, code: CODE_LOOKAHEAD, makePlayer: (e) => (e.id === "me" ? codePlayer(e.code, "me") : dead) });
  assert.equal(r.unjudged, true);
  assert.equal(r.passed, false);
  assert.ok(r.score.oppForfeits > 0);
});

test("途中で止めると、クリアにならない", async () => {
  let n = 0;
  const r = await play(byId.m1, withTable(TABLE_CORNER, 0), { isCancelled: () => n++ > 6 });
  assert.equal(r.cancelled, true);
  assert.equal(r.passed, false);
  assert.ok(r.score.games < MISSION_GAMES);
});

test("進み具合の報告が、1局ごとに出る", async () => {
  const seen = [];
  await play(byId.m1, withTable(TABLE_CORNER, 0), { onProgress: (p) => seen.push(p.done) });
  assert.equal(seen.length, MISSION_GAMES);
  assert.equal(seen[seen.length - 1], MISSION_GAMES);
});

// ---- 保存 ----
function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}

test("store: 記録・読み込み・リセット。よい成績だけ、上書き", () => {
  const st = fakeStorage();
  const store = createMissionStore(st);
  assert.deepEqual(store.load(), {});
  store.clear("m1", 0.7);
  store.clear("m1", 0.6);
  store.clear("m3", 0.8);
  const cur = createMissionStore(st).load();
  assert.equal(cur.m1.rate, 0.7);
  assert.equal(cur.m3.rate, 0.8);
  store.reset();
  assert.deepEqual(store.load(), {});
});

test("store: 壊れたデータ・知らない名前・保存できない環境でも、動く", () => {
  const st = fakeStorage();
  st.setItem("kaduo.reversiAI.v2.missions", "{broken");
  assert.deepEqual(createMissionStore(st).load(), {});
  st.setItem("kaduo.reversiAI.v2.missions", JSON.stringify({ cleared: { m1: { rate: "x" }, zzz: { rate: 1 }, m2: { rate: 0.9, at: 5 } } }));
  assert.deepEqual(createMissionStore(st).load(), { m2: { rate: 0.9, at: 5 } });
  const none = createMissionStore(null);
  assert.deepEqual(none.load(), {});
  none.clear("m1", 1);
  none.reset();
  const thrower = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  const t = createMissionStore(thrower);
  assert.deepEqual(t.load(), {});
  t.clear("m1", 1);
  t.reset();
});

test("定義：ミッションは7つ。番号・種・しきい値が、重ならず、妥当", () => {
  assert.equal(MISSIONS.length, 7);
  assert.equal(new Set(MISSIONS.map((m) => m.id)).size, 7);
  assert.deepEqual(MISSIONS.map((m) => m.no), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(new Set(MISSIONS.map((m) => m.seed)).size, 7);
  assert.deepEqual(MISSIONS.map((m) => m.opponent), ["AI1", "AI2", "AI3", "AI3", "AI3", "AI4", "AI5"]);
  assert.ok(MISSIONS.every((m) => m.pass > 0.4 && m.pass <= 0.7 && m.hints.length >= 2 && m.title && m.goal && m.story));
});
