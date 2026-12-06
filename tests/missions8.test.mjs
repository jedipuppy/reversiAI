// 8×8 のミッション：しきい値の較正（ひな形は不合格、答えのコードは合格）、ヒント・保存の分離。
// setBoardSize(8) は、このプロセス全体の状態を変える（審判が、盤の大きさを、ここから読む）。なので、6×6 の試験とは、別のファイルにしている
// （node --test は、ファイルごとに別のプロセスで動かす）。
import test from "node:test";
import assert from "node:assert/strict";
import { setBoardSize } from "../assets/js/game.js";
import { missionsFor, MISSIONS, MISSION_CODES, MISSION_GAMES, MISSION_STORAGE_KEYS, runMission, createMissionStore } from "../assets/js/lesson/missions.js";
import { samplePlayer } from "../assets/js/ml/ml-players.js";
import { codePlayer } from "../tools/missions-calibrate.mjs";
import { TEMPLATE8, withTable, TABLE8_CORNER } from "./mission-solutions.mjs";

setBoardSize(8);
const M8 = missionsFor(8);
const byId = Object.fromEntries(M8.map((m) => [m.id, m]));
const makePlayer = (entry) => (entry.id === "me" ? codePlayer(entry.code, "me") : samplePlayer(entry.sampleName));
const play = (mission, code, extra = {}) => runMission({ mission, code, makePlayer, ...extra });

test("8×8：ひな形のままでは、どのミッションも、クリアできない", async () => {
  for (const m of M8) {
    const r = await play(m, TEMPLATE8);
    assert.equal(r.passed, false, `${m.id}: ひな形が合格してしまう（${r.score.rate}）`);
    assert.ok(r.score.rate < m.pass - 0.1, `${m.id}: ひな形の得点の割合 ${r.score.rate} が、しきい値 ${m.pass} に近すぎる`);
  }
});

const solutions = () => ({
  m1: withTable(TABLE8_CORNER, 0, 8),
  m2: MISSION_CODES[8].openness,
  m6: MISSION_CODES[8].mobility,
  m7: MISSION_CODES[8].corner,
  m3: MISSION_CODES[8].endgame,
  m4: MISSION_CODES[8].lookahead,
  m5: MISSION_CODES[8].pruning,
});

test("8×8：答えのコードで、各ミッションをクリアできる（このミッションの種で）。反則負けもない", async () => {
  const sol = solutions();
  for (const m of M8) {
    const r = await play(m, sol[m.id]);
    assert.equal(r.passed, true, `${m.id}: 答えのコードが不合格（得点の割合 ${r.score.rate}、しきい値 ${m.pass}）`);
    assert.equal(r.score.games, MISSION_GAMES);
    assert.equal(r.score.forfeits, 0, `${m.id}: 反則負けがある`);
  }
});

test("8×8：答えのコードは、ほかの種でも、しきい値を下回らない（余裕がある）", async () => {
  const sol = solutions();
  const seedsOf = { m1: 3, m2: 4, m6: 4, m7: 4, m3: 4, m4: 3, m5: 2 };
  for (const m of M8) {
    let sum = 0;
    for (let s = 1; s <= seedsOf[m.id]; s++) sum += (await play({ ...m, seed: m.seed + 100 * s }, sol[m.id])).score.rate;
    const mean = sum / seedsOf[m.id];
    assert.ok(mean >= m.pass + 0.03, `${m.id}: 平均 ${mean.toFixed(2)} が、しきい値 ${m.pass} に近すぎる`);
  }
});

test("8×8：答えのコードの、1手の最悪の時間は、制限（3秒）よりずっと短い", async () => {
  // 先読み・枝刈りの答えを、実際の対局の中で測る（空きの多い序盤・中盤が、いちばん重い）
  const { engineFor } = await import("../assets/js/engine/engine.js");
  const E = engineFor(8);
  for (const key of ["lookahead", "pruning"]) {
    const player = codePlayer(MISSION_CODES[8][key]);
    let worst = 0;
    const board = E.initialBoard();
    let turn = 1;
    for (let ply = 0; ply < 70; ply++) {
      const mv = E.legalMoves(board, turn);
      if (!mv.length) { const nt = E.nextTurn(board, -turn); if (nt.over) break; turn = -turn; continue; }
      const t0 = performance.now();
      const r = await player.chooseMove({ board: Int8Array.from(board), turn, seed: ply });
      worst = Math.max(worst, performance.now() - t0);
      E.applyMove(board, r.idx, turn);
      const nt = E.nextTurn(board, turn);
      if (nt.over) break;
      turn = nt.turn;
    }
    assert.ok(worst < 800, `${key}: 最悪の1手が ${Math.round(worst)}ms（遅い端末の数倍で、3秒を超えるおそれ）`);
  }
});

test("8×8：定義（7つ。6×6 とは別の保存先。ヒントのマスの名前が 8×8 になっている）", () => {
  assert.equal(M8.length, 7);
  assert.deepEqual(M8.map((m) => m.no), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(new Set(M8.map((m) => m.seed)).size, 7);
  assert.notDeepEqual(M8.map((m) => m.seed), MISSIONS.map((m) => m.seed));
  assert.ok(M8.every((m) => m.pass > 0.4 && m.pass <= 0.8 && m.hints.length >= 2 && m.title && m.goal && m.story));
  assert.notEqual(MISSION_STORAGE_KEYS[8], MISSION_STORAGE_KEYS[6]);
  assert.ok(M8[0].hints[0].includes("H1") && M8[0].hints[0].includes("H8") && !M8[0].hints[0].includes("F6"));
  assert.ok(MISSIONS[0].hints[0].includes("F6")); // 6×6 は、そのまま
  assert.ok(M8[3].title.includes("角") && M8[3].code.text.includes("theirCorners"));
  assert.ok(MISSIONS[3].code.text.includes("stableFactor"));
  assert.ok(M8.every((m) => !m.code || m.code.text.includes("8") || !/row < 6/.test(m.code.text)), "答えのコードに、6×6 の数字が残っている");
  assert.ok(byId.m4.hints[2].includes("12個以下"));
});

test("8×8：進み具合は、6×6 とは別に保存される", () => {
  const data = {};
  const st = { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
  const s6 = createMissionStore(st, MISSION_STORAGE_KEYS[6], MISSIONS);
  const s8 = createMissionStore(st, MISSION_STORAGE_KEYS[8], M8);
  s8.clear("m7", 0.8);
  assert.deepEqual(s6.load(), {});
  assert.equal(s8.load().m7.rate, 0.8);
});
