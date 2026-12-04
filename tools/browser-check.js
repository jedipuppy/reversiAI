// ブラウザでの動作確認（回帰チェック）。ページ（http://127.0.0.1:8765/index.html など、サーバー経由）を開いた直後に、
// ブラウザのコンソール（または javascript_tool）で、この式全体を実行する。約40秒かかる。
// 結果: { ok: すべて通ったか, checks: { 名前: { ok, detail } } }
// ファイルを直したあとは、先に、ブラウザのキャッシュを更新すること（fetch(url, { cache: "reload" }) か、ハードリロード）。
// 古い .js が残っていると、直したはずのところが失敗する。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const canvas = document.getElementById("canvas");
  const cm = document.querySelector(".CodeMirror").CodeMirror;
  const checks = {};
  const rec = (name, ok, detail) => { checks[name] = { ok: !!ok, detail }; };
  const log = () => document.getElementById("log").textContent;
  const notice = () => (document.getElementById("notice") || {}).textContent || "";
  const num = (id) => parseInt((document.getElementById(id).textContent.match(/(\d+)回/) || [0, 0])[1], 10);
  const total = () => num("black_wins") + num("draws") + num("white_wins");
  const set = (b, w, s) => { const f = document.Preference; f.black_role.value = b; f.white_role.value = w; f.game_speed.value = String(s); };
  const clickCell = (r, c) => {
    const block = (canvas.clientWidth - 21) / 6;
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + canvas.clientLeft + 20 + c * block + block / 2;
    const y = rect.top + canvas.clientTop + 20 + r * block + block / 2;
    canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
    canvas.dispatchEvent(new MouseEvent("click", { clientX: x, clientY: y, bubbles: true }));
  };
  const pickLegal = () => { for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) { const b = log(); clickCell(r, c); if (log() !== b) return true; } return false; };
  const loadRec = (text) => { document.getElementById("record").value = text; loadRecord(); };
  const template = cm.getValue();
  const PASS_GAME = "B3B4C5B6A4A3A2B2E4D5C2A1B5A5A6D1E5E6C1E3F4F5E2F3F6C6F1D6E1B1F2D2";

  // 1) 画面から呼ばれる関数
  const names = ["restart", "moves_back", "moves_next", "analysis", "loadRecord"];
  rec("handlers", names.every((n) => typeof window[n] === "function"), names.map((n) => n + ":" + typeof window[n]).join(" "));

  // 2) 人間(黒) vs Lv.1 のサンプル(白)：打つと応手が来る。10手打っても Worker は増えない
  let made = 0;
  const RW = window.Worker;
  window.Worker = class extends RW { constructor(...a) { super(...a); made++; } };
  set("0", "AI1", 2); restart(); loadRec("");
  clickCell(1, 2);
  await sleep(500);
  rec("human-vs-ai", log().length >= 4, log());
  let humanMoves = 1;
  for (let i = 0; i < 9; i++) { const before = log().length; if (!pickLegal()) break; humanMoves++; for (let k = 0; k < 100 && log().length < before + 4; k++) await sleep(20); }
  window.Worker = RW;
  rec("worker-reuse", made <= 2, "Worker を作った回数 " + made + "（人間 " + humanMoves + " 手）");

  // 3) AI同士：3つの速さ。勝敗の合計は、対局が終わるたびにちょうど1ずつ増える
  const deltas = [];
  let last = 0;
  const obs = new MutationObserver(() => { const t = total(); if (t !== last) { deltas.push(t - last); last = t; } });
  ["black_wins", "draws", "white_wins"].forEach((id) => obs.observe(document.getElementById(id), { childList: true, characterData: true, subtree: true }));
  set("AI1", "AI3", 2); restart(); last = total();
  await sleep(3000);
  rec("ai-vs-ai-fast", total() >= 5 && deltas.filter((d) => d > 0).every((d) => d === 1), "対局数 " + total());
  // 機械学習のNN（黒番）が、サンプルAI（白番）と、最後まで対戦できる（別の Worker で動き、お知らせ欄に、失敗が出ない）
  deltas.length = 0;
  set("NNL6", "AI1", 2); restart(); last = total();
  for (let i = 0; i < 60 && total() < 1; i++) await sleep(500);
  rec("nn-opponent-plays", total() >= 1 && !/かわりにランダム/.test(notice()), "対局数 " + total() + " / " + notice().slice(0, 80));
  const nnOpts = Array.from(document.Preference.black_role.options).map((o) => o.value);
  rec("nn-option-listed", nnOpts.includes("NNL6") && nnOpts.includes("AI6"), nnOpts.join(","));
  // 設定の連打（超高速）：増え方は、1ずつのまま
  deltas.length = 0;
  for (let i = 0; i < 60; i++) { restart(); await sleep(Math.floor(Math.random() * 40)); }
  await sleep(1500);
  obs.disconnect();
  // お知らせは、パスのお知らせが出ていてもよい。エラー（ランダムな手・Worker）が出ていないこと。
  rec("restart-burst", deltas.filter((d) => d > 0).every((d) => d === 1) && !/ランダム|Worker|エラー/.test(notice()), "増えた回数 " + deltas.filter((d) => d > 0).length + " / お知らせ「" + notice() + "」");

  // 4) パスをまたぐ棋譜：読み込み → お知らせ → 黒がもう一度打てる → 戻る・進む
  set("0", "0", 1); restart();
  loadRec(PASS_GAME.slice(0, 62));
  const passNotice = notice();
  clickCell(1, 3);
  await sleep(50);
  rec("pass", /パス/.test(passNotice) && log().endsWith("D2") && log().length === 64, passNotice + " / " + log().slice(-4));
  moves_back(); moves_back(); moves_next(); moves_next();
  rec("back-next", log().length === 64, "");

  // 5) 巻き戻してから「設定」：AIが、その局面から打つ
  set("0", "AI1", 2); restart(); loadRec("");
  pickLegal(); await sleep(400); pickLegal(); await sleep(400);
  const cursorPly = () => [...document.querySelectorAll("#log span")].findIndex((x) => x.style.fontWeight === "700") + 1;
  moves_back();
  const c1 = cursorPly();
  restart(); await sleep(500);
  rec("rewind-restart", cursorPly() === c1 + 1, c1 + " -> " + cursorPly());

  // 6) 自分のAIの失敗：無限ループ、文法エラー、実行時エラー、手を返さない、直すと消える
  set("0", "original", 1); restart(); loadRec("");
  cm.setValue("function chooseMove(game) {\n  let i = 0;\n  while (true) { i++; }\n}\n");
  let ticks = 0;
  const iv = setInterval(() => ticks++, 50);
  const t0 = Date.now();
  clickCell(1, 2);
  await sleep(3700);
  clearInterval(iv);
  const expected = Math.round((Date.now() - t0) / 50);
  rec("infinite-loop", /秒以内/.test(notice()) && ticks > expected * 0.8 && log().length >= 4, "お知らせ「" + notice().slice(0, 30) + "」 ticks " + ticks + "/" + expected);
  const failCase = async (name, code, re) => { cm.setValue(code); pickLegal(); await sleep(500); rec(name, re.test(notice()), notice().slice(0, 60)); };
  await failCase("syntax-error", "let a = [1, 2,, ;\n", /文法/);
  await failCase("runtime-error-line", "let a = 1;\nlet b = 2;\nfoo(a, b);\n", /3行目/);
  await failCase("no-choosemove", "let a = 1;\n", /chooseMove/);
  await failCase("fullwidth-hint", "let a = 1;\nlet b = ２;\n", /2行目に、全角/);
  cm.setValue(template); pickLegal(); await sleep(500);
  rec("recovers", notice() === "", notice());

  // 7) 解析：数字が正しいマスに出る。点数の内訳が出て、局面が変わると消える
  set("0", "0", 1); restart(); loadRec("");
  const calls = [];
  const proto = CanvasRenderingContext2D.prototype;
  const origFill = proto.fillText;
  proto.fillText = function (t, x, y) { calls.push([String(t), x, y]); return origFill.apply(this, arguments); };
  cm.setValue("function chooseMove(game) {\n  for (const m of game.moves) m.score = m.row * 10 + m.col;\n  return game.moves[0];\n}\n");
  document.Control.ana_role.value = "original";
  calls.length = 0; await analysis(); await sleep(300);
  const block = (canvas.clientWidth - 21) / 6;
  const placed = calls.filter(([, x, y]) => x > 20 && y > 20).map(([t, x, y]) => [t, Math.floor((y - 20) / block) * 10 + Math.floor((x - 20) / block)]);
  rec("analysis-numbers", placed.length === 4 && placed.every(([t, v]) => Number(t) === v), JSON.stringify(placed));
  cm.setValue(template); loadRec("B3B4C5B6A4A3A2B2E4D5C2A1");
  await analysis(); await sleep(300);
  proto.fillText = origFill;
  const bd = document.getElementById("breakdown");
  rec("breakdown-shows", bd && !bd.hidden && bd.querySelectorAll(".bd-row").length === 6, bd ? bd.querySelector(".bd-hint").textContent.slice(0, 40) : "no panel");
  moves_back();
  rec("breakdown-clears", bd.hidden, "");

  // 8) 評価盤エディタ：表 → コード（全角入力は半角に）、元に戻す、コード → 表、読み取り専用
  cm.setValue(template); cm.clearHistory(); await sleep(300);
  const cells = [...document.querySelectorAll("#heatmap .hm-cell")];
  cells[0].focus(); cells[0].value = "１００"; cells[0].dispatchEvent(new Event("change", { bubbles: true })); await sleep(250);
  rec("heatmap-write", cm.getValue().split("\n")[7].includes("[100,") && cells[0].value === "100", cm.getValue().split("\n")[7]);
  cm.undo(); await sleep(250);
  rec("heatmap-undo", cm.getValue() === template, "");
  cm.replaceRange("7", { line: 9, ch: 5 }, { line: 9, ch: 6 }); await sleep(350);
  rec("heatmap-from-code", cells[12].value === "7", cells[12].value);
  const two = "[[0,0,0,0,0,0],[0,0,0,0,0,0],[0,0,0,0,0,0],[0,0,0,0,0,0],[0,0,0,0,0,0],[0,0,0,0,0,0]]";
  cm.setValue(template.replace("const boardScore", "let boardScore") + "\nboardScore = " + two + ";\n"); await sleep(350);
  const ro = cells[0].readOnly;
  const before = cm.getValue();
  cells[0].value = "999"; cells[0].dispatchEvent(new Event("change", { bubbles: true })); await sleep(150);
  rec("heatmap-readonly", ro && cm.getValue() === before, "");
  cm.setValue(template); await sleep(900);

  // 8b) 振り返り：序盤だけなら「まだない」、パスを含む全局なら、グラフと損の一覧が出る。進行表示も出る
  set("0", "0", 1); restart();
  const rv = document.getElementById("review");
  rv.open = true;
  const rvBtn = rv.querySelector("button");
  loadRec(PASS_GAME.slice(0, 30)); rvBtn.click(); await sleep(300);
  const earlyMsg = rv.querySelector(".lesson-bar-msg").textContent;
  loadRec(PASS_GAME); rvBtn.click();
  let progressSeen = false;
  for (let i = 0; i < 100 && !rv.querySelector("svg"); i++) { await sleep(100); if (/読み切っています/.test(rv.querySelector(".lesson-bar-msg").textContent)) progressSeen = true; }
  rec("review", /まだありません/.test(earlyMsg) && !!rv.querySelector("svg") && rv.querySelectorAll(".rv-dot").length >= 10 && rv.querySelectorAll(".rv-list li").length >= 1, earlyMsg.slice(0, 20) + " / 点 " + rv.querySelectorAll(".rv-dot").length + " / 進行表示 " + progressSeen);
  loadRec("");
  rec("review-clears", !rv.querySelector("svg"), "");

  // 8c) 範囲外の座標（[0, 8] は、x*6+y だと C2 になってしまう）：打てた手として扱わず、「盤の外」と知らせる
  set("0", "original", 1); restart(); loadRec("");
  cm.setValue("function chooseMove(game) {\n  return { row: 0, col: 8 };\n}\n");
  pickLegal(); await sleep(500);
  rec("out-of-board-move", /0〜5/.test(notice()), notice().slice(0, 40));
  cm.setValue(template); set("0", "0", 1); restart(); loadRec("");
  await sleep(900); // 自動保存は、書き換えの0.5秒後に走る。ひな形に戻った分が、保存を消すのを待つ

  // 9) 自動保存：変えると保存され、ひな形に戻すと消える（ひな形のままのときは、保存されない）
  const KEY = "kaduo.reversiAI.v2.code";
  rec("autosave-template-not-saved", localStorage.getItem(KEY) === null, "");
  cm.setValue("// 保存のテスト\n" + template); await sleep(900);
  rec("autosave-saves", (localStorage.getItem(KEY) || "").startsWith("// 保存のテスト"), "");
  cm.setValue(template); await sleep(900);
  rec("autosave-cleared-at-end", localStorage.getItem(KEY) === null, String(localStorage.getItem(KEY)).slice(0, 20));

  // 10) サンプルAIの選択肢は、engine/samples.js から作られる（人間・自分のAI＋サンプル6人）。呼び名は「Lv.N 名前」
  { const S = await import("./assets/js/engine/samples.js"); const opts = [...document.Preference.black_role.options].map((o) => o.textContent); const ana = [...document.Control.ana_role.options].map((o) => o.textContent);
    rec("sample-options-from-samples", opts.length === 9 && S.SAMPLE_NAMES.every((id) => opts.includes(S.sampleLabel(id))) && ana.length === 7 && !opts.some((t) => /AIサンプル/.test(t)), opts.join(",")); }

  const failed = Object.entries(checks).filter(([, v]) => !v.ok).map(([k]) => k);
  return { ok: failed.length === 0, failed, checks };
})()
