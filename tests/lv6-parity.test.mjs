// めいじん（AI6）：コードの evaluate と、評価の数字を求める道具（tools/lv6/）の材料が、同じ評価を出すこと（6×6 と 8×8）。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

for (const size of [6, 8]) {
  test(`めいじん（${size}×${size}）：コードの評価 = 評価の数字 × tools/lv6 の材料（ランダムな局面で一致。すべての段階を確かめる）`, () => {
    const out = execFileSync(process.execPath, [fileURLToPath(new URL("./lv6-parity-driver.mjs", import.meta.url))], {
      env: { ...process.env, LV6_SIZE: String(size) },
      encoding: "utf8",
    });
    const r = JSON.parse(out.trim().split("\n").pop());
    assert.equal(r.size, size);
    assert.equal(r.weightPhases, r.nPhases, "評価の数字の段階の数が、lv6-config.js と違う");
    assert.deepEqual(r.phases, Array.from({ length: r.nPhases }, (_, i) => i), "すべての段階の局面を確かめられていない");
    assert.ok(r.maxDiff < 1e-6, `評価がずれている（最大 ${r.maxDiff}）`);
  });
}
