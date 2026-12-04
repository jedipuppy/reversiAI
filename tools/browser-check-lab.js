// 研究室（lab.html）と、大会ページの機械学習のAIの、ブラウザでの動作確認。
// サーバー経由でページを開いた直後に、javascript_tool で、この式全体を実行する（lab.html でも tournament.html でも）。約20秒。
// 結果: { ok, failed, checks }
// 事前に、ブラウザのキャッシュを更新すること（fetch(url, { cache: "reload" }) か、ハードリロード）。
(async () => {
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const checks = {};
  const rec = (name, ok, detail) => { checks[name] = { ok: !!ok, detail }; };
  const errors = [];
  window.addEventListener("error", (e) => errors.push(String(e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
  const RW = window.Worker;
  const w = { created: 0, terminated: 0, urls: [] };
  window.Worker = class extends RW { constructor(...a) { super(...a); w.created++; w.urls.push(String(a[0])); } terminate() { w.terminated++; return super.terminate(); } };

  if (location.pathname.endsWith("lab.html")) {
    const waitIdle = async (ms) => { const t0 = performance.now(); await sleep(300); while (performance.now() - t0 < ms && $("lab-stop").disabled === false) await sleep(100); };
    // 1) 成績表
    rec("report-table", document.querySelectorAll("#nn-table tr").length === 19 && document.querySelectorAll("#edge-table tr").length === 13, document.querySelectorAll("#nn-table tr").length + " / " + document.querySelectorAll("#edge-table tr").length);
    // 辺のパターン：同梱の結果が出る。スライダーで変わる。ここで学習すると、結果が変わる（約10秒）
    const egRows = () => document.querySelectorAll("#eg-best .eg-row").length;
    rec("edge-bundled-shown", egRows() === 8 && document.querySelectorAll("#eg-worst .eg-row").length === 8 && /学習300回/.test($("eg-label").textContent), $("eg-label").textContent);
    $("eg-slider").value = "0"; $("eg-slider").dispatchEvent(new Event("input"));
    rec("edge-slider-before-training", /学習前/.test($("eg-label").textContent) && egRows() === 0, $("eg-label").textContent + " rows " + egRows());
    $("eg-train").click();
    for (let i = 0; i < 240 && !/できました/.test($("eg-status").textContent); i++) await sleep(250);
    rec("edge-live-training", /できました/.test($("eg-status").textContent) && egRows() > 0 && /学習中（60回）/.test($("eg-label").textContent), $("eg-status").textContent + " / " + $("eg-label").textContent);
    rec("edge-buttons-reset", !$("eg-train").disabled && $("eg-stop").disabled && !$("eg-slider").disabled);
    // 2) 訓練と確認が重なると、始められない
    const trainAI3 = [...$("train-list").querySelectorAll("input")].find((i) => i.value === "AI3");
    trainAI3.checked = true; trainAI3.dispatchEvent(new Event("change"));
    rec("overlap-blocks-start", $("lab-start").disabled && !$("lab-warn").hidden, $("lab-warn").textContent);
    trainAI3.checked = false; trainAI3.dispatchEvent(new Event("change"));
    rec("overlap-cleared", !$("lab-start").disabled && $("lab-warn").hidden);
    // 3) 既定の設定で、最後まで動く（同じ種：2回で、同じコード）
    $("lab-seed").value = "1";
    const runOnce = async () => { $("lab-start").click(); await waitIdle(60000); return { status: $("lab-status").textContent, code: $("lab-code").value, cells: document.querySelectorAll("#lab-heat div").length, lines: document.querySelectorAll("#lab-chart polyline").length, max: $("lab-slider").max, href: $("lab-open").href, openDisabled: $("lab-open").classList.contains("disabled") }; };
    const t0 = performance.now();
    const a = await runOnce();
    const secs = (performance.now() - t0) / 1000;
    rec("evolve-finishes", a.status === "できました。" && a.cells === 36 && a.lines === 2 && a.max === "40", JSON.stringify({ status: a.status, cells: a.cells, lines: a.lines, max: a.max, secs }));
    rec("open-link-ready", !a.openDisabled && a.href.includes("#ai="), a.href.slice(0, 60));
    rec("code-has-numbers", /const flipFactor = -?\d/.test(a.code) && /const boardScore = \[/.test(a.code));
    const b = await runOnce();
    rec("same-seed-same-result", a.code === b.code && a.code.length > 100);
    // 4) 止める：途中で止まり、そこまでのAIを使える
    $("lab-gens").value = "200";
    $("lab-start").click(); await sleep(700); $("lab-stop").click(); await waitIdle(20000);
    const mid = Number($("lab-slider").max);
    rec("stop-works", /^止めました/.test($("lab-status").textContent) && mid > 0 && mid < 200 && !$("lab-open").classList.contains("disabled"), `${$("lab-status").textContent} gens=${mid}`);
    // 4b) 読みの深いサンプル（AI4）が訓練の相手にいると、遅いという注意が出る（始めることはできる）
    const t4 = [...$("train-list").querySelectorAll("input")].find((i) => i.value === "AI4");
    t4.checked = true; t4.dispatchEvent(new Event("change"));
    rec("slow-opponent-note", !$("lab-warn").hidden && /10秒ほど.*1分ほど/.test($("lab-warn").textContent) && !$("lab-start").disabled, $("lab-warn").textContent.slice(0, 30));
    t4.checked = false; t4.dispatchEvent(new Event("change"));
    // 4c) 種を変えると、別のAIになる
    $("lab-seed").value = "2"; $("lab-gens").value = "10";
    const c = await runOnce();
    $("lab-seed").value = "1";
    const d = await runOnce();
    rec("seed-changes-result", c.code !== d.code && c.code.length > 100, "");
    // 5) 対戦
    $("lab-opp").value = "AI1"; $("lab-match").click();
    for (let i = 0; i < 150 && $("lab-match").disabled; i++) await sleep(100);
    rec("match-runs", /Lv\.1 .+ との20局：得点の割合 [01]\.\d\d/.test($("lab-match-msg").textContent), $("lab-match-msg").textContent);
    rec("workers-created-and-terminated", w.created >= 3 && w.terminated >= 2, JSON.stringify(w));
  } else if (location.pathname.endsWith("tournament.html")) {
    const waitDone = async (ms) => { const t0 = performance.now(); await sleep(300); while (performance.now() - t0 < ms) { await sleep(100); if (!$("start").disabled) break; } };
    window.confirm = () => true;
    $("clear-entries").click();
    for (const n of ["AI1", "AI2", "AI3", "AI4", "AI5", "AI6"]) { $("sample-" + n).checked = false; $("sample-" + n).dispatchEvent(new Event("change")); }
    $("sample-AI1").checked = true; $("sample-AI1").dispatchEvent(new Event("change"));
    for (const n of ["MCTS100", "MCTS1600", "NN100d2", "NN600d2", "NNL6", "EG300d2"]) { $("ml-" + n).checked = true; $("ml-" + n).dispatchEvent(new Event("change")); }
    rec("ml-entries-listed", $("entry-list").textContent.includes("機械学習") && document.querySelectorAll("#entry-list .tn-entry").length === 7, $("entry-list").textContent);
    $("s-seed").value = "5"; $("s-rounds").value = "2"; $("s-limit").value = "3000";
    const t0 = performance.now();
    $("start").click(); await waitDone(120000);
    const secs = (performance.now() - t0) / 1000;
    const text = document.body.innerText;
    rec("tournament-finishes", !$("start").disabled && /MCTS（1600回）/.test(text) && /NN（学習600回）/.test(text) && /NN（Lv.6の対局から学習・6手読み）/.test(text), `secs=${secs}`);
    const noFail = !/失格|タイムアウト|エラー/.test($("games") ? $("games").innerText : "");
    rec("no-failures", noFail);
    rec("workers-all-terminated", w.created > 0 && w.created === w.terminated, JSON.stringify(w));
    rec("nn-worker-preloads", w.urls.some((u) => u.includes("ml-worker.js?model=nn&") || u.endsWith("ml-worker.js?model=nn")) && w.urls.some((u) => u.includes("ml-worker.js?model=nnl")) && w.urls.some((u) => u.includes("ml-worker.js?model=edge")) && w.urls.some((u) => u.includes("ml-worker.js") && !u.includes("model=")), JSON.stringify(w.urls.map((u) => u.split("/").pop())));
    for (const n of ["MCTS100", "MCTS1600", "NN100d2", "NN600d2", "NNL6", "EG300d2"]) { $("ml-" + n).checked = false; $("ml-" + n).dispatchEvent(new Event("change")); }
  }
  rec("no-page-errors", errors.length === 0, errors.join(" | "));
  const failed = Object.entries(checks).filter(([, c]) => !c.ok).map(([k]) => k);
  return { ok: failed.length === 0, failed, checks };
})()
