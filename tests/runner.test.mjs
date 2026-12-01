// AIRunner の動き（Worker のかわりに、テスト用の偽物を使う）。
import test from "node:test";
import assert from "node:assert/strict";

class FakeWorker {
  static instances = [];
  constructor(url, opts) {
    this.url = url;
    this.opts = opts;
    this.terminated = false;
    this.sent = [];
    this.autoReply = true;
    FakeWorker.instances.push(this);
  }
  terminate() {
    this.terminated = true;
  }
  postMessage(m) {
    this.sent.push(m);
    if (this.autoReply && !this.terminated) {
      queueMicrotask(() => this.onmessage({ data: { id: m.id, ok: true, move: [1, 2], evals: [7] } }));
    }
  }
  becomeReady() {
    this.onmessage({ data: { type: "ready" } });
  }
}
globalThis.Worker = FakeWorker;

const { AIRunner } = await import("../assets/js/ai-runner.js");
const req = { kind: "sample", name: "AI1", board: [], turn: 1, seed: 1 };
const tick = () => new Promise((r) => setTimeout(r, 5));
const fresh = () => {
  FakeWorker.instances.length = 0;
  return new AIRunner({ timeoutMs: 40 });
};

test("普通に動く：Worker は1つだけ作られ、結果が返る", async () => {
  const r = fresh();
  const p = r.run(req);
  await tick();
  FakeWorker.instances[0].becomeReady();
  const res = await p;
  assert.deepEqual(res, { id: 1, ok: true, move: [1, 2], evals: [7] });
  assert.equal(FakeWorker.instances.length, 1);
  assert.equal(FakeWorker.instances[0].opts.type, "module");
});

test("何も計算していない（読み込み済みの）Worker は、cancel() で作り直さない", async () => {
  const r = fresh();
  const p = r.run(req);
  await tick();
  FakeWorker.instances[0].becomeReady();
  await p;
  r.cancel(); // 人間が打つたびに呼ばれる
  r.cancel();
  const p2 = r.run(req);
  await p2;
  assert.equal(FakeWorker.instances.length, 1, "Worker が増えている");
  assert.equal(FakeWorker.instances[0].terminated, false);
});

test("読み込み中に cancel() すると、待っていた呼び出しはすぐ cancelled になり、20秒のタイマーは残らない", async () => {
  const r = fresh();
  const p = r.run(req);
  await tick();
  assert.ok(r._startup, "読み込み中のはず");
  r.cancel();
  assert.equal(r._startup, null, "読み込みのタイマーが残っている");
  const res = await p;
  assert.equal(res.kind, "cancelled");
  assert.equal(FakeWorker.instances[0].terminated, true);
});

test("解析を続けて2回押した場合（cancel して、すぐ run）：古い呼び出しが、あとから別の Worker を壊さない", async () => {
  const r = fresh();
  const p1 = r.run(req);
  await tick();
  r.cancel();
  const p2 = r.run(req);
  await tick();
  assert.equal(FakeWorker.instances.length, 2);
  const [a, b] = FakeWorker.instances;
  // 古い Worker のほうで、あとからエラーが起きても、新しい Worker には影響しない
  if (a.onerror) a.onerror({ message: "late error", preventDefault() {} });
  b.becomeReady();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.kind, "cancelled");
  assert.equal(r2.ok, true);
  assert.equal(b.terminated, false);
});

test("読み込みの失敗は、『読み込めなかった』と区別して返し、cancelled にはしない", async () => {
  const r = fresh();
  const p = r.run(req);
  await tick();
  FakeWorker.instances[0].onerror({ message: "boom", preventDefault() {} });
  const res = await p;
  assert.equal(res.kind, "load");
  assert.match(res.message, /boom/);
  assert.equal(FakeWorker.instances[0].terminated, true);
});

test("時間切れ：制限時間は、読み込み完了から計る。切れたら Worker を止め、次の呼び出しで新しく作る", async () => {
  const r = fresh();
  const p = r.run(req);
  // 読み込みに、制限時間（40ms）より長くかかっても、時間切れにはならない
  await new Promise((res) => setTimeout(res, 80));
  const w = FakeWorker.instances[0];
  w.autoReply = false; // 返事をしない（無限ループのつもり）
  w.becomeReady();
  const res = await p;
  assert.equal(res.kind, "timeout");
  assert.equal(w.terminated, true);
  const p2 = r.run(req);
  await tick();
  assert.equal(FakeWorker.instances.length, 2);
  FakeWorker.instances[1].becomeReady();
  assert.equal((await p2).ok, true);
});

test("計算中の cancel()：待っていた呼び出しは cancelled、Worker は止まる", async () => {
  const r = fresh();
  const p0 = r.run(req);
  await tick();
  const w = FakeWorker.instances[0];
  w.becomeReady();
  await p0;
  w.autoReply = false;
  const p = r.run(req);
  await tick();
  r.cancel();
  assert.equal((await p).kind, "cancelled");
  assert.equal(w.terminated, true);
});
