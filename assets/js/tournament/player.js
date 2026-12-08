// 大会の参加者を、Worker につなぐ部品。1人に1つの Worker（ほかの参加者とは、変数も共有しない）。
// 審判（referee.js）が使う player の形：{ id, chooseMove({ board, turn, seed }) }
import { AIRunner } from "../ai-runner.js";
import { sizeOfBoard } from "../engine/engine.js";
import { t, withLang } from "../i18n.js";

// 手 [x, y] を、マス番号にする。範囲の外（x*6+y が別のマスに化ける値を含む）は -1。
export function moveToIdx(move, size = 6) {
  if (!Array.isArray(move) || move.length < 2) return -1;
  const [x, y] = move;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= size || y < 0 || y >= size) return -1;
  return x * size + y;
}

// 大会の終わりや中止のときに、Worker を本当に終了させるための Runner（cancel() は、待機中の Worker を残すので）
export class DisposableRunner extends AIRunner {
  dispose() {
    this._failAll({ ok: false, kind: "cancelled", message: t("中止しました") });
    this._kill();
  }
}

// 機械学習のAI（MCTS・ネットワーク）を動かす Worker（生徒のコードを動かす ai-worker.js とは別）
export const ML_WORKER_URL = new URL(withLang(new URL("../ml/ml-worker.js", import.meta.url)));
// ネットワーク（NN…）・辺のモデル（EG…、PS…）のときは、データを、Worker の準備のときに読み込ませる（?model=…）
export function mlWorkerUrl(name, size = 6) {
  const u = new URL(ML_WORKER_URL.href);
  const n = String(name);
  if (n.startsWith("NNL")) u.searchParams.set("model", size === 8 ? "nnl8" : "nnl"); // Lv.6の対局から学んだネット：8×8 用は nnl8
  else if (n.startsWith("NN")) u.searchParams.set("model", "nn");
  else if (n.startsWith("EG") || n.startsWith("PS")) u.searchParams.set("model", "edge");
  return u;
}

// entry = { id, name, kind: "sample" | "code" | "ml", sampleName?, mlName?, code? }
export function createWorkerPlayer(entry, { timeoutMs = 1000, makeRunner, size = 6 } = {}) {
  const make = makeRunner || ((t) => new DisposableRunner(entry.kind === "ml" ? { timeoutMs: t, workerUrl: mlWorkerUrl(entry.mlName, size) } : { timeoutMs: t }));
  const runner = make(timeoutMs);
  const player = {
    id: entry.id,
    lastMessage: "", // 直近の失敗の説明（画面に出す用）
    loadError: "", // Worker を読み込めなかったとき（AIの失敗ではない。大会全体を止める）
    async chooseMove({ board, turn, seed }) {
      const res = await runner.run({
        kind: entry.kind === "sample" ? "sample" : entry.kind === "ml" ? "ml" : "code",
        name: entry.kind === "ml" ? entry.mlName : entry.sampleName,
        code: entry.kind === "code" ? entry.code : undefined,
        board: Array.from(board),
        turn,
        seed,
      });
      if (!res.ok) {
        if (res.kind === "cancelled") return { ok: false, kind: "cancelled" };
        if (res.kind === "load") {
          player.loadError = res.message;
          return { ok: false, kind: "cancelled" };
        }
        player.lastMessage = res.message || "";
        // 文法エラー・実行時エラー・Worker の異常は、どれも「エラー」
        return { ok: false, kind: res.kind === "timeout" ? "timeout" : "error", message: res.message };
      }
      if (!res.move) {
        player.lastMessage = t("手が返ってきませんでした（chooseMove の最後で、手を return していますか？）");
        return { ok: false, kind: "error", message: player.lastMessage };
      }
      const idx = moveToIdx(res.move, sizeOfBoard(board)); // 盤の大きさは、盤の長さから（6×6 でも 8×8 でも）
      if (idx < 0) {
        player.lastMessage = t("手の座標が盤の外です（x={x}, y={y}）", { x: res.move[0], y: res.move[1] });
        return { ok: false, kind: "illegal", message: player.lastMessage };
      }
      return { ok: true, idx };
    },
    // 実行中の依頼を取り消す（停止ボタン用。制限時間いっぱい待たされないように）
    abort() {
      runner.cancel();
    },
    // Worker を終了させる
    dispose() {
      if (runner.dispose) runner.dispose();
      else runner.cancel();
    },
    runner,
  };
  return player;
}
