// 大会ページ（tournament.html）のブラウザでの動作確認。サーバー経由でページを開いた直後に、
// ブラウザのコンソール（または javascript_tool）で、この式全体を実行する。約25秒。
// 結果: { ok, failed, checks }
// 事前に、ブラウザのキャッシュを更新すること（fetch(url, { cache: "reload" }) か、ハードリロード）。
// EXPECTED_DIGEST は、node tools/tournament-digest.mjs の出力（Worker 経由と同一プロセスの結果が一致することの確認）。
(async () => {
  const EXPECTED_DIGEST = 1895649693;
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
  const S = await import("./assets/js/engine/samples.js");
  const L = S.sampleLabel;
  // サンプルは6人。ここでは、はじめの5人（AI1〜AI5）で確かめる（AI6 は、時間がかかるので、はずす）
  { const a6 = $("sample-AI6"); rec("ai6-available", !!a6 && S.SAMPLE_NAMES.length === 6); a6.checked = false; a6.dispatchEvent(new Event("change")); }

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
  rec("samples-strength-order", order.join(",") === ["AI5", "AI4", "AI3", "AI2", "AI1"].map(L).join(","), order.join(">"));
  rec("worker-path-equals-node", fnv(keys.map((k) => k + "=" + recs[k]).join("\n")) === EXPECTED_DIGEST, "digest " + fnv(keys.map((k) => k + "=" + recs[k]).join("\n")));
  rec("workers-all-terminated", w.created === 5 && w.terminated === 5, JSON.stringify(w));

  // 2) 無限ループのAI：時間切れが上限（4回）ちょうどで失格。追加の時間は、おおよそ「4回 × 制限時間」
  const loop = await share.buildShareUrl("function chooseMove(game) {\n  let i = 0;\n  while (true) { i++; }\n}\n", location.origin + "/index.html");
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

  // 4) 失敗の理由が備考に出る／反則負けの設定／自分のAI／.js ファイル／書き出し・読み込み／×で別の人が消えない
  const template = (await (await fetch("assets/js/othello-AI.js")).text()).split(String.fromCharCode(13)).join("");
  const link = (name, code) => share.buildShareUrl(code, location.origin + "/index.html").then((u) => name + " " + u);
  const only = (names) => { for (const n of ["AI1", "AI2", "AI3", "AI4", "AI5", "AI6"]) { const c = $("sample-" + n); c.checked = names.includes(n); c.dispatchEvent(new Event("change")); } };
  const remarkOf = (name) => { const r = [...$("standings").rows].slice(1).find((x) => x.cells[1].textContent === name); return r ? r.cells[10].textContent : null; };
  $("clear-entries").click(); only(["AI1"]);
  $("links").value = await link("文法", "let a = [1, 2,, ;\n"); $("add-links").click(); await sleep(400);
  $("s-rounds").value = "2"; $("s-limit").value = "1000"; $("s-timeouts").value = "50"; $("s-failures").value = "9"; $("s-policy").value = "random"; $("s-seed").value = "4";
  $("start").click(); await waitDone(60000);
  rec("failure-reason-shown", /最後の失敗：.*文法/.test(remarkOf("文法") || ""), (remarkOf("文法") || "").slice(0, 60));
  $("s-policy").value = "forfeit"; $("s-failures").value = "30"; $("start").click(); await waitDone(60000);
  rec("forfeit-policy", /反則負け/.test(remarkOf("文法") || ""), (remarkOf("文法") || "").slice(0, 40));
  $("s-policy").value = "random";

  const KEY = "kaduo.reversiAI.v2.code";
  const hadMine = localStorage.getItem(KEY);
  localStorage.setItem(KEY, template);
  $("use-mine").dispatchEvent(new Event("change"));
  rec("mine-enabled", !$("use-mine").disabled, $("mine-note").textContent.slice(0, 20));
  $("use-mine").checked = true; $("use-mine").dispatchEvent(new Event("change")); $("mine-name").value = "ぼくのAI"; $("mine-name").dispatchEvent(new Event("input"));
  only(["AI1", "AI2"]); $("s-rounds").value = "1";
  $("start").click(); await waitDone(60000);
  const names4 = [...$("standings").rows].slice(1).map((r) => r.cells[1].textContent);
  rec("mine-participates", names4.includes("ぼくのAI"), names4.join(","));
  $("use-mine").checked = false; $("use-mine").dispatchEvent(new Event("change"));
  if (hadMine === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, hadMine);

  const countOf = () => Number(/（(\d+)人/.exec($("entry-count").textContent)[1]);
  $("clear-entries").click(); only(["AI1"]);
  // 古い書き方のファイルは、取り込まない（理由を出す）
  const oldStyle = "let movelist = MovelistFunc(board.copy(), turn);\nreturn_arr = [[0, 0], []];\n";
  const dtOld = new DataTransfer(); dtOld.items.add(new File([oldStyle], "古い君.js", { type: "text/javascript" }));
  $("add-files").files = dtOld.files; $("add-files").dispatchEvent(new Event("change")); await sleep(500);
  rec("old-style-refused", countOf() === 1 && /古い書き方/.test(document.body.innerText), String(countOf()));
  const dt = new DataTransfer(); dt.items.add(new File([template], "テスト君.js", { type: "text/javascript" }));
  $("add-files").files = dt.files; $("add-files").dispatchEvent(new Event("change")); await sleep(500);
  const listNames = () => [...document.querySelectorAll("#entry-list .tn-entry-name")].map((e) => e.textContent);
  rec("file-add", listNames().includes("テスト君") && countOf() === 2, listNames().join(","));
  const origCreate = URL.createObjectURL; let blob = null;
  URL.createObjectURL = (b) => { blob = b; return origCreate.call(URL, b); };
  $("export-entries").click(); await sleep(100); URL.createObjectURL = origCreate;
  const exported = blob ? JSON.parse(await blob.text()) : null;
  rec("export", exported && exported.entries.length === 1 && exported.entries[0].name === "テスト君", exported ? JSON.stringify(exported.entries.map((e) => e.name)) : "no blob");
  $("clear-entries").click();
  const dt2 = new DataTransfer(); dt2.items.add(new File([JSON.stringify(exported)], "e.json", { type: "application/json" }));
  $("import-entries").files = dt2.files; $("import-entries").dispatchEvent(new Event("change")); await sleep(500);
  rec("import", listNames().includes("テスト君") && countOf() === 2, listNames().join(","));
  $("clear-entries").click();
  $("links").value = [await link("同名", "let a=1;"), await link("同名", "let b=2;"), await link("他", "let c=3;")].join("\n"); $("add-links").click(); await sleep(500);
  const chip = [...document.querySelectorAll("#entry-list .tn-entry")].find((c) => c.querySelector(".tn-entry-name").textContent === "同名(2)");
  chip.querySelector("button").click();
  rec("delete-right-entry", ["同名", "他"].every((n) => listNames().includes(n)) && !listNames().includes("同名(2)"), listNames().join(","));

  // 5) 40人（サンプル5＋貼り付け35）で、2ラウンド
  $("clear-entries").click(); only(["AI1", "AI2", "AI3", "AI4", "AI5"]);
  let seed = 4242; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
  const lines = [];
  for (let k = 0; k < 35; k++) {
    const rows = [...Array(6)].map(() => "[" + [...Array(6)].map(() => Math.round(rnd() * 40 - 10)).join(", ") + "]").join(",\n    ");
    lines.push(await link("生徒" + (k + 1), template.replace(/const boardScore = \[[\s\S]*?\];/, "const boardScore = [\n    " + rows + "\n];")));
  }
  $("links").value = lines.join("\n"); $("add-links").click(); await sleep(1500);
  rec("forty-entries", countOf() === 40, $("entry-count").textContent);
  $("s-rounds").value = "2"; $("s-limit").value = "3000"; $("s-timeouts").value = "8"; $("s-failures").value = "30"; $("s-seed").value = "1";
  w.created = 0; w.terminated = 0;
  $("start").click(); const fortyMs = await waitDone(240000);
  const fortyRows = [...$("standings").rows].slice(1);
  const fortyFails = fortyRows.reduce((a, r) => a + Number(r.cells[7].textContent) + Number(r.cells[8].textContent) + Number(r.cells[9].textContent), 0);
  rec("forty-run", fortyRows.length === 40 && /2ラウンド（3120局）/.test($("results-note").textContent) && w.created === 40 && w.terminated === 40, Math.round(fortyMs / 1000) + "秒 / " + $("results-note").textContent.slice(0, 24) + " / 失敗 " + fortyFails + " / " + JSON.stringify(w));
  $("clear-entries").click();

  window.Worker = RW;
  const failed = Object.entries(checks).filter(([, v]) => !v.ok).map(([k]) => k);
  return { ok: failed.length === 0, failed, count: Object.keys(checks).length, details: failed.map((k) => [k, checks[k].detail]) };
})()
