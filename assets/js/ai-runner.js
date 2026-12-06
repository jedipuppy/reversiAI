// Worker を使ってAIを動かす（メイン側）。
//   - 1手ごとの制限時間を過ぎたら、Worker を止めて作り直す（無限ループ対策）。
//   - 制限時間を計り始めるのは、Worker の読み込みが終わってから。読み込みの失敗と、AIが遅いことは別のエラーにする。
//   - cancel() は、計算中（または読み込み中）の処理だけを止める。何もしていない Worker は、そのまま残す。

import { t, SP, withLang } from "./i18n.js";

// 1手の制限時間（ミリ秒）。Node（開発用のPC）でのサンプルAIの最悪の1手は約70msだった。
// 授業で使う端末（Chromebook など）ではまだ測っていないので、余裕を見て 3 秒にしてある。
export const AI_TIME_LIMIT_MS = 3000;
// Worker の読み込みを待つ時間。学校のネットワークが遅い場合のために長めにしてある。
export const WORKER_LOAD_LIMIT_MS = 20000;

const CANCELLED = { ok: false, kind: "cancelled", message: t("中止しました") };

export class AIRunner {
  constructor({ timeoutMs = AI_TIME_LIMIT_MS, workerUrl = withLang(new URL("./ai-worker.js", import.meta.url)) } = {}) {
    this.timeoutMs = timeoutMs;
    this.workerUrl = workerUrl;
    this.worker = null;
    this.isReady = false;
    this.ready = null; // Worker が使える状態になったら解決する Promise
    this._startup = null; // 読み込み中だけ { reject, timer }
    this.pending = new Map(); // id -> { resolve, timer }
    this.seq = 0;
  }

  _spawn() {
    const worker = new Worker(this.workerUrl, { type: "module" });
    this.worker = worker;
    this.isReady = false;
    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._startup = null;
        reject(new Error(t("読み込みに時間がかかりすぎています")));
      }, WORKER_LOAD_LIMIT_MS);
      this._startup = { reject, timer };
      worker.onmessage = (e) => {
        const d = e.data;
        if (d && d.type === "ready") {
          clearTimeout(timer);
          this._startup = null;
          this.isReady = true;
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
        const message = (e && e.message) || t("Worker でエラーが起きました");
        if (!this.isReady) {
          clearTimeout(timer);
          this._startup = null;
          reject(new Error(message));
        } else {
          this._failAll({ ok: false, kind: "crash", message });
        }
      };
      worker.onmessageerror = () => this._failAll({ ok: false, kind: "crash", message: t("結果を受け取れませんでした") });
    });
    // 失敗しても「処理されていない Promise のエラー」にならないように
    this.ready.catch(() => {});
  }

  // Worker を止める。読み込み中なら、その待ちをキャンセルとして終わらせ、タイマーも消す。
  _kill() {
    if (this._startup) {
      clearTimeout(this._startup.timer);
      const err = new Error("cancelled");
      err.cancelled = true;
      this._startup.reject(err);
      this._startup = null;
    }
    if (this.worker) this.worker.terminate();
    this.worker = null;
    this.isReady = false;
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

  // 動いている計算（と読み込み中の待ち）をやめる。待っていた呼び出しには { ok: false, kind: "cancelled" } が返る。
  // 何もしていない、読み込み済みの Worker は残す（毎回作り直すと、モジュールの読み込みをやり直すことになる）。
  cancel() {
    if (this.worker && this.isReady && this.pending.size === 0) return;
    this._failAll(CANCELLED);
    this._kill();
  }

  // req = { kind: "sample" | "code", name?, code?, board, turn, seed }
  // 戻り値 = { ok: true, move: [row, col], scores } か、{ ok: false, kind: "timeout" | "syntax" | "exception" | "load" | "crash" | "cancelled", message, line? }
  async run(req) {
    let worker;
    try {
      if (!this.worker) this._spawn();
      worker = this.worker;
      await this.ready;
    } catch (err) {
      if (err && err.cancelled) return CANCELLED;
      // 自分が待っていた Worker だけを止める（そのあとに作られた別の Worker は止めない）
      if (this.worker === worker) this._kill();
      return {
        ok: false,
        kind: "load",
        message:
          t("AIを動かす部品（Worker）を読み込めませんでした。ファイルを直接開いている場合は、サーバー経由（http://）で開いてください。") +
          SP +
          t("（{detail}）", { detail: err && err.message ? err.message : err }),
      };
    }
    if (this.worker !== worker) return CANCELLED; // 待っている間に、キャンセルされた
    const id = ++this.seq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        // 時間切れ：この Worker は止めて、次の呼び出しで新しく作る
        this.pending.delete(id);
        this._failAll(CANCELLED);
        this._kill();
        resolve({
          ok: false,
          kind: "timeout",
          message: t("{sec} 秒以内に手を決められませんでした（同じところをずっと繰り返していませんか？）。", { sec: this.timeoutMs / 1000 }),
        });
      }, this.timeoutMs);
      this.pending.set(id, { resolve, timer });
      worker.postMessage({ id, req });
    });
  }
}
