// ブラウザでの動作確認（tools/browser-check*.js）を、ヘッドレスの Chrome で、まとめて動かす。
//   使い方: node tools/browser-run.mjs [ページ=スクリプト ...]
//     例: node tools/browser-run.mjs index.html=browser-check.js index.html=browser-check-missions.js tournament.html=browser-check-tournament.js lab.html=browser-check-lab.js
//   何も渡さないと、上の4つを動かす。静的なサーバー（python -m http.server）を、空いているポートで起動する（キャッシュの問題が出ないように、毎回、新しいブラウザ）。
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { launch, sleep } from "./capture/cdp.mjs";

const jobs = process.argv.slice(2);
if (!jobs.length) jobs.push("index.html=browser-check.js", "index.html=browser-check-missions.js", "tournament.html=browser-check-tournament.js", "lab.html=browser-check-lab.js");

const port = 8800 + Math.floor(Math.random() * 100);
const server = spawn("python", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { stdio: "ignore" });
await sleep(1500);
let failedTotal = 0;
try {
  for (const job of jobs) {
    const [page, script] = job.split("=");
    const text = readFileSync(new URL(`./${script}`, import.meta.url), "utf8");
    const cdp = await launch({ width: 1360, height: 900, port: 9400 + Math.floor(Math.random() * 100) });
    try {
      await cdp.goto(`http://127.0.0.1:${port}/${page}`);
      await cdp.sleep(1500);
      const t0 = Date.now();
      let result = await cdp.js(text);
      if (result === undefined) {
        // ミッションの確認は、結果を window.__r に入れる
        for (let i = 0; i < 120 && !(await cdp.js("window.__r !== undefined")); i++) await cdp.sleep(1000);
        result = await cdp.js("window.__r");
      }
      const failed = result && (result.failed || Object.entries(result.checks || {}).filter(([, v]) => !v.ok).map(([k]) => k));
      const count = result && result.checks ? Object.keys(result.checks).length : "?";
      console.log(`${script.padEnd(30)} ${result && result.ok ? "OK" : "NG"}  ${count}項目  ${((Date.now() - t0) / 1000).toFixed(0)}秒${failed && failed.length ? "  失敗: " + JSON.stringify(failed) : ""}`);
      if (failed && failed.length) {
        failedTotal += failed.length;
        for (const k of failed) console.log("   ", k, JSON.stringify(result.checks[k]).slice(0, 300));
      }
    } catch (err) {
      failedTotal++;
      console.log(`${script.padEnd(30)} エラー: ${String(err.message).slice(0, 400)}`);
    } finally {
      await cdp.close();
    }
  }
} finally {
  server.kill();
}
process.exit(failedTotal ? 1 : 0);
