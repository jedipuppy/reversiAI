// 研究室ページ（lab.html）：評価表の進化を見る・できたAIを使う・同梱のニューラルネットワークの成績表。
import { expandTable, exportCode, roundParams } from "./table-ai.js";
import { cellColor } from "../lesson/heatmap.js";
import { buildShareUrl, normalizeNewlines } from "../lesson/share.js";
import { SAMPLE_NAMES, sampleLabel, sampleName } from "../engine/samples.js";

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
const labelOf = (n) => (n === "random" ? "ランダム" : sampleLabel(n));
// 読みの深いサンプル（訓練の相手にすると、1世代に時間がかかる）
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
  if (!tr.length) msg = "訓練の相手を、1人以上、選んでください。";
  else if (overlap.length) msg = `${overlap.map(labelOf).join("・")} が、訓練と確認の両方に入っています。確認の相手は、訓練の相手とは、別の人にしてください。`;
  const warn = $("lab-warn");
  const slow = tr.some((n) => SLOW.includes(n));
  warn.hidden = !msg && !slow;
  warn.textContent = msg || `${SLOW.map(sampleName).join("・")}が訓練の相手にいると、1世代に、数秒〜10秒ほど、かかります（読みの深いAIなので）。世代の数を、減らすのがおすすめです。`;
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
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "世代ごとの強さのグラフ" });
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
  lab.textContent = "世代";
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
  $("lab-factor").textContent = `返す石の数の係数：${h.theta[6]}`;
  const parts = [`訓練の相手に対する得点の割合：${h.train.toFixed(2)}`];
  if (h.heldOut !== undefined) parts.push(`確認の相手：${h.heldOut.toFixed(2)}`);
  $("lab-scores").textContent = parts.join(" ／ ");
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
  $("lab-status").textContent = "動かしています…";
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
  worker = new Worker(new URL("./lab-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = (e) => onWorker(e.data);
  worker.onerror = (e) => {
    if (e.preventDefault) e.preventDefault();
    $("lab-status").textContent = "研究室の部品（Worker）を読み込めませんでした。サーバー経由（http://）で開いてください。";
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
  $("lab-status").textContent = last ? `止めました。世代 ${last.gen} までの結果を使えます。` : "止めました。";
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
    $("lab-status").textContent = `世代 ${m.entry.gen} / ${totalGens}`;
    showGeneration(Number(slider.value));
  } else if (m.type === "done") {
    $("lab-progress").hidden = true;
    finalTheta = m.theta;
    $("lab-status").textContent = m.cancelled ? "止めました。" : "できました。";
    // 最後の世代（親）ではなく、最後まで選ばれた数字（m.theta）をAIとして使う。
    setOpenLink(finalTheta);
    setRunning(false);
  } else if (m.type === "match") {
    $("lab-match").disabled = false;
    $("lab-match-msg").textContent = `${labelOf(m.opponent)} との${m.games}局：得点の割合 ${m.rate.toFixed(2)}（勝ち1、引き分け0.5）`;
  } else if (m.type === "error") {
    $("lab-status").textContent = "エラー：" + m.message;
    $("lab-progress").hidden = true;
    setRunning(false);
  }
}

// ---------------------------------------------------------------- ニューラルネットワークの成績表
function renderReport(report) {
  const tbl = el("table", "tn-table tn-matrix");
  const head = el("tr");
  head.appendChild(el("th", "tn-left", "AI"));
  for (const o of report.opponents) head.appendChild(el("th", "", labelOf(o)));
  tbl.appendChild(head);
  const names = Object.keys(report.results);
  // 列ごとに、一番高い数字に、枠を付ける（確認する材料として）
  const best = {};
  for (const o of report.opponents) best[o] = Math.max(...names.map((n) => report.results[n][o]));
  const label = (n) => {
    let m = /^NN(\d+)d(\d)$/.exec(n);
    if (m) return m[1] === "0" ? `NN 学習前（d${m[2]}）` : `NN 学習${m[1]}回（d${m[2]}）`;
    m = /^MCTS(\d+)$/.exec(n);
    return m ? `MCTS ${m[1]}回` : n;
  };
  for (const n of names) {
    const tr = el("tr");
    tr.appendChild(el("th", "tn-left", label(n)));
    for (const o of report.opponents) {
      const v = report.results[n][o];
      const td = el("td", "lab-cell" + (v === best[o] ? " lab-best" : ""), v.toFixed(2));
      td.style.background = cellColor(v - 0.5, 0.5);
      tr.appendChild(td);
    }
    tbl.appendChild(tr);
  }
  $("nn-table").textContent = "";
  $("nn-table").appendChild(tbl);
  $("nn-games").textContent = String(report.games);
  const m = report.meta;
  $("nn-note").textContent = `学習：自己対戦 ${m.games.toLocaleString("ja-JP")}局、種 ${m.seed}、ネットワークの中間層 ${m.hidden}個。（枠は、その相手に一番高い得点）`;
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
    $("lab-show-code").textContent = box.hidden ? "コードを表示" : "コードを隠す";
  });
  $("lab-match").addEventListener("click", () => {
    if (running || !finalTheta) return;
    if (!worker) freshWorker();
    $("lab-match").disabled = true;
    $("lab-match-msg").textContent = "対戦中…";
    worker.postMessage({ type: "match", theta: roundParams(finalTheta), opponent: $("lab-opp").value, games: 20, seed: matchSeed });
  });
  try {
    template = normalizeNewlines(await (await fetch(new URL("../othello-AI.js", import.meta.url))).text());
  } catch (e) {
    $("lab-status").textContent = "AIのひな形を読み込めませんでした。";
  }
  try {
    const res = await fetch(new URL("../../models/nn-v1-report.json", import.meta.url));
    if (!res.ok) throw new Error(String(res.status));
    renderReport(await res.json());
  } catch (e) {
    $("nn-table").textContent = "成績表を読み込めませんでした。";
  }
}
init();
