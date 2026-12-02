// 研究室の Worker：評価表の進化を、画面とは別のスレッドで動かす。
// 対局は、この Worker の中で、そのまま（postMessage を通さずに）行う。
//   受け取る  { type: "start", config } | { type: "cancel" } | { type: "match", theta, opponent, games, seed } | { type: "edge-train", iterations, seed, kind }
//   返す      { type: "ready" } | { type: "gen", entry } | { type: "done", theta, cancelled } | { type: "match", opponent, rate, games } | { type: "error", message }
import { evolve, scoreAgainst } from "./evolve.js";
import { tablePlayer, samplePlayer, randomPlayer } from "./ml-players.js";
import { hash32 } from "../tournament/schedule.js";
import { trainSelfPlay, edgeLearner } from "./td-train.js";

let cancelled = false;
let running = false;
const opponentOf = (name) => ({ id: name, make: () => (name === "random" ? randomPlayer : samplePlayer(name)) });
const tick = () => new Promise((r) => setTimeout(r, 0)); // 「中止」のメッセージを受け取れるように、世代ごとに、一度あける

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "cancel") {
      cancelled = true;
    } else if (m.type === "start") {
      if (running) return;
      running = true;
      cancelled = false;
      const c = m.config;
      const r = await evolve({
        seed: c.seed, generations: c.generations, lambda: c.lambda, init: c.init, games: c.games, evalGames: c.evalGames,
        makePlayer: (t) => tablePlayer(t), train: c.train.map(opponentOf), heldOut: c.heldOut.map(opponentOf),
        onGen: async (entry) => {
          self.postMessage({ type: "gen", entry });
          await tick();
        },
        isCancelled: () => cancelled,
      });
      running = false;
      self.postMessage({ type: "done", theta: r.theta, cancelled });
    } else if (m.type === "edge-train") {
      // 辺のパターンの学習（画面で見ながら）。5回ごとに、そのときのモデルを送る
      if (running) return;
      running = true;
      cancelled = false;
      const checkpoints = [];
      for (let i = 5; i <= m.iterations; i += 5) checkpoints.push(i);
      await trainSelfPlay({
        seed: m.seed, iterations: m.iterations, checkpoints, learner: edgeLearner(m.kind || "edge"),
        gamesPerIter: 100, stepsPerIter: 60, batch: 256, bufferMax: 200000, lr0: 0.02, lr1: 0.004, exactEmpties: 8, playDepth: 1,
        onCheckpoint: (iter, model) => self.postMessage({ type: "edge-model", iter, model }),
        onIter: async (s) => {
          self.postMessage({ type: "edge-iter", iter: s.iter, games: s.games });
          await tick();
        },
        isCancelled: () => cancelled,
      });
      running = false;
      self.postMessage({ type: "edge-done", cancelled });
    } else if (m.type === "match") {
      if (running) return;
      const rate = await scoreAgainst({ makePlayer: (t) => tablePlayer(t), theta: m.theta, opponents: [opponentOf(m.opponent)], games: m.games, genSeed: hash32(m.seed, 31337) });
      self.postMessage({ type: "match", opponent: m.opponent, rate, games: m.games });
    }
  } catch (err) {
    running = false;
    self.postMessage({ type: "error", message: String((err && err.message) || err) });
  }
};

self.postMessage({ type: "ready" });
