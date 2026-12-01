// Worker を使ってAIを動かす（メイン側）。
//   - 1手ごとの制限時間を過ぎたら、Worker を止めて作り直す（無限ループ対策）。
//   - 制限時間を計り始めるのは、Worker の読み込みが終わってから。読み込みの失敗と、AIが遅いことは別のエラーにする。

// 1手の制限時間（ミリ秒）。Node（開発用のPC）でのサンプルAIの最悪の1手は約70msだった。
// 授業で使う端末（Chromebook など）ではまだ測っていないので、余裕を見て 3 秒にしてある。
export const AI_TIME_LIMIT_MS = 3000;
// Worker の読み込みを待つ時間。学校のネットワークが遅い場合のために長めにしてある。
export const WORKER_LOAD_LIMIT_MS = 20000;

export class AIRunner {
  constructor({ timeoutMs = AI_TIME_LIMIT_MS, workerUrl = new URL("./ai-worker.js", import.meta.url) } = {}) {
    this.timeoutMs = timeoutMs;
    this.workerUrl = workerUrl;
    this.worker = null;
    this.ready = null; // Worker が使える状態になったら解決する Promise
    this.pending = new Map(); // id -> { resolve, timer }
    this.seq = 0;
  }

  _spawn() {
    const worker = new Worker(this.workerUrl, { type: "module" });
    this.worker = worker;
    this.ready = new Promise((resolve, reject) => {
      const loadTimer = setTimeout(() => reject(new Error("読み込みに時間がかかりすぎています")), WORKER_LOAD_LIMIT_MS);
      let isReady = false;
      worker.onmessage = (e) => {
        const d = e.data;
        if (d && d.type === "ready") {
          isReady = true;
          clearTimeout(loadTimer);
          resolve();
          return;
        }
        const p = this.pending.get(d.id);
        if (!p) return;
        clearTimeout(p.timer);
        this.pending.delete(d.id);
        p.resolve(d);
      };
      worker.onerror = (e) => {
        if (e && e.preventDefault) e.preventDefault();
        const message = (e && e.message) || "Worker でエラーが起きました";
        if (!isReady) {
          clearTimeout(loadTimer);
          reject(new Error(message));
        } else {
          this._failAll({ ok: false, kind: "crash", message });
        }
      };
      worker.onmessageerror = () => this._failAll({ ok: false, kind: "crash", message: "結果を受け取れませんでした" });
    });
    // 失敗しても「処理されていない Promise のエラー」にならないように
    this.ready.catch(() => {});
  }

  _kill() {
    if (this.worker) this.worker.terminate();
    this.worker = null;
    this.ready = null;
  }

  _failAll(result) {
    const entries = [...this.pending.values()];
    this.pending.clear();
    for (const p of entries) {
      clearTimeout(p.timer);
      p.resolve(result);
    }
  }

  // 動いている計算をすべてやめる。待っていた呼び出しには { ok: false, kind: "cancelled" } が返る。
  cancel() {
    this._failAll({ ok: false, kind: "cancelled", message: "中止しました" });
    this._kill();
  }

  // req = { kind: "sample" | "code", name?, code?, board, turn, seed }
  // 戻り値 = { ok: true, move, evals } か、{ ok: false, kind: "timeout" | "syntax" | "exception" | "load" | "crash" | "cancelled", message, line? }
  async run(req) {
    try {
      if (!this.worker) this._spawn();
      await this.ready;
    } catch (err) {
      this._kill();
      return {
        ok: false,
        kind: "load",
        message:
          "AIを動かす部品（Worker）を読み込めませんでした。ファイルを直接開いている場合は、サーバー経由（http://）で開いてください。" +
          `（${err && err.message ? err.message : err}）`,
      };
    }
    const worker = this.worker;
    if (!worker) return { ok: false, kind: "cancelled", message: "中止しました" };
    const id = ++this.seq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        // 時間切れ：この Worker は止めて、次の呼び出しで新しく作る
        this.pending.delete(id);
        this._failAll({ ok: false, kind: "cancelled", message: "中止しました" });
        this._kill();
        resolve({
          ok: false,
          kind: "timeout",
          message: `${this.timeoutMs / 1000} 秒以内に手を決められませんでした（同じところをずっと繰り返していませんか？）。`,
        });
      }, this.timeoutMs);
      this.pending.set(id, { resolve, timer });
      worker.postMessage({ id, req });
    });
  }
}
