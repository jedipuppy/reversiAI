// AI大会のページ（tournament.html）の画面の動き。大会の中身は、同じフォルダの runner.js などにある。
// 参加者の名前・コードは信用しない：画面には、textContent だけで出す（innerHTML は使わない）。
import { runTournament, DEFAULT_OPTIONS } from "./runner.js";
import { createWorkerPlayer } from "./player.js";
import { summarize, rank, fitRatings, findUpsets } from "./standings.js";
import { parseEntryLines, codeFromPayload, codeFromFile, sanitizeName, uniqueNames, MAX_ENTRIES } from "./entries.js";
import { createAutosave, getLocalStorage, MAX_CODE_CHARS, storageKeyFor } from "../lesson/share.js";
import { SIZE, setBoardSize } from "../game.js";
import { cellColor } from "../lesson/heatmap.js";
import { sampleNamesFor, sampleLabel } from "../engine/samples.js";
import { t, pick, SP as SPX } from "../i18n.js";

// 盤の大きさは、ページを開くときに、URL の ?size=8 で決まる（ないときは 6×6）。変えるときは、ページを開き直す（上の「盤の大きさ」）。
// 審判（referee.js）・開局（schedule.js）は、game.js の engine を使うので、ここで大きさを決める（ほかの処理より前に）。
const urlSize = (() => {
  try {
    return Number(new URLSearchParams(location.search).get("size"));
  } catch (e) {
    return 6;
  }
})();
setBoardSize(urlSize === 8 ? 8 : 6);
const SAMPLE_NAMES = sampleNamesFor(SIZE);

const $ = (id) => document.getElementById(id);
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
// 機械学習のAI（実験）。初めは、選ばれていない。名前（mlName）は、ml-worker.js が読む。
//   8×8 は、MCTS と、強いAIの対局から学んだNN（4手読み・5手読み）だけ（ほかは、6×6 用のデータ）。
const ML_ENTRIES =
  SIZE === 6
    ? [
        { mlName: "MCTS100", label: t("MCTS（100回）") },
        { mlName: "MCTS400", label: t("MCTS（400回）") },
        { mlName: "MCTS1600", label: t("MCTS（1600回）") },
        { mlName: "NN100d2", label: t("NN（学習100回）") },
        { mlName: "NN600d2", label: t("NN（学習600回）") },
        { mlName: "NNL6", label: t("NN（Lv.6の対局から学習・6手読み）") },
        { mlName: "EG300d2", label: t("辺の学習（学習300回）") },
      ]
    : [
        { mlName: "MCTS100", label: t("MCTS（100回）") },
        { mlName: "MCTS400", label: t("MCTS（400回）") },
        { mlName: "MCTS1600", label: t("MCTS（1600回）") },
        { mlName: "NNL4", label: t("NN（Lv.6の対局から学習・4手読み）") },
        { mlName: "NNL5", label: t("NN（Lv.6の対局から学習・5手読み）") },
      ];
// 貼り付けた友だちのAIは、盤の大きさごとに別に保存する（6×6 用のコードは、8×8 の大会では動かないので）
const ENTRIES_KEY = SIZE === 6 ? "kaduo.reversiAI.v2.tournamentEntries" : `kaduo.reversiAI.v2.tournamentEntries.${SIZE}`;
const MAX_FILE_BYTES = 200000;

let pasted = []; // 貼り付け・ファイルで加えた参加者 [{ name, code }]
let running = false;
let stopRequested = false;
let players = [];
let lastRun = null; // { entries, results, disqualified, completedRounds, totalRounds, options, finished }
let concurrentTouched = false;
const store = getLocalStorage();
const mineStore = createAutosave(store, storageKeyFor(SIZE)); // 自分のAIも、盤の大きさごと（主ページと同じ保存先）

// ---------------------------------------------------------------- 参加者
function mineCode() {
  const c = mineStore.load();
  return c && c.trim() ? c : null;
}

// いまの参加者の一覧（名前の重なりは、(2) を付けて直す）
function currentEntries() {
  const list = [];
  for (const n of SAMPLE_NAMES) if ($("sample-" + n).checked) list.push({ name: sampleLabel(n), kind: "sample", sampleName: n });
  for (const m of ML_ENTRIES) if ($("ml-" + m.mlName).checked) list.push({ name: m.label, kind: "ml", mlName: m.mlName });
  const mine = mineCode();
  if ($("use-mine").checked && mine) list.push({ name: sanitizeName($("mine-name").value, t("自分のAI")), kind: "code", code: mine });
  pasted.forEach((p, i) => list.push({ name: p.name, kind: "code", code: p.code, pasted: true, pastedIndex: i }));
  const names = uniqueNames(list.map((e) => e.name));
  return list.map((e, i) => ({ ...e, id: "e" + i, name: names[i] }));
}

function savePasted() {
  try {
    store.setItem(ENTRIES_KEY, JSON.stringify(pasted));
  } catch (e) {
    // 保存できなくても、大会はできる
  }
}
function loadPasted() {
  try {
    const raw = JSON.parse(store.getItem(ENTRIES_KEY) || "[]");
    if (Array.isArray(raw)) {
      pasted = raw
        .filter((x) => x && typeof x.code === "string" && x.code.length <= MAX_CODE_CHARS)
        .slice(0, MAX_ENTRIES)
        .map((x, i) => ({ name: sanitizeName(x.name, t("参加者{n}", { n: i + 1 })), code: x.code }));
    }
  } catch (e) {
    pasted = [];
  }
}

function setMsg(id, text) {
  $(id).textContent = text;
}

function renderEntries() {
  const entries = currentEntries();
  $("entry-count").textContent = t("（{n}人 / 最大{max}人）", { n: entries.length, max: MAX_ENTRIES });
  const box = $("entry-list");
  box.textContent = "";
  for (const e of entries) {
    const row = el("div", "tn-entry");
    row.append(el("span", "tn-entry-name", e.name), el("span", "tn-entry-meta", e.kind === "sample" ? t("サンプル") : e.kind === "ml" ? t("機械学習") : t("{n}文字", { n: e.code.length })));
    if (e.pasted) {
      const del = el("button", "", "×");
      del.type = "button";
      del.setAttribute("aria-label", t("{name} を外す", { name: e.name }));
      del.addEventListener("click", () => {
        if (running) return;
        pasted.splice(e.pastedIndex, 1); // 名前が (2) で終わる人でも、別の人が消えないように、貼り付けの番号で消す
        savePasted();
        renderEntries();
      });
      row.appendChild(del);
    }
    box.appendChild(row);
  }
  updatePlan(entries.length);
  const mine = mineCode();
  $("use-mine").disabled = !mine;
  if (!mine) $("use-mine").checked = false;
  $("mine-note").textContent = mine ? t("保存されているコード：{n}文字", { n: mine.length }) : t("このブラウザには、保存された自分のAIがありません。主ページでAIを書くと、自動で保存されます。");
}

function updatePlan(n) {
  const cores = navigator.hardwareConcurrency || 4;
  const auto = Math.max(1, Math.min(cores - 1, Math.floor(n / 2)));
  if (!concurrentTouched) $("s-concurrent").value = String(auto);
  $("concurrent-hint").textContent = t("自動：コア数（{cores}）−1 と、参加者数÷2 の小さいほう → {auto}", { cores, auto });
  const pairs = (n * (n - 1)) / 2;
  const rounds = readInt("s-rounds", 1, 200, DEFAULT_OPTIONS.rounds);
  setMsg("plan-msg", n < 2 ? t("2人以上が必要です。") : t("{n}人 → 1ラウンド{per}局、全部で{total}局", { n, per: pairs * 2, total: pairs * 2 * rounds }));
}

async function addLinks() {
  const { entries, problems } = parseEntryLines($("links").value, { maxEntries: Math.max(0, MAX_ENTRIES - currentEntries().length) });
  let added = 0;
  const bad = [...problems.map((p) => t("{line}行目：{reason}", { line: p.line, reason: p.reason }))];
  for (const e of entries) {
    const c = await codeFromPayload(e.payload);
    if (c.ok) {
      pasted.push({ name: e.name, code: c.code });
      added++;
    } else {
      bad.push(t("「{name}」：{reason}", { name: e.name, reason: c.reason }));
    }
  }
  savePasted();
  renderEntries();
  setMsg("add-msg", t("{n}人を追加しました。", { n: added }) + (bad.length ? SPX + t("読み込めなかったもの：{list}", { list: bad.slice(0, 3).join(pick("／", " / ")) }) + (bad.length > 3 ? t(" ほか{n}件", { n: bad.length - 3 }) : "") : ""));
  if (added > 0) $("links").value = "";
}

async function addFiles(files) {
  let added = 0;
  const bad = [];
  for (const f of Array.from(files)) {
    if (currentEntries().length >= MAX_ENTRIES) {
      bad.push(t("「{name}」：参加者は最大{max}人までです", { name: f.name, max: MAX_ENTRIES }));
      continue;
    }
    if (f.size > MAX_FILE_BYTES) {
      bad.push(t("「{name}」：ファイルが大きすぎます", { name: f.name }));
      continue;
    }
    const c = codeFromFile(await f.text());
    if (!c.ok) {
      bad.push(t("「{name}」：{reason}", { name: f.name, reason: c.reason }));
      continue;
    }
    pasted.push({ name: sanitizeName(f.name.replace(/\.[^.]*$/, ""), t("参加者{n}", { n: pasted.length + 1 })), code: c.code });
    added++;
  }
  savePasted();
  renderEntries();
  setMsg("add-msg", t("{n}人を追加しました。", { n: added }) + (bad.length ? SPX + t("読み込めなかったもの：{list}", { list: bad.slice(0, 3).join(pick("／", " / ")) }) : ""));
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- 設定
function readInt(id, min, max, fallback) {
  const v = Math.floor(Number($(id).value));
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

// ---------------------------------------------------------------- 結果の表示
const fmtTime = (ms) => {
  if (ms === null || !Number.isFinite(ms)) return t("計算中");
  const s = Math.round(ms / 1000);
  return s < 60 ? t("{s}秒", { s }) : t("{m}分{s}秒", { m: Math.floor(s / 60), s: String(s % 60).padStart(2, "0") });
};
const signed = (v) => (v > 0 ? "+" + v : String(v));

// 全部の対局がそろっているラウンドの数（上から順に、そろっている分だけ）
function fullRounds(run) {
  const n = run.entries.length;
  const perRound = n * (n - 1);
  const counts = new Map();
  for (const r of run.results) counts.set(r.round, (counts.get(r.round) || 0) + 1);
  let k = 0;
  while (perRound > 0 && counts.get(k) === perRound) k++;
  return k;
}

function renderResults() {
  const run = lastRun;
  if (!run || run.results.length === 0) return;
  $("results").hidden = false;
  const ids = run.entries.map((e) => e.id);
  const nameOf = Object.fromEntries(run.entries.map((e) => [e.id, e.name]));
  const done = fullRounds(run);
  // 集計に使うのは、全部の対局がそろったラウンドだけ（先手・後手が釣り合う）。最初のラウンドも終わっていないときは、あるぶんだけ。
  const used = done > 0 ? run.results.filter((r) => r.round < done) : run.results;
  $("results-note").textContent =
    done > 0
      ? t("集計：{done}ラウンド（{n}局）。", { done, n: used.length }) + (run.finished ? "" : SPX + t("途中の結果です。終わったラウンドだけで集計しています。")) + (done < run.totalRounds && run.finished ? SPX + t("（止めたので、予定の{total}ラウンドのうち{done}ラウンドまで）", { total: run.totalRounds, done }) : "")
      : t("最初のラウンドが終わる前の結果です（{n}局）。先手・後手が釣り合っていないので、参考程度に見てください。", { n: used.length });
  const { stats, cells } = summarize(used, ids);
  const ratings = fitRatings(cells, ids);
  const ordered = rank(stats, ratings);

  // 順位表
  const tbl = $("standings");
  tbl.textContent = "";
  const head = el("tr");
  for (const [h, left] of [["順位", false], ["名前", true], ["得点", false], ["勝-分-負", false], ["勝率", false], ["レーティング", false], ["平均石差", false], ["時間切れ", false], ["エラー", false], ["打てない手", false], ["備考", true]]) {
    const th = el("th", left ? "tn-left" : "", t(h));
    head.appendChild(th);
  }
  tbl.appendChild(head);
  let prevPoints = null;
  let prevRank = 0;
  ordered.forEach((s, i) => {
    const rankNo = prevPoints === s.points ? prevRank : i + 1;
    prevPoints = s.points;
    prevRank = rankNo;
    const tr = el("tr", run.disqualified[s.id] ? "tn-dq" : "");
    const cell = (text, cls) => tr.appendChild(el("td", cls || "", text));
    cell(String(rankNo));
    cell(nameOf[s.id], "tn-left");
    cell(String(s.points));
    cell(`${s.w}-${s.d}-${s.l}`);
    cell(s.games ? `${Math.round((s.points / s.games) * 100)}%` : "-");
    cell(String(Math.round(ratings[s.id])));
    cell(s.marginGames ? signed(Math.round((s.marginSum / s.marginGames) * 10) / 10) : "-");
    cell(String(s.timeout), s.timeout ? "tn-fail" : "");
    cell(String(s.error), s.error ? "tn-fail" : "");
    cell(String(s.illegal), s.illegal ? "tn-fail" : "");
    // 備考：失格の理由、反則負けの数、そして、直近の失敗の説明（文法エラーなどの理由が、講師にも分かるように）
    const why = [];
    if (run.disqualified[s.id]) why.push(run.disqualified[s.id]);
    else if (s.forfeits) why.push(t("{n}局が反則負け", { n: s.forfeits }));
    const msg = run.messages && run.messages[s.id];
    if (msg && s.timeout + s.error + s.illegal > 0) why.push(t("最後の失敗：{msg}", { msg: String(msg).slice(0, 80) }));
    cell(why.join("　"), "tn-left");
    tbl.appendChild(tr);
  });

  // 勝率の表（順位の順）
  const m = $("matrix");
  m.textContent = "";
  const mh = el("tr");
  mh.appendChild(el("th", "", ""));
  for (const s of ordered) mh.appendChild(el("th", "", nameOf[s.id]));
  m.appendChild(mh);
  for (const a of ordered) {
    const tr = el("tr");
    tr.appendChild(el("th", "tn-left", nameOf[a.id]));
    for (const b of ordered) {
      if (a.id === b.id) {
        tr.appendChild(el("td", "tn-self", "−"));
        continue;
      }
      const c = cells[a.id][b.id];
      const n = c.w + c.d + c.l;
      const td = el("td", "", n ? `${c.w}-${c.d}-${c.l}` : "");
      if (n) {
        td.style.background = cellColor((c.w + 0.5 * c.d) / n - 0.5, 0.5);
        td.title = t("{a} から見た {b} との成績：{n}局", { a: nameOf[a.id], b: nameOf[b.id], n });
      }
      tr.appendChild(td);
    }
    m.appendChild(tr);
  }

  // 相性が目立つ組（局数と、偶然とは言いにくい度合いが、十分なものだけ。勝敗の数を、そのまま示す）
  const box = $("upsets");
  box.textContent = "";
  const ups = findUpsets(cells, ordered.map((s) => s.id), { minGames: 20, minShare: 0.6, minZ: 3 });
  if (ups.length > 0) {
    const wrap = el("div", "tn-upsets");
    wrap.appendChild(el("h3", "", t("順位が下なのに、勝ち越している組")));
    const ul = el("ul");
    for (const u of ups.slice(0, 8)) ul.appendChild(el("li", "", t("{winner} は、順位が上の {loser} に、{w}勝{d}分{l}敗（{n}局）", { winner: nameOf[u.winner], loser: nameOf[u.loser], w: u.w, d: u.d, l: u.l, n: u.n })));
    wrap.appendChild(ul);
    wrap.appendChild(el("p", "tn-note", t("参加者が多いと、偶然で出る組もあります。局数を増やして、同じ組が出るかを確かめてみてください。")));
    box.appendChild(wrap);
  }

  // 対局の一覧（新しい順に、最大300局）
  const g = $("games");
  g.textContent = "";
  const gh = el("tr");
  for (const h of ["ラウンド", "先手（黒）", "後手（白）", "結果", "棋譜"]) gh.appendChild(el("th", "", t(h)));
  g.appendChild(gh);
  const recent = [...run.results].sort((x, y) => (x.round - y.round) || (x.id < y.id ? -1 : 1)).slice(-300).reverse();
  for (const r of recent) {
    const tr = el("tr");
    tr.appendChild(el("td", "", String(r.round + 1)));
    tr.appendChild(el("td", "", nameOf[r.black]));
    tr.appendChild(el("td", "", nameOf[r.white]));
    tr.appendChild(el("td", "", r.walkover ? t("不戦（失格）") : r.forfeit ? t("{name} の反則負け", { name: nameOf[r.forfeit === 1 ? r.black : r.white] }) : r.diff > 0 ? t("黒の勝ち（+{n}）", { n: r.diff }) : r.diff < 0 ? t("白の勝ち（+{n}）", { n: -r.diff }) : t("引き分け")));
    const td = el("td");
    if (r.record) {
      const code = el("span", "tn-code", r.record);
      code.title = r.record;
      td.appendChild(code);
      const copy = el("button", "btn btn-secondary btn-sm", t("コピー"));
      copy.type = "button";
      copy.style.marginLeft = "0.4rem";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(r.record);
          copy.textContent = t("コピーした");
        } catch (e) {
          copy.textContent = t("コピーできません");
        }
      });
      td.appendChild(copy);
    }
    tr.appendChild(td);
    g.appendChild(tr);
  }
}

let renderTimer = null;
function scheduleRender() {
  if (renderTimer) return;
  renderTimer = setTimeout(() => {
    renderTimer = null;
    renderResults();
  }, 300);
}

// ---------------------------------------------------------------- 大会の実行
function setRunning(flag) {
  running = flag;
  $("start").disabled = flag;
  $("stop").disabled = !flag;
  for (const e of document.querySelectorAll(".tn-card input, .tn-card select, .tn-card textarea")) e.disabled = flag;
  for (const b of ["add-links", "export-entries", "clear-entries"]) $(b).disabled = flag;
  const bs = $("board_size");
  if (bs) bs.disabled = flag;
  if (!flag) renderEntries(); // 自分のAIの欄などの、有効・無効を戻す
}

async function start() {
  if (running) return;
  const entries = currentEntries();
  updatePlan(entries.length); // 設定の数字を、あらためて読み直して、予定の局数の表示を新しくする
  if (entries.length < 2) {
    setMsg("plan-msg", t("2人以上が必要です。"));
    return;
  }
  const options = {
    rounds: readInt("s-rounds", 1, 200, 10),
    openingPlies: readInt("s-opening", 0, 12, 4),
    policy: $("s-policy").value === "forfeit" ? "forfeit" : "random",
    maxTimeouts: readInt("s-timeouts", 1, 1000, 8),
    maxFailures: readInt("s-failures", 1, 10000, 30),
    maxConcurrent: readInt("s-concurrent", 1, 32, 2),
    seed: readInt("s-seed", 0, 4294967295, 1),
  };
  const timeoutMs = Number($("s-limit").value) || 3000;
  stopRequested = false;
  $("run-warn").hidden = true;
  $("progress-wrap").hidden = false;
  $("progress-bar").style.width = "0%";
  $("progress-text").textContent = t("準備しています…");
  $("results").hidden = true;
  players = entries.map((e) => createWorkerPlayer(e, { timeoutMs, size: SIZE }));
  const playerById = Object.fromEntries(players.map((p) => [p.id, p]));
  lastRun = { entries, results: [], disqualified: {}, completedRounds: 0, totalRounds: options.rounds, options, finished: false };
  setRunning(true);
  const fatal = () => players.find((p) => p.loadError);
  let out;
  try {
    out = await runTournament({
      entries,
      options,
      makePlayer: (e) => playerById[e.id],
      onGame: (res) => {
        lastRun.results.push(res);
        scheduleRender();
      },
      onProgress: (p) => {
        lastRun.disqualified = p.disqualified;
        $("progress-bar").style.width = `${Math.round((p.done / p.total) * 100)}%`;
        $("progress-text").textContent = t("完了 {done} / {total}局（{round}ラウンド目）　経過 {elapsed}　残り 約 {eta}", { done: p.done, total: p.total, round: p.round + 1, elapsed: fmtTime(p.elapsedMs), eta: fmtTime(p.etaMs) });
        const dq = Object.entries(p.disqualified);
        if (dq.length) {
          const nameOf = Object.fromEntries(entries.map((e) => [e.id, e.name]));
          $("run-warn").hidden = false;
          $("run-warn").textContent = t("失格：") + SPX + dq.map(([id, why]) => t("{name}（{why}）", { name: nameOf[id], why })).join(pick("、", ", "));
        }
      },
      isCancelled: () => stopRequested || !!fatal(),
    });
  } catch (e) {
    out = null;
    $("run-warn").hidden = false;
    $("run-warn").textContent = t("大会の途中でエラーが起きました：") + SPX + (e && e.message ? e.message : e);
  }
  // 失敗の説明を残してから、Worker を、すべて終了させる
  lastRun.messages = Object.fromEntries(players.map((p) => [p.id, p.lastMessage]));
  for (const p of players) p.dispose();
  const f = fatal();
  if (out) {
    lastRun.disqualified = out.disqualified;
    lastRun.completedRounds = out.completedRounds;
    lastRun.finished = true;
  }
  setRunning(false);
  if (f) {
    $("run-warn").hidden = false;
    $("run-warn").textContent = t("AIを動かす部品（Worker）を読み込めなかったので、大会を止めました。ファイルを直接開いている場合は、サーバー経由（http://）で開いてください。") + (f.loadError ? SPX + t("（{detail}）", { detail: f.loadError }) : "");
  }
  $("progress-text").textContent = (out && out.cancelled ? t("止めました。") : t("終わりました。")) + t(" 経過 {elapsed}", { elapsed: fmtTime(out ? out.elapsedMs : 0) });
  if (renderTimer) {
    clearTimeout(renderTimer);
    renderTimer = null;
  }
  renderResults();
}

function stop() {
  if (!running) return;
  stopRequested = true;
  // 実行中の依頼も取り消す（制限時間いっぱい待たされないように）
  for (const p of players) p.abort();
  $("progress-text").textContent = t("止めています…");
}

// ---------------------------------------------------------------- 盤の大きさ
// 見出しの横に、盤の大きさの選択肢を置く（変えると、ページを開き直す。主ページと同じ）。8×8 のときは、注意書きを出して、ほかのページへのリンクも 8×8 にする。
function setupBoardSize() {
  const h1 = document.querySelector(".tn-title");
  if (h1) {
    const sel = document.createElement("select");
    sel.className = "tn-input";
    sel.id = "board_size";
    sel.style.cssText = "width:auto;margin-left:1rem;font-size:0.9rem;vertical-align:middle";
    sel.setAttribute("aria-label", t("盤の大きさ"));
    sel.appendChild(new Option(t("6×6（授業用）"), "6"));
    sel.appendChild(new Option(t("8×8（試作）"), "8"));
    sel.value = String(SIZE);
    sel.addEventListener("change", () => {
      if (running) {
        sel.value = String(SIZE);
        return;
      }
      const url = new URL(location.href);
      if (sel.value === "6") url.searchParams.delete("size");
      else url.searchParams.set("size", sel.value);
      url.hash = "";
      location.href = url.toString();
    });
    h1.appendChild(sel);
  }
  const note = $("size-note");
  if (SIZE === 8) {
    if (note) {
      note.hidden = false;
      note.textContent = t("8×8 の大会です。友だちのAIも、8×8 で書いたコードを使ってください（6×6 用のコードは、盤の大きさが合わず、エラーや反則負けになります）。");
    }
    const mlNote = $("ml-note");
    if (mlNote) mlNote.textContent = t("MCTS＝ランダムに最後まで打つのを、何度も繰り返して決める。NN＝Lv.6の対局から学習したニューラルネット（空き14以下は、最後まで読み切る）。");
    // 主ページへのリンクは、8×8 のまま
    for (const a of document.querySelectorAll("a.navbar-brand, a.nav-link")) {
      const href = a.getAttribute("href");
      if (href === "./") a.setAttribute("href", "./?size=8");
    }
  }
}

// ---------------------------------------------------------------- 起動
function init() {
  setupBoardSize();
  const sl = $("sample-list");
  for (const n of SAMPLE_NAMES) {
    const label = el("label", "tn-check");
    const cb = el("input");
    cb.type = "checkbox";
    cb.id = "sample-" + n;
    cb.checked = true;
    cb.addEventListener("change", renderEntries);
    label.append(cb, document.createTextNode(" " + sampleLabel(n)));
    sl.appendChild(label);
  }
  const ml = $("ml-list");
  for (const m of ML_ENTRIES) {
    const label = el("label", "tn-check");
    const cb = el("input");
    cb.type = "checkbox";
    cb.id = "ml-" + m.mlName;
    cb.checked = false;
    cb.addEventListener("change", renderEntries);
    label.append(cb, document.createTextNode(" " + m.label));
    ml.appendChild(label);
  }
  $("use-mine").addEventListener("change", renderEntries);
  $("mine-name").addEventListener("input", renderEntries);
  $("add-links").addEventListener("click", () => addLinks());
  $("add-files").addEventListener("change", async (ev) => {
    await addFiles(ev.target.files);
    ev.target.value = "";
  });
  $("clear-entries").addEventListener("click", () => {
    if (pasted.length && confirm(t("貼り付けたAI（友だちのAI）を、全部消します。よろしいですか？"))) {
      pasted = [];
      savePasted();
      renderEntries();
    }
  });
  $("export-entries").addEventListener("click", () => {
    download("reversi-ai-entries.json", JSON.stringify({ version: 1, entries: pasted }, null, 1), "application/json");
  });
  $("import-entries").addEventListener("change", async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const list = Array.isArray(data && data.entries) ? data.entries : [];
      let added = 0;
      for (const x of list) {
        if (currentEntries().length >= MAX_ENTRIES) break;
        if (x && typeof x.code === "string" && x.code.trim() && x.code.length <= MAX_CODE_CHARS) {
          pasted.push({ name: sanitizeName(x.name, t("参加者{n}", { n: pasted.length + 1 })), code: x.code });
          added++;
        }
      }
      savePasted();
      renderEntries();
      setMsg("add-msg", t("{n}人を読み込みました。", { n: added }));
    } catch (e) {
      setMsg("add-msg", t("ファイルを読み込めませんでした（保存した参加者のファイルを選んでください）。"));
    }
  });
  $("s-concurrent").addEventListener("input", () => {
    concurrentTouched = true;
  });
  $("s-rounds").addEventListener("input", () => updatePlan(currentEntries().length));
  $("s-seed").value = String(Math.floor(Math.random() * 1e9));
  $("start").addEventListener("click", () => start());
  $("stop").addEventListener("click", stop);
  $("copy-table").addEventListener("click", async () => {
    const rows = [...$("standings").rows].map((r) => [...r.cells].map((c) => c.textContent).join("\t")).join("\n");
    try {
      await navigator.clipboard.writeText(rows);
      setMsg("copy-msg", t("コピーしました。"));
    } catch (e) {
      setMsg("copy-msg", t("コピーできませんでした。表を選んで、コピーしてください。"));
    }
  });
  // 実行中や、結果が出ているあいだにページを離れると、結果が消える：警告する
  window.addEventListener("beforeunload", (ev) => {
    if (running || (lastRun && lastRun.results.length > 0)) {
      ev.preventDefault();
      ev.returnValue = "";
    }
  });
  loadPasted();
  renderEntries();
}

init();
