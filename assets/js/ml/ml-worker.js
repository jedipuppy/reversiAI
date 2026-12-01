// 機械学習のAI（MCTS・ネットワーク）を動かす Worker（module worker）。
// 生徒のコードは動かさない（ai-worker.js とは別）。通信の形は ai-worker.js と同じ：
//   受け取る { id, req: { kind: "ml", name: "MCTS400" | "NN1000d2", board（2次元）, turn, seed } }
//   返す     { id, ok: true, move: [x, y], evals: null } か、{ id, ok: false, kind, message }
// ネットワークのデータ（約240KB）は、ネットワークの名前が来たときに、はじめて読み込む。
import { mlChoose } from "./ml-players.js";
import { toFlat } from "../engine/legacy.js";

let models = null;
async function loadModels() {
  if (!models) models = (await import("../../models/nn-v1.js")).default;
  return models;
}

self.onmessage = async (e) => {
  const { id, req } = e.data;
  try {
    const name = String(req.name || "");
    const m = name.startsWith("NN") ? await loadModels() : null;
    const flat = toFlat(req.board);
    const idx = mlChoose(name, flat, req.turn, req.seed, m);
    if (idx < 0) {
      self.postMessage({ id, ok: false, kind: "exception", message: "そのAIは使えません: " + name });
      return;
    }
    self.postMessage({ id, ok: true, move: [Math.floor(idx / 6), idx % 6], evals: null });
  } catch (err) {
    self.postMessage({ id, ok: false, kind: "exception", message: String((err && err.message) || err) });
  }
};

self.postMessage({ type: "ready" });
