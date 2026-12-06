// 主ページのミッション（lesson/missions-panel.js）の、ブラウザでの動作確認。
// サーバー経由で index.html を開いた直後に、javascript_tool で、この式全体を実行する。約30秒。
// 結果は window.__r に入る（呼び出しが長いと、ツールの待ち時間を超えるので、そこを読む）。
// 事前に、ブラウザのキャッシュを更新すること（fetch(url, { cache: "reload" }) か、ハードリロード）。
// 注意：この確認は、このブラウザに保存されている「自分のAI」のコードを、書き換えます。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const checks = {};
  const rec = (name, ok, detail) => { checks[name] = { ok: !!ok, detail }; };
  const errors = [];
  window.addEventListener("error", (e) => errors.push(String(e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
  window.confirm = () => true;
  const RW = window.Worker;
  const w = { created: 0, terminated: 0 };
  window.Worker = class extends RW { constructor(...a) { super(...a); w.created++; } terminate() { w.terminated++; return super.terminate(); } };

  const root = document.getElementById("missions");
  const cm = document.querySelector(".CodeMirror").CodeMirror;
  const card = (n) => root.querySelectorAll(".ms-card")[n - 1];
  const btn = (n, re) => [...card(n).querySelectorAll("button")].find((b) => re.test(b.textContent));
  const result = (n) => card(n).querySelector(".ms-result").textContent;
  const waitResult = async (n, re, ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { await sleep(150); if (re.test(result(n))) break; } return performance.now() - t0; };
  const summary = () => root.querySelector("summary").textContent;

  rec("panel-has-7-cards", !!root && root.querySelectorAll(".ms-card").length === 7);
  // 最初に、記録を消す
  const resetBtn = [...root.querySelectorAll(".ms-foot button")][0];
  resetBtn.click();
  rec("reset-clears", /0 \/ 7/.test(summary()), summary());

  // ひな形では、ミッション1に勝てない
  const tpl = await (await fetch("./assets/js/othello-AI.js", { cache: "reload" })).text();
  cm.setValue(tpl.replace(/\r\n/g, "\n"));
  btn(1, /挑戦/).click();
  await waitResult(1, /勝/, 30000);
  rec("template-fails-m1", /あと/.test(result(1)) && !/クリア！/.test(result(1)) && card(1).querySelector(".ms-badge").textContent === "", result(1));
  rec("buttons-enabled-after", !btn(1, /挑戦/).disabled && btn(1, /止める/).hidden);

  // 文法エラー
  cm.setValue("let a = ;");
  btn(2, /挑戦/).click();
  const tSyntax = await waitResult(2, /失格|エラー|文法/, 30000);
  rec("syntax-error-shown", /文法/.test(result(2)) && !/クリア！/.test(result(2)), result(2).slice(0, 80) + " " + Math.round(tSyntax) + "ms");

  // 止める
  cm.setValue(tpl.replace(/\r\n/g, "\n"));
  btn(7, /挑戦/).click();
  await sleep(400);
  const stopBtn = btn(7, /止める/);
  const stopVisible = !stopBtn.hidden;
  const t0 = performance.now();
  stopBtn.click();
  await waitResult(7, /止めました/, 8000);
  rec("stop-works", stopVisible && /止めました/.test(result(7)) && !btn(7, /挑戦/).disabled && performance.now() - t0 < 2000, Math.round(performance.now() - t0) + "ms");

  // 無限ループ：時間切れで失格（約10秒）
  cm.setValue("function chooseMove(game) { while (true) {} }");
  const t1 = performance.now();
  btn(3, /挑戦/).click();
  await waitResult(3, /失格|時間切れ/, 40000);
  rec("infinite-loop-disqualified", /時間切れ/.test(result(3)) && !/クリア！/.test(result(3)), result(3).slice(0, 70) + " " + Math.round(performance.now() - t1) + "ms");

  // 答えのコードで、ミッション5（終盤の読み切り。id は m3）をクリア → 保存される
  btn(5, /エディタに入れる/).click();
  rec("answer-goes-to-editor", /game.empties <= 11/.test(cm.getValue()));
  btn(5, /挑戦/).click();
  await waitResult(5, /クリア！|あと/, 40000);
  rec("answer-clears-m3", /クリア！/.test(result(5)) && /1 \/ 7/.test(summary()) && /✓/.test(card(5).querySelector(".ms-badge").textContent), result(5).slice(0, 80));
  const stored = JSON.parse(localStorage.getItem("kaduo.reversiAI.v2.missions") || "null");
  rec("progress-saved", stored && stored.cleared && stored.cleared.m3 && stored.cleared.m3.rate >= 0.6, JSON.stringify(stored));

  rec("workers-all-terminated", w.created > 0 && w.created === w.terminated, JSON.stringify(w));
  rec("no-page-errors", errors.length === 0, errors.join(" | "));
  const failed = Object.entries(checks).filter(([, c]) => !c.ok).map(([k]) => k);
  window.__r = { ok: failed.length === 0, failed, count: Object.keys(checks).length, details: Object.entries(checks).filter(([, c]) => !c.ok).map(([k, c]) => [k, c.detail]) };
})()
