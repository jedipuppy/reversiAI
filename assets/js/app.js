// 画面の動き（canvas の描画、ボタン、対局の進行）。ゲームのルールは game.js と engine/ にある。
// index.html の onclick="restart()" などから呼ばれる関数は、一番下で window に置いている。
import { engine, SIZE, setBoardSize, startPosition, play, parseRecord, result } from "./game.js";
import { sampleCode, sampleNamesFor, sampleLabel } from "./engine/samples.js";
import { AIRunner } from "./ai-runner.js";
import { createBreakdownPanel, createShareBar, createReviewPanel } from "./lesson/panels.js";
import { REVIEW_MAX_BY_SIZE, reviewTargets, computeLosses, biggestLosses } from "./lesson/review.js";
import { payloadFromHash, decodeShare, buildShareUrl, createAutosave, chooseInitialCode, normalizeNewlines, getLocalStorage, storageKeyFor } from "./lesson/share.js";
import { deriveBreakdown } from "./lesson/breakdown.js";
import { createHeatmapPanel } from "./lesson/heatmap.js";
import { createMissionsPanel } from "./lesson/missions-panel.js";
import { createSamplePanel } from "./lesson/sample-panel.js";
import { t, SP, isEnglish, withLang } from "./i18n.js";

// ---------------------------------------------------------------- 盤の大きさ
// 盤の大きさは、ページを開くときに、URL の ?size=8 で決まる（ないときは 6×6）。変えるときは、ページを開き直す（右の「盤の大きさ」）。
// 8×8 は試作：自分のAI・サンプルAI（Lv.1〜6）・解析・振り返り・ミッションが使える。機械学習のNNは、6×6 用と 8×8 用がある。
const urlSize = (() => {
  try {
    return Number(new URLSearchParams(location.search).get("size"));
  } catch (e) {
    return 6;
  }
})();
setBoardSize(urlSize === 8 ? 8 : 6);
const REVIEW_MAX_EMPTIES = REVIEW_MAX_BY_SIZE[SIZE];

// ---------------------------------------------------------------- 設定・状態
const NUMSIZE = 20; // 盤の外側の、A〜 と 1〜 の幅
const COLS = Array.from({ length: SIZE }, (_, i) => String.fromCharCode(65 + i));
const ROWS = Array.from({ length: SIZE }, (_, i) => String(i + 1));

let delayMs = 700; // AIが打つまでの待ち時間
let endDelayMs = 1000; // AI同士の対局が終わってから、次を始めるまでの時間
const roles = { 1: "0", "-1": "0" }; // 黒・白を誰が打つか。"0"=人間、"original"=自分のAI、"AI1"〜=サンプル
let positions = [startPosition()]; // 局面の並び。positions[0] が初期局面
let cursor = 0; // いま表示している局面
let gen = 0; // 対局の世代。設定・巻き戻し・次の対局などで増える。古い世代の処理は、結果を捨てる
let thinking = false; // AIが考えている間は、盤のクリックを受け付けない
let hover = { r: -1, c: -1 };
let overlay = null; // 解析の結果 { pos, evals: Map(マス番号 -> 値) }
const stats = { black: 0, white: 0, draw: 0 };
let noticeSource = "";

const gameRunner = new AIRunner();
// 機械学習のNN（Lv.6の対局から学んだネットワーク）。サンプルAI・自分のAIとは、別の Worker で動かす（最初に使うときに作る）。
// 6×6 は6手読み、8×8 は5手読み（1手の時間を、Lv.6 めいじん と同じくらいにするため）。名前の数字は、読む手数。
const NN_DEPTH = SIZE === 6 ? 6 : 5;
const NN_ROLE = `NNL${NN_DEPTH}`;
const NN_LABEL = SIZE === 6 ? t("NN（機械学習・6手読み）") : t("NN（機械学習・5手読み）");
const nnWorkerUrl = new URL(withLang(new URL("./ml/ml-worker.js", import.meta.url)));
nnWorkerUrl.searchParams.set("model", SIZE === 6 ? "nnl" : "nnl8"); // 先に、ネットワークのデータを読み込ませる
let nnRunner = null;
const runnerFor = (role) => (role === NN_ROLE ? nnRunner || (nnRunner = new AIRunner({ workerUrl: nnWorkerUrl })) : gameRunner);
function cancelGameRunners() {
  gameRunner.cancel();
  if (nnRunner) nnRunner.cancel();
}
const analysisRunner = new AIRunner();
const reviewRunner = new AIRunner({ timeoutMs: 15000 }); // 振り返りの完全読み（1局面ごと）

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
let cssSize = 0;
let block = 0;

const cur = () => positions[cursor];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const roleLabel = (r) => (r === "original" ? t("自分のAI") : r === NN_ROLE ? NN_LABEL : r.startsWith("AI") ? sampleLabel(r) : t("人間"));

// 黒番・白番・解析の選択肢に、サンプルAIを足す（呼び名は、engine/samples.js の1か所で決まる）
function fillSampleOptions() {
  for (const name of ["black_role", "white_role"]) {
    const sel = document.Preference[name];
    for (const id of sampleNamesFor(SIZE)) sel.appendChild(new Option(sampleLabel(id), id));
    sel.appendChild(new Option(NN_LABEL, NN_ROLE));
  }
  const ana = document.Control.ana_role;
  for (const id of sampleNamesFor(SIZE)) ana.appendChild(new Option(sampleLabel(id), id));
}
fillSampleOptions();

// 「盤の大きさ」の選択（対戦設定の見出しの横）。選ぶと、書きかけのコードを保存して、その大きさでページを開き直す。
let flushSave = () => {}; // エディタに、コードを読み込み終わってから、本物になる
function addSizeSelector() {
  const h5 = document.querySelector("form[name=Preference] h5");
  if (!h5) return;
  const sel = document.createElement("select");
  sel.className = "custom-select custom-select-sm w-auto ml-3";
  sel.setAttribute("aria-label", t("盤の大きさ"));
  sel.id = "board_size";
  sel.appendChild(new Option(t("6×6（授業用）"), "6"));
  sel.appendChild(new Option(t("8×8（試作）"), "8"));
  sel.value = String(SIZE);
  sel.addEventListener("change", () => {
    flushSave();
    const url = new URL(location.href);
    if (sel.value === "6") url.searchParams.delete("size");
    else url.searchParams.set("size", sel.value);
    url.hash = "";
    location.href = url.toString();
  });
  h5.appendChild(sel);
}
addSizeSelector();
// 8×8 のときは、大会ページへのリンクも 8×8 にする
if (SIZE === 8) {
  for (const a of document.querySelectorAll("a.nav-link")) if (a.getAttribute("href") === "tournament.html") a.setAttribute("href", "tournament.html?size=8");
}
const randomSeed = () =>
  window.crypto && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 4294967296);

// ---------------------------------------------------------------- お知らせ欄（canvas の下）
function noticeEl() {
  let el = document.getElementById("notice");
  if (!el) {
    el = document.createElement("div");
    el.id = "notice";
    el.setAttribute("role", "status"); // 見た目は assets/css/style.css の #notice
    canvas.insertAdjacentElement("afterend", el);
  }
  return el;
}
function setNotice(text, source = "") {
  noticeEl().textContent = text;
  noticeSource = text ? source : "";
}
function clearNoticeFrom(source) {
  if (noticeSource && noticeSource === source) setNotice("");
}

// 授業用のパネル。作れなかったときは、何も出さずに、対局は普通に続ける。
let breakdownPanel = null;
try {
  breakdownPanel = createBreakdownPanel(document.Control); // ボタンと棋譜の下（ボタンが動かないように）
} catch (e) {
  console.warn("breakdown panel failed", e);
}
// 対局の振り返り（棋譜の最後の局面の、最善の石数差のグラフ）。ボタンを押したときだけ計算する。
let reviewPanel = null;
let reviewToken = 0;
const reviewCache = new WeakMap(); // 局面 -> 読み切った値
try {
  reviewPanel = createReviewPanel({ anchor: breakdownPanel ? breakdownPanel.root : document.Control, onStart: () => startReview(), maxEmpties: REVIEW_MAX_EMPTIES });
} catch (e) {
  console.warn("review panel failed", e);
}
function clearReview() {
  reviewToken++;
  reviewRunner.cancel();
  if (reviewPanel) reviewPanel.clear();
}
async function startReview() {
  if (!reviewPanel) return;
  const snap = positions.slice();
  const token = ++reviewToken;
  const targets = reviewTargets(snap, REVIEW_MAX_EMPTIES);
  if (targets.length === 0) {
    reviewPanel.message(t("空きマスが{n}個以下の局面が、まだありません。対局がもう少し進んでから、押してください。", { n: REVIEW_MAX_EMPTIES }));
    return;
  }
  const values = new Array(snap.length).fill(null);
  const t0 = performance.now();
  let note = "";
  reviewPanel.begin(targets.length);
  let done = 0;
  // 終局に近い局面（読み切りが速い）から、後ろ向きに求める。時間切れ・失敗したら、そこまでの分で止める。
  for (const i of targets) {
    if (token !== reviewToken) return;
    if (performance.now() - t0 > 30000) {
      note = t("時間がかかりすぎたので、途中までにしました。");
      break;
    }
    const pos = snap[i];
    let v = reviewCache.get(pos);
    if (v === undefined) {
      const res = await reviewRunner.run({ kind: "solve", board: Array.from(pos.board), turn: pos.turn });
      if (token !== reviewToken || res.kind === "cancelled") return;
      if (!res.ok) {
        note = res.kind === "timeout" ? t("読み切りに時間がかかりすぎたので、途中までにしました。") : res.message;
        break;
      }
      v = res.value;
      reviewCache.set(pos, v);
    }
    values[i] = v;
    reviewPanel.progress(++done, targets.length);
  }
  if (token !== reviewToken) return;
  const losses = computeLosses(snap, values);
  reviewPanel.show({ positions: snap, values, losses, losers: biggestLosses(snap, losses, 5), note, seconds: (performance.now() - t0) / 1000 });
}
function clearOverlay() {
  overlay = null;
  if (breakdownPanel) breakdownPanel.clear();
}

// ---------------------------------------------------------------- CodeMirror（自分のAIのコード）
const editor = CodeMirror.fromTextArea(document.CodingForm.AIfunc, {
  lineNumbers: true,
  mode: "javascript",
  theme: "stardust",
});
editor.setSize(null, 700);
// 評価盤エディタ（コードの boardScore と、双方向につながる）。作れなかったときは、何も出さない。
let heatmap = null;
try {
  heatmap = createHeatmapPanel({ editor, mountBefore: editor.getWrapperElement(), size: SIZE });
} catch (e) {
  console.warn("score board editor failed", e);
}

// 自分のAIの、自動保存・共有リンク・ひな形に戻す。
//   読み込む順番：共有リンク → 自動保存 → ひな形。読み込みが終わるまで（editorReady）、AIは「自分のAI」を使わない。
//   共有リンクのコードは、エディタに読み込むだけ（実行はしない）。
let templateCode = "";
const autosave = createAutosave(getLocalStorage(), storageKeyFor(SIZE)); // 取り出せない設定（Cookie 全ブロックなど）でも、盤は動く
try {
  createShareBar({
    mountBefore: heatmap ? heatmap.root : editor.getWrapperElement(),
    getShareUrl: () => buildShareUrl(editor.getValue(), location.origin + location.pathname + location.search),
    onReset() {
      if (!confirm(t("いまのコードは消えて、ひな形に戻ります。よろしいですか？"))) return false;
      editor.setValue(templateCode);
      editor.clearHistory();
      autosave.clear();
      return true;
    },
  });
} catch (e) {
  console.warn("share bar failed", e);
}

// ミッション（サンプルAIに勝ち越すステージ）。6×6 と 8×8（しきい値は、盤の大きさごとに測った）。作れなかったら、何も出さない。
try {
  createMissionsPanel({
    size: SIZE,
    mount: document.querySelector(".codingarea"),
    storage: getLocalStorage(),
    getCode: () => editor.getValue(),
    setCode: (text) => {
      editor.setValue(text);
      editor.clearHistory();
    },
  });
} catch (e) {
  console.warn("missions panel failed", e);
}

// サンプルAIのコード。作れなかったら、何も出さない。
try {
  createSamplePanel({
    size: SIZE,
    mount: document.querySelector(".codingarea"),
    setCode: (text) => {
      editor.setValue(text);
      editor.clearHistory();
    },
  });
} catch (e) {
  console.warn("sample panel failed", e);
}

const editorReady = (async () => {
  try {
    // 改行は LF にそろえる（CodeMirror は LF で返す。ひな形が CRLF のサーバーでも、「ひな形のまま」を見分けるため）
    templateCode = normalizeNewlines(await (await fetch(new URL((SIZE === 6 ? "./othello-AI" : `./othello-AI-${SIZE}`) + (isEnglish ? ".en" : "") + ".js", import.meta.url))).text());
  } catch (e) {
    setNotice(t("AIのひな形（othello-AI.js）を読み込めませんでした。"));
    return;
  }
  const payload = payloadFromHash(location.hash);
  const shared = payload === null ? null : await decodeShare(payload);
  if (shared && shared.ok) shared.code = normalizeNewlines(shared.code);
  const saved = autosave.load();
  const { code, from } = chooseInitialCode({
    template: templateCode,
    shared,
    saved,
    // 保存してある自分のAIを、上書きしてよいか確かめる
    confirmOverwrite: () => confirm(t("共有リンクのAIを読み込みます。いま保存されている、あなたのAIは上書きされます。よろしいですか？")),
  });
  editor.setValue(code);
  editor.clearHistory(); // 読み込み直後に「元に戻す」を押しても、空にならないように
  if (payload !== null) history.replaceState(null, "", location.pathname + location.search); // リンクの #... は、読み込んだら消す
  if (from === "shared") {
    // 受け入れたコードは、すぐ保存する（リンクの #... は消すので、保存しないと、再読み込みで失われる）。
    // 保存してあった自分のAIの上書きは、上で確認済み。
    autosave.save(code, templateCode);
    // 共有リンクのコードは、確認してから使ってもらう：黒・白を「人間」に戻して、AIが勝手に動かないようにする
    document.Preference.black_role.value = "0";
    document.Preference.white_role.value = "0";
    applySettings();
    gen++;
    cancelGameRunners();
    thinking = false;
    setNotice(t("共有リンクのAIを読み込みました。まだ動かしていません。内容を確認してから、「自分のAI」を選んで使ってください。"), "share");
  } else if (shared && !shared.ok) {
    setNotice(t("共有リンクを読み込めませんでした（{reason}）。", { reason: shared.message }), "share");
  } else if (from === "saved") {
    setNotice(t("前回の、自分のAIのコードを読み込みました（ひな形に戻すときは「ひな形に戻す」）。"), "share");
  }
  // 保存は、読み込みが終わってから始める（空のエディタで、保存してあるコードを上書きしないため）
  flushSave = () => autosave.save(editor.getValue(), templateCode); // 盤の大きさを変えるときに、すぐ保存する
  let saveTimer = null;
  editor.on("change", () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => autosave.save(editor.getValue(), templateCode), 500);
  });
})();

// ---------------------------------------------------------------- 描画
function layout() {
  const area = document.getElementsByClassName("boardarea")[0];
  // 広い画面では、昔と同じ「枠の幅の0.8倍」。スマホ幅（576px未満）では、枠の中の幅いっぱいに使う。
  const cs = getComputedStyle(area);
  const inner = area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const frac = window.innerWidth < 576 ? 1 : 0.8;
  cssSize = Math.max(220, Math.floor(Math.min(inner, area.clientWidth * frac)));
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = cssSize + "px";
  canvas.style.height = cssSize + "px";
  canvas.width = Math.round(cssSize * dpr);
  canvas.height = Math.round(cssSize * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  block = (cssSize - NUMSIZE - 1) / SIZE;
  draw();
}

function center(idx) {
  const r = Math.floor(idx / SIZE);
  const c = idx % SIZE;
  return [NUMSIZE + c * block + block / 2, NUMSIZE + r * block + block / 2];
}

function disc(x, y, fill, alpha = 1) {
  ctx.beginPath();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.strokeStyle = "#2A2730";
  ctx.arc(x, y, (block / 2) * 0.8, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function draw() {
  const pos = cur();
  ctx.clearRect(0, 0, cssSize, cssSize);

  // 罫線
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(42, 39, 48, 0.7)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= SIZE; i++) {
    const p = Math.round(NUMSIZE + i * block) + 0.5;
    ctx.moveTo(p, NUMSIZE);
    ctx.lineTo(p, NUMSIZE + SIZE * block);
    ctx.moveTo(NUMSIZE, p);
    ctx.lineTo(NUMSIZE + SIZE * block, p);
  }
  ctx.stroke();

  // 石
  for (let idx = 0; idx < SIZE * SIZE; idx++) {
    const v = pos.board[idx];
    if (v === 0) continue;
    const [x, y] = center(idx);
    disc(x, y, v === 1 ? "#26232B" : "#FFFDF7");
  }

  // 置ける場所（次に打つ側の石の色の、うすい丸）
  let hoverLegal = false;
  const legal = pos.over ? [] : engine.legalMoves(pos.board, pos.turn);
  for (const idx of legal) {
    const r = Math.floor(idx / SIZE);
    const c = idx % SIZE;
    const isHover = !thinking && r === hover.r && c === hover.c;
    if (isHover) hoverLegal = true;
    const [x, y] = center(idx);
    disc(x, y, pos.turn === 1 ? "#26232B" : "#FFFDF7", isHover ? 0.6 : 0.33);
  }
  canvas.style.cursor = hoverLegal ? "pointer" : "default";

  // 直前に打った場所の印
  if (pos.move >= 0) {
    const [x, y] = center(pos.move);
    ctx.beginPath();
    ctx.fillStyle = "#E4572E";
    ctx.arc(x, y, Math.max(2, block * 0.08), 0, 2 * Math.PI);
    ctx.fill();
  }

  // 解析の数字
  if (overlay && overlay.pos === pos) {
    ctx.font = `${Math.round(block * 0.5)}px sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = "#FFFDF7";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(42, 39, 48, 0.75)";
    for (const [idx, v] of overlay.evals) {
      const [x, y] = center(idx);
      const label = String(Math.floor(v));
      ctx.strokeText(label, x, y);
      ctx.fillText(label, x, y);
    }
  }

  // 盤の外側（A〜F、1〜6）
  ctx.beginPath();
  ctx.fillStyle = "#E8DFC8";
  ctx.rect(0, 0, cssSize, NUMSIZE);
  ctx.rect(0, 0, NUMSIZE, cssSize);
  ctx.fill();
  ctx.font = `${NUMSIZE}px sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillStyle = "#4F4956";
  for (let i = 0; i < SIZE; i++) {
    ctx.fillText(COLS[i], NUMSIZE + (i + 0.5) * block, NUMSIZE * 0.5);
    ctx.fillText(ROWS[i], NUMSIZE * 0.5, NUMSIZE + (i + 0.5) * block);
  }
}

function updateLog() {
  const el = document.getElementById("log");
  el.textContent = "";
  for (let i = 1; i < positions.length; i++) {
    const s = document.createElement("span");
    s.textContent = engine.moveToString(positions[i].move);
    if (i === cursor) {
      s.style.color = "#B4546F";
      s.style.fontWeight = "700";
    }
    el.appendChild(s);
  }
}

function updateScore() {
  const total = stats.black + stats.white + stats.draw;
  const pct = (n) => (total === 0 ? 100 / 3 : (n / total) * 100) + "%";
  const set = (id, n, label) => {
    const el = document.getElementById(id);
    el.style.width = pct(n);
    el.textContent = t("{label} {n}回", { label, n });
  };
  set("black_wins", stats.black, t("黒"));
  set("draws", stats.draw, t("引き分け"));
  set("white_wins", stats.white, t("白"));
}

// 表示している局面が「パスのあと」なら、そのことをお知らせ欄に出す（打った直後でも、戻る・進む・棋譜の読み込みでも）
function updatePassNotice() {
  const pos = cur();
  if (pos.passed) {
    // ほかのお知らせ（エラーなど）が出ているときは、それを消さない
    // 「前回のコードを読み込みました」などの案内（share）は、パスのお知らせに譲る
    if (!noticeSource || noticeSource === "pass" || noticeSource === "share") setNotice(t("{who}は打てる場所がないので、パスしました。", { who: pos.passed === 1 ? t("黒") : t("白") }), "pass");
  } else clearNoticeFrom("pass");
}

function refresh() {
  updateLog();
  draw();
  updatePassNotice();
}

// ---------------------------------------------------------------- 手を打つ
function commit(next) {
  clearNoticeFrom("share"); // 起動時の案内は、最初の1手で消す
  positions.length = cursor + 1; // 巻き戻した後に打ったら、そこから先は新しい枝になる
  positions.push(next);
  cursor = positions.length - 1;
  clearOverlay();
  refresh();
  if (next.over) onGameOver(next);
}

function onGameOver(pos) {
  const d = result(pos);
  if (d > 0) stats.black++;
  else if (d < 0) stats.white++;
  else stats.draw++;
  updateScore();
  // AI同士の対局は、少し待って自動で次の対局を始める
  if (roles[1] !== "0" && roles[-1] !== "0") {
    const g = gen;
    setTimeout(() => {
      if (g === gen) newGame();
    }, endDelayMs);
  }
}

function newGame() {
  clearReview();
  gen++;
  cancelGameRunners();
  thinking = false;
  positions = [startPosition()];
  cursor = 0;
  clearOverlay();
  setNotice("");
  refresh();
  maybeStartLoop();
}

// AIの番なら、AIに打たせる。人間の番なら何もしない。
function maybeStartLoop() {
  // 戻った局面から始めてもよい（そこから打つと、そこから先は新しい枝になる）
  const pos = cur();
  if (pos.over) return;
  if (roles[pos.turn] === "0") return;
  aiLoop(gen);
}

async function aiLoop(myGen) {
  try {
    while (myGen === gen) {
      const pos = cur();
      if (pos.over || roles[pos.turn] === "0") return;
      const role = roles[pos.turn];
      thinking = true;
      draw();
      await sleep(delayMs);
      if (myGen !== gen) return;
      const answer = await requestMove(role, pos, myGen);
      if (myGen !== gen) return;
      if (!answer) return; // 続けられない（読み込みの失敗など）
      thinking = false;
      commit(play(pos, answer.idx));
    }
  } finally {
    if (myGen === gen) {
      thinking = false;
      draw();
    }
  }
}

// AIに1手を聞く。AIが失敗したときは、理由をお知らせ欄に出して、ランダムな手にする。
// 戻り値: { idx } か、続けられないとき null
async function requestMove(role, pos, myGen) {
  const legal = engine.legalMoves(pos.board, pos.turn);
  const label = roleLabel(role);
  const fallback = (why) => {
    setNotice(t("{label}：{why} かわりにランダムな手を打ちました。", { label, why }), role);
    return { idx: legal[Math.floor(Math.random() * legal.length)] };
  };
  if (role === "original") {
    await editorReady;
    // 共有リンクのコードを読み込んだときは、黒・白が「人間」に戻される（世代が変わる）。そのコードは動かさない。
    if (myGen !== gen) return null;
  }
  const req = { kind: role === "original" ? "code" : role === NN_ROLE ? "ml" : "sample", name: role, code: role === "original" ? editor.getValue() : undefined, board: Array.from(pos.board), turn: pos.turn, seed: randomSeed() };
  const res = await runnerFor(role).run(req);
  if (myGen !== gen) return null; // 待っている間に、設定の変更などで対局が変わった。古い結果は捨てる
  if (!res.ok) {
    if (res.kind === "cancelled") return null;
    if (res.kind === "load") {
      setNotice(res.message, role);
      return null;
    }
    if (res.kind === "timeout") return fallback(res.message);
    if (role === NN_ROLE) return fallback(res.message);
    const where = res.line ? t("（{line}行目のあたり）", { line: res.line }) : "";
    return fallback(t("コードにエラーがあります{where}。{msg}", { where, msg: res.message }));
  }
  if (!res.move) return fallback(t("手が返ってきませんでした（chooseMove の最後で、return bestMove(game.moves); を書きましたか？）。"));
  // 範囲の外の座標（例：[0, 8]）が、x*6+y で別のマスに化けて、打てる手になってしまわないように、先に範囲を確かめる
  const [mx, my] = res.move;
  const inBoard = Number.isInteger(mx) && Number.isInteger(my) && mx >= 0 && mx < SIZE && my >= 0 && my < SIZE;
  const idx = inBoard ? mx * SIZE + my : -1;
  if (!legal.includes(idx)) {
    return fallback(inBoard ? t("選んだ場所（{cell}）には打てません。", { cell: engine.moveToString(idx) }) : t("選んだ場所が盤の外です（x={x} y={y}）。", { x: mx, y: my }));
  }
  clearNoticeFrom(role);
  return { idx };
}

// ---------------------------------------------------------------- 人間の操作
function cellFromEvent(ev) {
  const c = Math.floor((ev.offsetX - NUMSIZE) / block);
  const r = Math.floor((ev.offsetY - NUMSIZE) / block);
  if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return { r: -1, c: -1 };
  return { r, c };
}

canvas.addEventListener("pointermove", (ev) => {
  hover = cellFromEvent(ev);
  draw();
});
canvas.addEventListener("pointerleave", () => {
  hover = { r: -1, c: -1 };
  draw();
});
canvas.addEventListener("click", (ev) => {
  const pos = cur();
  if (pos.over) {
    // 終局後にクリックすると、次の対局を始める（最後の局面を見ているときだけ）
    if (cursor === positions.length - 1) newGame();
    return;
  }
  if (thinking) return;
  const { r, c } = cellFromEvent(ev);
  if (r < 0) return;
  const next = play(pos, r * SIZE + c);
  if (!next) return;
  // 人間が打つ前に、動いていた処理は止める
  gen++;
  cancelGameRunners();
  commit(next);
  maybeStartLoop();
});

// ---------------------------------------------------------------- 設定ボタンなど（HTML の onclick から呼ばれる）
function applySettings() {
  const f = document.Preference;
  roles[1] = f.black_role.value;
  roles[-1] = f.white_role.value;
  const speed = String(f.game_speed.value);
  if (speed === "0") {
    delayMs = 1000;
    endDelayMs = 1000;
  } else if (speed === "1") {
    delayMs = 100;
    endDelayMs = 200;
  } else {
    delayMs = 0;
    endDelayMs = 0;
  }
}

// 「設定」：勝敗数を0に戻し、黒・白の担当と速さを反映する。盤面はそのまま（昔と同じ）。
function restart() {
  stats.black = stats.white = stats.draw = 0;
  updateScore();
  applySettings();
  gen++;
  cancelGameRunners();
  thinking = false;
  setNotice("");
  const pos = cur();
  if (pos.over) {
    // 終局した盤のとき：AI同士なら次の対局を始める。人間がいるときは、盤をクリックすると次の対局になる。
    if (roles[1] !== "0" && roles[-1] !== "0") newGame();
    else draw();
    return;
  }
  draw();
  maybeStartLoop();
}

function moves_back() {
  gen++;
  cancelGameRunners();
  thinking = false;
  if (cursor > 0) cursor--;
  clearOverlay();
  refresh();
}

function moves_next() {
  gen++;
  cancelGameRunners();
  thinking = false;
  if (cursor < positions.length - 1) cursor++;
  clearOverlay();
  refresh();
}

// 「解析」：選んだAIに、いまの局面の評価値を出してもらい、置ける場所に数字を表示する
async function analysis() {
  const pos = cur();
  if (pos.over) return;
  const legal = engine.legalMoves(pos.board, pos.turn);
  if (legal.length === 0) return;
  const role = document.Control.ana_role.value;
  const label = roleLabel(role);
  analysisRunner.cancel();
  if (role === "original") await editorReady;
  const res = await analysisRunner.run({
    kind: role === "original" ? "code" : "sample",
    name: role,
    code: role === "original" ? editor.getValue() : undefined,
    board: Array.from(pos.board),
    turn: pos.turn,
    seed: randomSeed(),
  });
  if (res.kind === "cancelled" || cur() !== pos) return;
  if (!res.ok) {
    const where = res.line ? t("（{line}行目のあたり）", { line: res.line }) : "";
    const body = (res.kind === "timeout" ? "" : t("コードにエラーがあります{where}。", { where }) + SP) + res.message;
    setNotice(t("{label}：{body}", { label, body }), "analysis");
    return;
  }
  if (!res.scores || res.scores.length !== legal.length) {
    setNotice(t("{label}：打てる手のすべてに score がついていないので、数字を表示できません（for (const move of game.moves) move.score = ... で、すべての手に点数をつけましょう）。", { label }), "analysis");
    return;
  }
  clearNoticeFrom("analysis");
  // 点数のリストは、game.moves の順（＝マス番号の小さい順）に並んでいる
  const evals = legal.map((idx) => {
    const sc = res.scores.find((x) => x.row * SIZE + x.col === idx);
    return sc ? sc.score : NaN;
  });
  overlay = { pos, evals: new Map(legal.map((idx, i) => [idx, evals[i]])) };
  draw();
  if (breakdownPanel) {
    try {
      const source = { type: "code", code: role === "original" ? editor.getValue() : sampleCode(role, SIZE) };
      breakdownPanel.show(deriveBreakdown({ board: pos.board, turn: pos.turn, evals, source }));
    } catch (e) {
      console.warn("breakdown failed", e);
      breakdownPanel.clear();
    }
  }
}

// 「棋譜を読み込む」：初期局面から棋譜どおりに並べて、最後の局面を表示する
function loadRecord() {
  clearReview();
  applySettings();
  stats.black = stats.white = stats.draw = 0;
  updateScore();
  gen++;
  cancelGameRunners();
  thinking = false;
  clearOverlay();
  const parsed = parseRecord(document.getElementById("record").value);
  let list = [startPosition()];
  let problem = "";
  for (let i = 0; i < parsed.moves.length; i++) {
    const next = play(list[list.length - 1], parsed.moves[i]);
    if (!next) {
      problem = t("{n}手目（{cell}）は打てない場所です。", { n: i + 1, cell: engine.moveToString(parsed.moves[i]) }) + SP;
      break;
    }
    list.push(next);
  }
  if (!problem && parsed.error) problem = t("{n}手目（「{text}」）が読み取れません。A1 のように、英字と数字を並べてください。", { n: parsed.error.index + 1, text: parsed.error.text }) + SP;
  positions = list;
  cursor = list.length - 1;
  setNotice(problem ? t("棋譜の読み込み：{problem}そこまでを表示します。", { problem }) : "", "record");
  refresh(); // パスのあとの局面なら、そのお知らせは、棋譜のエラーがないときだけ出る

  if (window.jQuery && window.jQuery.fn.modal) window.jQuery("#loadRecord").modal("hide");
}

Object.assign(window, { restart, moves_back, moves_next, analysis, loadRecord });
window.addEventListener("resize", layout);

// ---------------------------------------------------------------- 起動
applySettings();
updateScore();
layout();
updateLog();
maybeStartLoop();
