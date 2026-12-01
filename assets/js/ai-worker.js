// AIを動かす Worker（module worker）。メインのページとは別のスレッドで動くので、
// 生徒のコードが無限ループになっても、ページは固まらない（メイン側が時間切れで止める）。
import { runAI, describeError, solvePosition } from "./ai-core.js";

// 生徒のコードから、通信や保存に使える道具を、できるだけ取り除く（共有リンクで、他人のコードが届くことがあるため）。
// ただし、これは「砂場（サンドボックス）」ではない：動的な import() など、塞げない経路が残る。
// 入れておく意味は、うっかり・いたずら程度の通信を防ぐことと、AIが通信に頼らないようにすること。
for (const name of [
  "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "BroadcastChannel", "indexedDB", "caches",
  "importScripts", "Worker", "SharedWorker", "WebTransport", "Request", "Response", "Headers",
]) {
  try {
    Object.defineProperty(self, name, { value: undefined, configurable: true, writable: true });
  } catch (e) {
    // 取り除けないものは、そのまま
  }
}
try {
  if (self.navigator && "sendBeacon" in self.navigator) Object.defineProperty(self.navigator, "sendBeacon", { value: undefined, configurable: true });
} catch (e) {
  // そのまま
}

self.onmessage = (e) => {
  const { id, req } = e.data;
  try {
    if (req.kind === "solve") {
      self.postMessage({ id, ok: true, value: solvePosition(req) });
      return;
    }
    const r = runAI(req);
    self.postMessage({ id, ok: true, move: r.move, scores: r.scores });
  } catch (err) {
    self.postMessage({ id, ok: false, ...describeError(err, req.code) });
  }
};

// 読み込みが終わった合図。メイン側は、これを受け取ってから時間を計り始める。
self.postMessage({ type: "ready" });
