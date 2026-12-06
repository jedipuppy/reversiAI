// 研究室ページ（lab.html）：評価表の進化を見る・できたAIを使う・同梱のニューラルネットワークの成績表。
import { expandTable, exportCode, roundParams } from "./table-ai.js";
import { cellColor } from "../lesson/heatmap.js";
import { buildShareUrl, normalizeNewlines } from "../lesson/share.js";
import { SAMPLE_NAMES, sampleLabel, sampleName } from "../engine/samples.js";
import { rankedPatterns, modelFromJSON as edgeFromJSON } from "./edge-model.js";
import { t, pick, SP, isEnglish, LOCALE, withLang } from "../i18n.js";

const $ = (id) => document.getElementById(id);
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}) {
  const e = document.createElementNS(SVG, tag);
  for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k]);
  return e;
}

const SAMPLES = SAMPLE_NAMES;
const labelOf = (n) => (n === "random" ? t("ランダム") : sampleLabel(n));
// 読みの深いサンプル（訓練の相手にすると、1世代に時間がかかる。開発PCで、AI4・AI5 は 10秒ほど、AI6 は 1分ほど）
const SLOW = ["AI4", "AI5", "AI6"];
const DEFAULT_TRAIN = ["AI1", "AI2"];
const DEFAULT_HELD = ["AI3"];
let matchSeed = 1; // いまの結果をつくった種（対戦にも使う）

let worker = null;
let running = false;
let history = [];
let totalGens = 40;
let following = true;
let finalTheta = null;
let template = "";

// ---------------------------------------------------------------- 設定
function checkedNames(boxId) {
  return [...$(boxId).querySelectorAll("input:checked")].map((i) => i.value);
}
function buildChecks(boxId, defaults) {
  const box = $(boxId);
  for (const n of SAMPLES) {
    const label = el("label", "tn-check");
    const cb = el("input");
    cb.type = "checkbox";
    cb.value = n;
    cb.checked = defaults.includes(n);
    cb.addEventListener("change", validate);
    label.append(cb, document.createTextNode(" " + labelOf(n)));
    box.appendChild(label);
  }
}
function validate() {
  const tr = checkedNames("train-list");
  const he = checkedNames("held-list");
  const overlap = tr.filter((n) => he.includes(n));
  let msg = "";
  if (!tr.length) msg = t("訓練の相手を、1人以上、選んでください。");
  else if (overlap.length) msg = t("{names} が、訓練と確認の両方に入っています。確認の相手は、訓練の相手とは、別の人にしてください。", { names: overlap.map(labelOf).join(pick("・", ", ")) });
  const warn = $("lab-warn");
  const slow = tr.some((n) => SLOW.includes(n));
  warn.hidden = !msg && !slow;
  warn.textContent = msg || t("{slow}が訓練の相手にいると、1世代に時間がかかります（開発用のパソコンで、{n4}・{n5}は10秒ほど、{n6}は1分ほど）。{n6}は、強すぎて、評価表では1局も勝てないので、学習が進みません。世代の数や、1世代の対局数を、減らすのがおすすめです。", { slow: SLOW.map(sampleName).join(pick("・", ", ")), n4: sampleName("AI4"), n5: sampleName("AI5"), n6: sampleName("AI6") });
  $("lab-start").disabled = running || !!msg;
  $("lab-warn").classList.toggle("tn-warn-soft", !msg && slow);
  return !msg;
}

// ---------------------------------------------------------------- 画面の更新
function drawChart() {
  const W = 520;
  const H = 260;
  const L = 36;
  const R = 10;
  const T = 10;
  const B = 28;
  const box = $("lab-chart");
  box.textContent = "";
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("世代ごとの強さのグラフ") });
  const x = (g) => L + ((W - L - R) * g) / Math.max(1, totalGens);
  const y = (v) => T + (H - T - B) * (1 - v);
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    s.appendChild(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? "axis" : "grid" }));
    const t = svg("text", { x: L - 5, y: y(v) + 4, "text-anchor": "end" });
    t.textContent = v.toFixed(2).replace(/0$/, "");
    s.appendChild(t);
  }
  s.appendChild(svg("line", { x1: L, x2: L, y1: T, y2: H - B, class: "axis" }));
  for (let g = 0; g <= totalGens; g += Math.max(1, Math.round(totalGens / 8))) {
    const t = svg("text", { x: x(g), y: H - B + 15, "text-anchor": "middle" });
    t.textContent = String(g);
    s.appendChild(t);
  }
  const lab = svg("text", { x: (L + W - R) / 2, y: H - 3, "text-anchor": "middle" });
  lab.textContent = t("世代");
  s.appendChild(lab);
  const pts = (key) => history.filter((h) => h[key] !== undefined).map((h) => `${x(h.gen).toFixed(1)},${y(h[key]).toFixed(1)}`).join(" ");
  if (history.length) {
    s.appendChild(svg("polyline", { points: pts("train"), class: "line-train" }));
    if (history.some((h) => h.heldOut !== undefined)) s.appendChild(svg("polyline", { points: pts("heldOut"), class: "line-held" }));
    const cur = Number($("lab-slider").value);
    if (history[cur]) s.appendChild(svg("line", { x1: x(history[cur].gen), x2: x(history[cur].gen), y1: T, y2: H - B, class: "cursor" }));
  }
  box.appendChild(s);
}

function showGeneration(i) {
  const h = history[i];
  if (!h) return;
  $("lab-gen-label").textContent = String(h.gen);
  const table = expandTable(h.theta);
  const maxAbs = Math.max(1, ...h.theta.slice(0, 6).map(Math.abs));
  const heat = $("lab-heat");
  heat.textContent = "";
  for (let k = 0; k < 36; k++) {
    const c = el("div", "", String(table[k]));
    c.style.background = cellColor(table[k], maxAbs);
    heat.appendChild(c);
  }
  $("lab-factor").textContent = t("返す石の数の係数：{v}", { v: h.theta[6] });
  const parts = [t("訓練の相手に対する得点の割合：{v}", { v: h.train.toFixed(2) })];
  if (h.heldOut !== undefined) parts.push(t("確認の相手：{v}", { v: h.heldOut.toFixed(2) }));
  $("lab-scores").textContent = parts.join(t(" ／ "));
  drawChart();
}

// 種（同じ数字なら、同じ結果）。研究室を開くたびに、別の数字から始める（同じクラスの全員が、同じAIにならないように）。
function seedValue() {
  return Math.max(1, Math.min(999999, Math.floor(Number($("lab-seed").value)) || 1));
}

function setRunning(on) {
  running = on;
  $("lab-stop").disabled = !on;
  $("lab-match").disabled = on || !finalTheta;
  for (const i of document.querySelectorAll("#train-list input, #held-list input, #lab-gens, #lab-games, #lab-seed")) i.disabled = on;
  validate();
}

function setOpenLink(theta) {
  const a = $("lab-open");
  const code = exportCode(template, theta);
  $("lab-code").value = code;
  buildShareUrl(code, new URL("./", location.href).href).then((url) => {
    a.href = url;
    a.classList.remove("disabled");
    a.removeAttribute("aria-disabled");
  });
}

// ---------------------------------------------------------------- 進化の開始・停止
function start() {
  if (running || !validate()) return;
  const gens = Math.max(1, Math.min(200, Number($("lab-gens").value) || 40));
  const games = Math.max(4, Math.min(200, Number($("lab-games").value) || 30)) & ~1; // 偶数（先手・後手が同じ数になる）
  $("lab-gens").value = String(gens);
  $("lab-games").value = String(games);
  history = [];
  totalGens = gens;
  following = true;
  finalTheta = null;
  $("lab-result").hidden = false;
  $("lab-slider").max = "0";
  $("lab-slider").value = "0";
  $("lab-open").classList.add("disabled");
  $("lab-open").setAttribute("aria-disabled", "true");
  $("lab-match-msg").textContent = "";
  $("lab-progress").hidden = false;
  $("lab-progress").max = gens;
  $("lab-progress").value = 0;
  $("lab-status").textContent = t("動かしています…");
  drawChart();
  matchSeed = seedValue();
  $("lab-seed").value = String(matchSeed);
  freshWorker();
  setRunning(true);
  worker.postMessage({
    type: "start",
    config: { seed: matchSeed, generations: gens, lambda: 8, init: [0, 0, 0, 0, 0, 0, 1], games, evalGames: 40, train: checkedNames("train-list"), heldOut: checkedNames("held-list") },
  });
}

// Worker を作り直す（古いものは終了させる）。「止める」は、Worker を終了させる（1世代が長くても、すぐ止まるように）。
function freshWorker() {
  if (worker) worker.terminate();
  worker = new Worker(withLang(new URL("./lab-worker.js", import.meta.url)), { type: "module" });
  worker.onmessage = (e) => onWorker(e.data);
  worker.onerror = (e) => {
    if (e.preventDefault) e.preventDefault();
    $("lab-status").textContent = t("研究室の部品（Worker）を読み込めませんでした。サーバー経由（http://）で開いてください。");
    $("lab-progress").hidden = true;
    setRunning(false);
  };
}

function stop() {
  if (!running) return;
  if (worker) worker.terminate();
  worker = null;
  $("lab-progress").hidden = true;
  // 最後に報告された世代の数字を、できたAIとして使う
  const last = history[history.length - 1];
  finalTheta = last ? last.theta : null;
  $("lab-status").textContent = last ? t("止めました。世代 {gen} までの結果を使えます。", { gen: last.gen }) : t("止めました。");
  if (finalTheta) setOpenLink(finalTheta);
  setRunning(false);
}

function onWorker(m) {
  if (m.type === "gen") {
    history.push(m.entry);
    const slider = $("lab-slider");
    slider.max = String(history.length - 1);
    if (following) slider.value = String(history.length - 1);
    $("lab-progress").value = m.entry.gen;
    $("lab-status").textContent = t("世代 {gen} / {total}", { gen: m.entry.gen, total: totalGens });
    showGeneration(Number(slider.value));
  } else if (m.type === "done") {
    $("lab-progress").hidden = true;
    finalTheta = m.theta;
    $("lab-status").textContent = m.cancelled ? t("止めました。") : t("できました。");
    // 最後の世代（親）ではなく、最後まで選ばれた数字（m.theta）をAIとして使う。
    setOpenLink(finalTheta);
    setRunning(false);
  } else if (m.type === "match") {
    $("lab-match").disabled = false;
    $("lab-match-msg").textContent = t("{opp} との{n}局：得点の割合 {rate}（勝ち1、引き分け0.5）", { opp: labelOf(m.opponent), n: m.games, rate: m.rate.toFixed(2) });
  } else if (m.type === "error") {
    $("lab-status").textContent = t("エラー：") + SP + m.message;
    $("lab-progress").hidden = true;
    setRunning(false);
  }
}

// ---------------------------------------------------------------- 成績表（ネットワーク・MCTS・辺のモデル）
const rowLabel = (n) => {
  let m = /^NNL(\d)$/.exec(n);
  if (m) return t("NN（Lv.6の対局から学習）{n}手読み", { n: m[1] });
  m = /^NN(\d+)d(\d)$/.exec(n);
  if (m) return m[1] === "0" ? t("NN 学習前（d{d}）", { d: m[2] }) : t("NN 学習{n}回（d{d}）", { n: m[1], d: m[2] });
  m = /^MCTS(\d+)$/.exec(n);
  if (m) return t("MCTS {n}回", { n: m[1] });
  m = /^(EG|PS)(\d+)d(\d)$/.exec(n);
  if (m) return t("{kind} 学習{n}回（d{d}）", { kind: m[1] === "EG" ? t("辺あり") : t("辺なし"), n: m[2], d: m[3] });
  return n;
};

function renderTable(targetId, names, report) {
  const tbl = el("table", "tn-table tn-matrix");
  const head = el("tr");
  head.appendChild(el("th", "tn-left", "AI"));
  for (const o of report.opponents) head.appendChild(el("th", "", labelOf(o)));
  tbl.appendChild(head);
  // 列ごとに、一番高い数字に、枠を付ける（確認する材料として）
  const best = {};
  for (const o of report.opponents) best[o] = Math.max(...names.map((n) => report.results[n][o]));
  for (const n of names) {
    const tr = el("tr");
    tr.appendChild(el("th", "tn-left", rowLabel(n)));
    for (const o of report.opponents) {
      const v = report.results[n][o];
      const td = el("td", "lab-cell" + (v === best[o] ? " lab-best" : ""), v.toFixed(2));
      td.style.background = cellColor(v - 0.5, 0.5);
      tr.appendChild(td);
    }
    tbl.appendChild(tr);
  }
  $(targetId).textContent = "";
  $(targetId).appendChild(tbl);
}

function renderReport(report) {
  const all = Object.keys(report.results);
  const nnNames = all.filter((n) => /^(NN|MCTS)/.test(n));
  const edgeNames = all.filter((n) => /^(EG|PS)/.test(n));
  renderTable("nn-table", nnNames, report);
  $("nn-games").textContent = String(report.games);
  const nnMeta = report.meta.nn || report.meta;
  $("nn-note").textContent = t("学習：自己対戦 {games}局、種 {seed}、ネットワークは、入力152個（盤面・打てる場所・進み具合）→ 中間層 {hidden}個{hidden2}。NN は、終盤（空き14マス以下）を完全読みで打ちます。（枠は、その相手に一番高い得点）", { games: nnMeta.games.toLocaleString(LOCALE), seed: nnMeta.seed, hidden: nnMeta.hidden, hidden2: nnMeta.hidden2 ? t(" → {n}個", { n: nnMeta.hidden2 }) : "" });
  // いちばん強いネットワークの、読みの深いサンプルへの成績（数字は、報告から作る）
  const nets = nnNames.filter((n) => n.startsWith("NN"));
  const deep = ["AI4", "AI5", "AI6"].filter((o) => report.opponents.includes(o));
  if (nets.length && deep.length) {
    const score = (n) => deep.reduce((acc, o) => acc + report.results[n][o], 0) / deep.length;
    const top = nets.reduce((x, y) => (score(y) > score(x) ? y : x));
    $("nn-summary").textContent = t("いちばん強いもの（{name}）の得点の割合は、{list}です。", { name: rowLabel(top), list: deep.map((o) => t("{opp}に {v}", { opp: labelOf(o), v: report.results[top][o].toFixed(2) })).join(pick("、", ", ")) });
  }
  // Lv.6の対局から学んだネットワークの成績（数字は、報告から作る）
  const nnl = report.results.NNL6;
  if (nnl && $("nnl-summary")) {
    const rel = (o) => (report.opponents.includes(o) ? t("{opp}に {v}", { opp: labelOf(o), v: nnl[o].toFixed(2) }) : "");
    $("nnl-summary").textContent = t("6手読みの成績：{list}。", { list: ["AI4", "AI5", "AI6"].map(rel).filter(Boolean).join(pick("、", ", ")) }) + (nnl.AI6 > 0.5 ? SP + t("{name}に、勝ち越しています。", { name: sampleName("AI6") }) : "");
  }
  if (edgeNames.length) {
    renderTable("edge-table", edgeNames, report);
    const em = report.meta.edge;
    if (em) $("edge-note").textContent = t("学習：自己対戦、辺あり・辺なしそれぞれ {games}局、種 {seed}。数字は「得点の割合」（先手・後手を入れ替えて {n}局ずつ）。", { games: (em.games / 2).toLocaleString(LOCALE), seed: em.seed, n: report.games });
    const e = report.results.EG300d2;
    const p = report.results.PS300d2;
    if (e && p) $("edge-comment").textContent = t("例：学習300回・2手読みで、{a}に対する得点の割合は、辺あり {ea}、辺なし {pa}。{b}に対しては、辺あり {eb}、辺なし {pb}。辺のパターンを覚えたことが、効いています。", { a: labelOf("AI3"), ea: e.AI3.toFixed(2), pa: p.AI3.toFixed(2), b: labelOf("AI4"), eb: e.AI4.toFixed(2), pb: p.AI4.toFixed(2) });
  }
}

// ---------------------------------------------------------------- 辺のパターン（③）
let edgeData = null; // 同梱の学習結果 { edge: { checkpoints }, pos: { ... } }
let edgeWorker = null;
let edgeLive = false;

function stripEl(cells) {
  const d = el("div", "eg-strip");
  for (const c of cells) d.appendChild(el("div", "eg-cell" + (c === 1 ? " mine" : c === 2 ? " theirs" : "")));
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", cells.map((c) => (c === 1 ? t("自分") : c === 2 ? t("相手") : t("空き"))).join(pick("・", ", ")));
  return d;
}

function renderEdgeLists(modelJson) {
  const model = edgeFromJSON(modelJson);
  const ranked = rankedPatterns(model, { min: 80 });
  const fill = (boxId, list) => {
    const box = $(boxId);
    box.textContent = "";
    if (!list.length) {
      box.appendChild(el("div", "tn-note", t("まだ、覚えた並びが、ありません。")));
      return;
    }
    for (const r of list) {
      const row = el("div", "eg-row");
      const v = r.value * 36;
      row.append(stripEl(r.cells), el("span", "eg-value", (v > 0 ? "+" : "") + v.toFixed(1)), el("span", "eg-count", t("{n}回", { n: r.count.toLocaleString(LOCALE) })));
      box.appendChild(row);
    }
  };
  fill("eg-best", ranked.slice(0, 8));
  fill("eg-worst", ranked.slice(-8).reverse());
}

function showEdgeCheckpoint(i) {
  const cps = edgeData.edge.checkpoints;
  const cp = cps[i];
  $("eg-label").textContent = cp.iter === 0 ? t("学習前") : t("学習{n}回（自己対戦 {games}局）", { n: cp.iter, games: cp.games.toLocaleString(LOCALE) });
  renderEdgeLists(cp.model);
}

function setEdgeBusy(on) {
  edgeLive = on;
  $("eg-train").disabled = on;
  $("eg-stop").disabled = !on;
  $("eg-slider").disabled = on;
}

function startEdgeTraining() {
  if (edgeLive) return;
  const iterations = 60;
  if (edgeWorker) edgeWorker.terminate();
  edgeWorker = new Worker(withLang(new URL("./lab-worker.js", import.meta.url)), { type: "module" });
  edgeWorker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "edge-iter") {
      $("eg-status").textContent = t("学習中… {iter} / {total}回（自己対戦 {games}局）", { iter: m.iter, total: iterations, games: m.games.toLocaleString(LOCALE) });
    } else if (m.type === "edge-model") {
      $("eg-label").textContent = t("あなたのブラウザで、学習中（{n}回）", { n: m.iter });
      renderEdgeLists(m.model);
    } else if (m.type === "edge-done") {
      $("eg-status").textContent = t("できました。スライダーで、同梱の学習結果と、見くらべられます。");
      setEdgeBusy(false);
    }
  };
  edgeWorker.onerror = (e) => {
    if (e.preventDefault) e.preventDefault();
    $("eg-status").textContent = t("研究室の部品（Worker）を読み込めませんでした。サーバー経由（http://）で開いてください。");
    setEdgeBusy(false);
  };
  setEdgeBusy(true);
  $("eg-status").textContent = t("学習を始めています…");
  edgeWorker.postMessage({ type: "edge-train", iterations, seed: seedValue(), kind: "edge" });
}

function stopEdgeTraining() {
  if (!edgeLive) return;
  if (edgeWorker) edgeWorker.terminate();
  edgeWorker = null;
  $("eg-status").textContent = t("止めました。いま出ているのは、止めるまでに覚えた並びです。");
  setEdgeBusy(false);
}

// ---------------------------------------------------------------- 起動
async function init() {
  buildChecks("train-list", DEFAULT_TRAIN);
  buildChecks("held-list", DEFAULT_HELD);
  const sel = $("lab-opp");
  for (const n of ["random", ...SAMPLES]) {
    const o = el("option", "", labelOf(n));
    o.value = n;
    sel.appendChild(o);
  }
  sel.value = "AI3";
  validate();
  $("lab-start").addEventListener("click", start);
  $("lab-stop").addEventListener("click", stop);
  // 研究室を開くたびに、別の種から始める
  $("lab-seed").value = String(1 + Math.floor(Math.random() * 99999));
  $("lab-slider").addEventListener("input", (ev) => {
    const i = Number(ev.target.value);
    following = i >= history.length - 1;
    showGeneration(i);
  });
  $("lab-show-code").addEventListener("click", () => {
    const box = $("lab-code");
    box.hidden = !box.hidden;
    $("lab-show-code").textContent = box.hidden ? t("コードを表示") : t("コードを隠す");
  });
  $("lab-match").addEventListener("click", () => {
    if (running || !finalTheta) return;
    if (!worker) freshWorker();
    $("lab-match").disabled = true;
    $("lab-match-msg").textContent = t("対戦中…");
    worker.postMessage({ type: "match", theta: roundParams(finalTheta), opponent: $("lab-opp").value, games: 20, seed: matchSeed });
  });
  // 辺のパターン：同梱の学習結果
  try {
    edgeData = (await import("../../models/edge-v1.js")).default.models;
    const slider = $("eg-slider");
    slider.max = String(edgeData.edge.checkpoints.length - 1);
    slider.value = slider.max;
    slider.addEventListener("input", (ev) => showEdgeCheckpoint(Number(ev.target.value)));
    $("eg-train").addEventListener("click", startEdgeTraining);
    $("eg-stop").addEventListener("click", stopEdgeTraining);
    showEdgeCheckpoint(Number(slider.value));
  } catch (e) {
    $("eg-label").textContent = t("辺のモデルを読み込めませんでした。");
  }
  try {
    template = normalizeNewlines(await (await fetch(new URL(isEnglish ? "../othello-AI.en.js" : "../othello-AI.js", import.meta.url))).text());
  } catch (e) {
    $("lab-status").textContent = t("AIのひな形を読み込めませんでした。");
  }
  try {
    const res = await fetch(new URL("../../models/ml-report.json", import.meta.url));
    if (!res.ok) throw new Error(String(res.status));
    renderReport(await res.json());
  } catch (e) {
    $("nn-table").textContent = t("成績表を読み込めませんでした。");
  }
}
init();
