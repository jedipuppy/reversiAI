// 評価盤のエディタ：6×6（または8×8）のマスの点数を、ヒートマップのような表で編集すると、コードの boardScore の数字が書き換わる。
// コードを直接直しても、表に反映される（双方向）。
//
// 守っていること：
//   - コードの書き換えは、数字の部分だけを CodeMirror の replaceRange で行う（元に戻す・カーソル・コメントはそのまま）。
//   - 評価表を読み取れないとき（5行しかない、全角の数字、if の中で何度も書き換えているなど）は、表を読み取り専用にして、
//     理由を出す。読み取れないコードは、決して書き換えない。
//   - 全角の数字は、表の欄に入れたときだけ、自動で半角にする（コードの中は、勝手に直さない）。
import { findEvalBoard, findNumberVar, parseNumberInput } from "./code-parse.js";
import { t } from "../i18n.js";

const DEFAULT_SIZE = 6;
const colName = (c) => String.fromCharCode(65 + c);

// idx と同じ点数にそろえる、対称な位置（回転と反転の8通り）
export function symmetricIndices(idx, size = DEFAULT_SIZE) {
  const r = Math.floor(idx / size);
  const c = idx % size;
  const m = size - 1;
  const set = new Set([
    [r, c], [r, m - c], [m - r, c], [m - r, m - c],
    [c, r], [c, m - r], [m - c, r], [m - c, m - r],
  ].map(([a, b]) => a * size + b));
  return [...set].sort((a, b) => a - b);
}

// 点数に応じた背景色（プラスはセージ、マイナスはローズ。濃さは、絶対値が一番大きい点数に対する割合）
export function cellColor(v, maxAbs) {
  if (!Number.isFinite(v) || v === 0 || maxAbs === 0) return "var(--paper)";
  const a = 0.14 + 0.62 * Math.min(1, Math.abs(v) / maxAbs);
  return v > 0 ? `rgba(110, 154, 124, ${a.toFixed(2)})` : `rgba(215, 122, 149, ${a.toFixed(2)})`;
}

const READONLY_MESSAGES = {
  none: t("コードに boardScore が見つからないので、ここからは編集できません。"),
  multiple: t("boardScore がコードの中で何度も書き換えられている（if で切り替えている）ので、ここからは編集できません。コードを直接直してください。"),
  shape: t("boardScore が 盤と同じ大きさ（6行×6列、または8行×8列）の数字の並びになっていないので、ここからは編集できません。"),
  unexpected: t("boardScore に、数字以外のものが入っているので、ここからは編集できません。"),
  unterminated: t("boardScore のかっこが閉じていないので、ここからは編集できません。"),
  fullwidth: t("boardScore に全角の数字や記号が入っているので、ここからは編集できません。"),
};

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

// editor は CodeMirror 5。mountBefore の前に、パネルを差し込む。
export function createHeatmapPanel({ editor, mountBefore, size = DEFAULT_SIZE }) {
  const SIZE = size;
  const root = el("details", "lesson-panel hm-panel");
  root.id = "heatmap";
  root.open = true;
  const summary = el("summary", "lesson-title", t("評価盤エディタ（マスの点数を、表で変える）"));
  const body = el("div", "hm-body");
  const msg = el("div", "hm-msg");
  msg.setAttribute("role", "status");

  const controls = el("div", "hm-controls");
  const symLabel = el("label", "hm-sym");
  const sym = el("input");
  sym.type = "checkbox";
  sym.id = "hm-sym";
  symLabel.append(sym, document.createTextNode(" " + t("上下左右（回転・反転）を、そろえる")));
  const factorWrap = el("label", "hm-factor");
  factorWrap.append(document.createTextNode(t("返す石の数の係数") + " "));
  const factor = el("input", "hm-num");
  factor.type = "text";
  factor.inputMode = "text";
  factor.autocomplete = "off";
  factor.setAttribute("aria-label", t("返す石の数の係数（flipFactor）"));
  factorWrap.appendChild(factor);
  controls.append(symLabel, factorWrap);

  const grid = el("div", "hm-grid");
  grid.style.setProperty("--hm-cols", String(SIZE));
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", t("評価盤（{n}×{n}）", { n: SIZE }));
  grid.appendChild(el("span", "hm-head"));
  for (let c = 0; c < SIZE; c++) grid.appendChild(el("span", "hm-head", colName(c)));
  const cells = [];
  for (let r = 0; r < SIZE; r++) {
    grid.appendChild(el("span", "hm-head", String(r + 1)));
    for (let c = 0; c < SIZE; c++) {
      const input = el("input", "hm-cell");
      input.type = "text";
      input.inputMode = "text";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("aria-label", t("{cell} の点数", { cell: `${colName(c)}${r + 1}` }));
      input.dataset.idx = String(r * SIZE + c);
      cells.push(input);
      grid.appendChild(input);
    }
  }
  body.append(controls, grid, msg);
  root.append(summary, body);
  mountBefore.insertAdjacentElement("beforebegin", root);

  let readOnly = false;

  function setReadOnly(flag, text) {
    readOnly = flag;
    for (const c of cells) c.readOnly = flag;
    grid.classList.toggle("hm-readonly", flag);
    msg.textContent = text || "";
    msg.classList.toggle("hm-warn", flag);
  }

  // コード → 表
  function refresh() {
    const code = editor.getValue();
    const tb = findEvalBoard(code, SIZE);
    const f = findNumberVar(code, "flipFactor");
    // 係数
    if (f.ok) {
      factor.disabled = false;
      if (document.activeElement !== factor) factor.value = String(f.value);
    } else {
      factor.disabled = true;
      factor.value = "";
    }
    if (!tb.ok) {
      let text = READONLY_MESSAGES[tb.reason] || READONLY_MESSAGES.unexpected;
      if (tb.line) text += t("（{line}行目）", { line: tb.line });
      for (const c of cells) {
        c.value = "";
        c.style.background = "var(--cream-3)";
      }
      setReadOnly(true, text);
      return;
    }
    const maxAbs = Math.max(...tb.matrix.flat().map((v) => Math.abs(v)));
    tb.matrix.flat().forEach((v, i) => {
      const c = cells[i];
      if (document.activeElement !== c) c.value = String(v);
      c.style.background = cellColor(v, maxAbs);
      c.classList.remove("hm-bad");
    });
    setReadOnly(false, f.ok ? "" : f.reason === "multiple" ? t("係数（flipFactor）は、コードの中で何度も変えられているので、ここからは変えられません。") : "");
  }

  // 表 → コード：数字の部分だけを置き換える。1回の操作として、元に戻せる。
  function writeCells(indices, value) {
    const tb = findEvalBoard(editor.getValue(), SIZE);
    if (!tb.ok) return false;
    const doc = editor.getDoc();
    const changes = indices
      .map((i) => tb.cells[i])
      .filter((c) => c.value !== value)
      .sort((a, b) => b.from - a.from);
    if (changes.length === 0) return true;
    const text = String(Math.round(value * 100) / 100);
    editor.operation(() => {
      for (const c of changes) doc.replaceRange(text, doc.posFromIndex(c.from), doc.posFromIndex(c.to));
    });
    return true;
  }

  function commitCell(input) {
    if (readOnly) return;
    const v = parseNumberInput(input.value);
    if (Number.isNaN(v)) {
      input.classList.add("hm-bad");
      msg.textContent = t("数字（例：10、-20、3.5）を入れてください。");
      msg.classList.add("hm-warn");
      return;
    }
    input.classList.remove("hm-bad");
    msg.classList.remove("hm-warn");
    msg.textContent = "";
    const idx = Number(input.dataset.idx);
    writeCells(sym.checked ? symmetricIndices(idx, SIZE) : [idx], v);
    input.value = String(v); // 全角で入れていたら、半角になる
    refresh();
  }

  for (const input of cells) {
    input.addEventListener("change", () => commitCell(input));
    input.addEventListener("focus", () => input.select());
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        commitCell(input);
        input.select();
      } else if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
        ev.preventDefault();
        const cur = parseNumberInput(input.value);
        if (Number.isNaN(cur) || readOnly) return;
        const step = (ev.shiftKey ? 10 : 1) * (ev.key === "ArrowUp" ? 1 : -1);
        input.value = String(cur + step);
        commitCell(input);
        input.select();
      }
    });
  }

  factor.addEventListener("change", () => {
    const v = parseNumberInput(factor.value);
    const f = findNumberVar(editor.getValue(), "flipFactor");
    if (Number.isNaN(v) || !f.ok) {
      msg.textContent = t("係数には、数字（例：1、-2、0.5）を入れてください。");
      msg.classList.add("hm-warn");
      return;
    }
    msg.textContent = "";
    msg.classList.remove("hm-warn");
    const doc = editor.getDoc();
    editor.operation(() => doc.replaceRange(String(Math.round(v * 100) / 100), doc.posFromIndex(f.from), doc.posFromIndex(f.to)));
    factor.value = String(v);
    refresh();
  });

  // コードが変わったら、表を更新する（少し待ってから。連続入力のときに、毎回は読み直さない）
  let timer = null;
  editor.on("change", () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 120);
  });
  refresh();

  return { refresh, root };
}
