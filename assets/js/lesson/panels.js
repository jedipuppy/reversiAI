// 授業用のパネル（点数の内訳など）の画面の部品。ページのHTMLは変えず、必要な要素をここで作って差し込む。
// どのパネルも、失敗しても対局の邪魔にならないように作る（作れなかったら、何も出さない）。
import { engine } from "../game.js";
import { dominantHint } from "./breakdown.js";

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

const KEY_CLASS = { board: "bd-board", flips: "bd-flips", openness: "bd-open" };

// 点数の内訳のパネル。anchor の直後に差し込む。
export function createBreakdownPanel(anchor) {
  const root = el("section", "lesson-panel");
  root.id = "breakdown";
  root.hidden = true;
  root.setAttribute("aria-label", "点数の内訳");
  const title = el("div", "lesson-title", "点数の内訳");
  const hint = el("div", "bd-hint");
  const rows = el("div", "bd-rows");
  const legend = el("div", "bd-legend");
  root.append(title, hint, rows, legend);
  anchor.insertAdjacentElement("afterend", root);

  function clear() {
    root.hidden = true;
    rows.textContent = "";
    legend.textContent = "";
    hint.textContent = "";
  }

  // result は deriveBreakdown の結果
  function show(result) {
    clear();
    root.hidden = false;
    if (!result.ok) {
      hint.textContent = result.message;
      hint.className = "bd-hint bd-muted";
      return;
    }
    const h = dominantHint(result);
    hint.className = "bd-hint";
    hint.textContent = h || "候補の手ごとに、評価値が何からできているかを見られます。";
    // 棒の長さの基準：右（プラス）・左（マイナス）に積んだ長さの最大
    let scale = 0;
    for (const r of result.rows) {
      const pos = r.parts.filter((p) => p.value > 0).reduce((a, p) => a + p.value, 0);
      const neg = r.parts.filter((p) => p.value < 0).reduce((a, p) => a - p.value, 0);
      scale = Math.max(scale, pos, neg);
    }
    if (scale === 0) scale = 1;
    const sorted = [...result.rows].sort((a, b) => b.total - a.total);
    sorted.forEach((r, i) => {
      const row = el("div", "bd-row" + (i === 0 ? " bd-best" : ""));
      const label = el("span", "bd-move", engine.moveToString(r.idx));
      const bar = el("div", "bd-bar");
      let posAt = 50;
      let negAt = 50;
      for (const p of r.parts) {
        if (p.value === 0) continue;
        const w = (Math.abs(p.value) / scale) * 50;
        const seg = el("span", "bd-seg " + (KEY_CLASS[p.key] || ""));
        seg.style.width = w + "%";
        if (p.value > 0) {
          seg.style.left = posAt + "%";
          posAt += w;
        } else {
          negAt -= w;
          seg.style.left = negAt + "%";
        }
        seg.title = `${p.label} ${Math.round(p.value * 100) / 100}`;
        bar.appendChild(seg);
      }
      const total = el("span", "bd-total", String(Math.round(r.total * 10) / 10));
      row.setAttribute(
        "aria-label",
        `${engine.moveToString(r.idx)}：合計 ${Math.round(r.total * 10) / 10}（` +
          r.parts.map((p) => `${p.label} ${Math.round(p.value * 100) / 100}`).join("、") + "）"
      );
      row.append(label, bar, total);
      rows.appendChild(row);
    });
    for (const p of result.rows[0].parts) {
      const chip = el("span", "bd-chip");
      chip.append(el("i", "bd-dot " + (KEY_CLASS[p.key] || "")), document.createTextNode(p.label));
      legend.appendChild(chip);
    }
  }

  return { show, clear };
}

// 自分のAIの、共有リンクのコピーと、ひな形に戻すボタン。mountBefore の前に差し込む。
//   getShareUrl: () => Promise<string>、onReset: ひな形に戻す処理（確認は、ここで行う）
export function createShareBar({ mountBefore, getShareUrl, onReset }) {
  const root = el("div", "lesson-bar");
  const copy = el("button", "btn btn-secondary btn-sm", "共有リンクをコピー");
  copy.type = "button";
  const reset = el("button", "btn btn-secondary btn-sm", "ひな形に戻す");
  reset.type = "button";
  const url = el("input", "lesson-url");
  url.type = "text";
  url.readOnly = true;
  url.hidden = true;
  url.setAttribute("aria-label", "共有リンク");
  const msg = el("span", "lesson-bar-msg");
  msg.setAttribute("role", "status");
  const note = el("div", "lesson-bar-note", "自分のAIは、このパソコンのブラウザに自動で保存されます。共有のパソコンでは、使い終わったら「ひな形に戻す」を押してください。");
  const row = el("div", "lesson-bar-row");
  row.append(copy, reset, msg);
  root.append(row, url, note);
  mountBefore.insertAdjacentElement("beforebegin", root);

  const say = (text) => {
    msg.textContent = text;
  };
  copy.addEventListener("click", async () => {
    try {
      const link = await getShareUrl();
      url.value = link;
      let copied = false;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(link);
          copied = true;
        } catch (e) {
          copied = false;
        }
      }
      // コピーできなかったとき（または、確認のため）、選べる欄に出す
      url.hidden = copied;
      if (!copied) {
        url.hidden = false;
        url.focus();
        url.select();
      }
      say(copied ? "リンクをコピーしました。" : "下の欄のリンクを、コピーしてください。");
    } catch (e) {
      say("リンクを作れませんでした。");
    }
  });
  reset.addEventListener("click", () => {
    if (onReset()) say("ひな形に戻しました。");
  });
  return { root, say };
}
