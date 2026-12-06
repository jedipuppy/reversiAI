// 機械学習のAI（MCTS・ネットワーク・辺のモデル）を動かす Worker（module worker）。
// 生徒のコードは動かさない（ai-worker.js とは別）。通信の形は ai-worker.js と同じ：
//   受け取る { id, req: { kind: "ml", name: "MCTS400" | "NN600d2" | "EG300d2", board（長さ36 か 64）, turn, seed } }
//   返す     { id, ok: true, move: [row, col], scores: null } か、{ id, ok: false, kind, message }
// ネットワークのデータ（約520KB）・辺のモデルのデータ（約40KB）は、その名前が来たときに、はじめて読み込む。
import { mlChoose } from "./ml-players.js";
import { t } from "../i18n.js";


const models = {}; // { checkpoints（自己対戦のネットワーク）, distilled・distilled8（強いAIの対局から学んだネットワーク。6×6・8×8）, edge（辺のモデル）}
const isDistilled = (name) => name.startsWith("NNL");
const isNet = (name) => name.startsWith("NN") && !isDistilled(name);
const isEdge = (name) => name.startsWith("EG") || name.startsWith("PS");
async function loadModels(name, size = 6) {
  if (isNet(name) && !models.checkpoints) models.checkpoints = (await import("../../models/nn-v2.js")).default.checkpoints;
  if (isDistilled(name) && size === 6 && !models.distilled) models.distilled = (await import("../../models/nn-v3.js")).default.net;
  if (isDistilled(name) && size === 8 && !models.distilled8) models.distilled8 = (await import("../../models/nn-8-v1.js")).default.net;
  if (isEdge(name) && !models.edge) models.edge = (await import("../../models/edge-v1.js")).default.models;
  return models;
}

self.onmessage = async (e) => {
  const { id, req } = e.data;
  try {
    const name = String(req.name || "");
    const flat = Int8Array.from(req.board);
    const m = await loadModels(name, flat.length === 64 ? 8 : 6); // 盤の大きさは、盤の長さ（36 か 64）で決まる

    const idx = mlChoose(name, flat, req.turn, req.seed, m);
    if (idx < 0) {
      self.postMessage({ id, ok: false, kind: "exception", message: t("そのAIは使えません: {name}", { name }) });
      return;
    }
    const size = flat.length === 64 ? 8 : 6;
    self.postMessage({ id, ok: true, move: [Math.floor(idx / size), idx % size], scores: null });
  } catch (err) {
    self.postMessage({ id, ok: false, kind: "exception", message: String((err && err.message) || err) });
  }
};

// ネットワークを使うときは、データ（約520KB）を、読み込んでから「準備できた」を知らせる（最初の1手の制限時間に、読み込みが入らないように）。
// ネットワーク・辺のモデルを使う Worker は、URL に「?model=nn」「?model=nnl」「?model=nnl8」（8×8）「?model=edge」が付く（player.js の mlWorkerUrl）。
(async () => {
  try {
    const preload = new URL(self.location.href).searchParams.get("model");
    if (preload === "nn") await loadModels("NN");
    if (preload === "nnl") await loadModels("NNL");
    if (preload === "nnl8") await loadModels("NNL", 8);
    if (preload === "edge") await loadModels("EG");
  } catch (err) {
    // 読み込めなかったときは、最初の依頼のときに、エラーとして返る
  }
  self.postMessage({ type: "ready" });
})();
