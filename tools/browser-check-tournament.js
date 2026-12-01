// 大会ページ（tournament.html）のブラウザでの動作確認。サーバー経由でページを開いた直後に、
// ブラウザのコンソール（または javascript_tool）で、この式全体を実行する。約25秒。
// 結果: { ok, failed, checks }
// 事前に、ブラウザのキャッシュを更新すること（fetch(url, { cache: "reload" }) か、ハードリロード）。
// EXPECTED_DIGEST は、node tools/tournament-digest.mjs の出力（Worker 経由と同一プロセスの結果が一致することの確認）。
(async () => {
  const EXPECTED_DIGEST = 2225858458;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const checks = {};
  const rec = (name, ok, detail) => { checks[name] = { ok: !!ok, detail }; };
  const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
  const waitDone = async (maxMs) => { const t0 = performance.now(); while (performance.now() - t0 < maxMs) { await sleep(100); if (!$("start").disabled) break; } return performance.now() - t0; };
  const RW = window.Worker;
  const w = { created: 0, terminated: 0 };
  window.Worker = class extends RW { constructor(...a) { super(...a); w.created++; } terminate() { w.terminated++; return super.terminate(); } };
  const share = await import("./assets/js/lesson/share.js");
  window.confirm = () => true;

  // 1) サンプルだけ（種777、4ラウンド）：80局、順位は強さの順、棋譜は同一プロセスの結果と一致、Worker は全部終了
  $("clear-entries").click();
  for (const n of ["AI1", "AI2", "AI3", "AI4", "AI5"]) { $("sample-" + n).checked = true; $("sample-" + n).dispatchEvent(new Event("change")); }
  $("s-seed").value = "777"; $("s-rounds").value = "4"; $("s-opening").value = "4"; $("s-limit").value = "1000";
  $("start").click(); await waitDone(60000);
  const rows = [...$("games").rows].slice(1).map((r) => [...r.cells]);
  const recs = {};
  rows.forEach((c) => { recs[c[0].textContent + "|" + c[1].textContent + "|" + c[2].textContent] = c[4].querySelector(".tn-code") ? c[4].querySelector(".tn-code").textContent : ""; });
  const keys = Object.keys(recs).sort();
  const order = [...$("standings").rows].slice(1).map((r) => r.cells[1].textContent);
  rec("samples-80-games", keys.length === 80, String(keys.length));
  rec("samples-strength-order", order.join(",") === ["AIサンプル5", "AIサンプル4", "AIサンプル3", "AIサンプル2", "AIサンプル1"].join(","), order.join(">"));
  rec("worker-path-equals-node", fnv(keys.map((k) => k + "=" + recs[k]).join("\n")) === EXPECTED_DIGEST, "digest " + fnv(keys.map((k) => k + "=" + recs[k]).join("\n")));
  rec("workers-all-terminated", w.created === 5 && w.terminated === 5, JSON.stringify(w));

  // 2) 無限ループのAI：時間切れが上限（4回）ちょうどで失格。追加の時間は、おおよそ「4回 × 制限時間」
  const loop = await share.buildShareUrl("let i = 0;\nwhile (true) { i++; }\n", location.origin + "/index.html");
  for (const n of ["AI3", "AI4", "AI5"]) { $("sample-" + n).checked = false; $("sample-" + n).dispatchEvent(new Event("change")); }
  $("links").value = "ループ " + loop; $("add-links").click(); await sleep(500);
  $("s-rounds").value = "3"; $("s-limit").value = "300"; $("s-timeouts").value = "4"; $("s-seed").value = "5";
  w.created = 0; w.terminated = 0;
  $("start").click(); const loopMs = await waitDone(60000);
  const loopRow = [...$("standings").rows].slice(1).find((r) => r.cells[1].textContent === "ループ");
  rec("loop-disqualified-at-limit", loopRow && loopRow.cells[7].textContent === "4" && /時間切れ/.test(loopRow.cells[10].textContent), loopRow ? loopRow.cells[7].textContent + " / " + loopRow.cells[10].textContent : "no row");
  rec("loop-costs-about-limit", loopMs < 4 * 300 * 3 + 3000, Math.round(loopMs) + " ms");
  rec("loop-workers-terminated", w.created === w.terminated, JSON.stringify(w));

  // 3) 途中で止める：制限時間（3秒）を待たずに止まる。完了したラウンドだけで集計、離れるときの警告、Worker は残らない
  for (const n of ["AI3", "AI4", "AI5"]) { $("sample-" + n).checked = true; $("sample-" + n).dispatchEvent(new Event("change")); }
  $("s-rounds").value = "50"; $("s-limit").value = "3000"; $("s-timeouts").value = "8"; $("s-seed").value = "9";
  w.created = 0; w.terminated = 0;
  $("start").click(); await sleep(1500);
  const t0 = performance.now(); $("stop").click();
  while (performance.now() - t0 < 5000 && $("start").disabled) await sleep(20);
  const stopMs = performance.now() - t0;
  rec("stop-is-fast", stopMs < 1000, Math.round(stopMs) + " ms");
  rec("stop-note", /止め|最初のラウンド|ラウンド/.test($("results-note").textContent), $("results-note").textContent.slice(0, 40));
  const ev = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(ev);
  rec("beforeunload-warns", ev.defaultPrevented, "");
  rec("stop-workers-terminated", w.created === w.terminated && w.created > 0, JSON.stringify(w));

  window.Worker = RW;
  const failed = Object.entries(checks).filter(([, v]) => !v.ok).map(([k]) => k);
  return { ok: failed.length === 0, failed, count: Object.keys(checks).length, details: failed.map((k) => [k, checks[k].detail]) };
})()
