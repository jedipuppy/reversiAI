// AIを動かす Worker（module worker）。メインのページとは別のスレッドで動くので、
// 生徒のコードが無限ループになっても、ページは固まらない（メイン側が時間切れで止める）。
import { runAI, describeError } from "./ai-core.js";

self.onmessage = (e) => {
  const { id, req } = e.data;
  try {
    const r = runAI(req);
    self.postMessage({ id, ok: true, move: r.move, evals: r.evals });
  } catch (err) {
    self.postMessage({ id, ok: false, ...describeError(err, req.code) });
  }
};

// 読み込みが終わった合図。メイン側は、これを受け取ってから時間を計り始める。
self.postMessage({ type: "ready" });
