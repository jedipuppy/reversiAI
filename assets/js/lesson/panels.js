// 授業用のパネル（点数の内訳など）の画面の部品。ページのHTMLは変えず、必要な要素をここで作って差し込む。
// どのパネルも、失敗しても対局の邪魔にならないように作る（作れなかったら、何も出さない）。
import { engine } from "../game.js";
import { dominantHint } from "./breakdown.js";
import { t, pick } from "../i18n.js";

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

const KEY_CLASS = { board: "bd-board", flips: "bd-flips", openness: "bd-open", theirMoves: "bd-mob", stable: "bd-stable", theirCorners: "bd-corner", oddRegion: "bd-parity", frontier: "bd-frontier" };

// 点数の内訳のパネル。anchor の直後に差し込む。
export function createBreakdownPanel(anchor) {
  const root = el("section", "lesson-panel");
  root.id = "breakdown";
  root.hidden = true;
  root.setAttribute("aria-label", t("点数の内訳"));
  const title = el("div", "lesson-title", t("点数の内訳"));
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
    hint.textContent = h || t("候補の手ごとに、評価値が何からできているかを見られます。");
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
        t("{move}：合計 {total}（", { move: engine.moveToString(r.idx), total: Math.round(r.total * 10) / 10 }) +
          r.parts.map((p) => `${p.label} ${Math.round(p.value * 100) / 100}`).join(pick("、", ", ")) + t("）")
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

  return { show, clear, root };
}

const SVG_NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}
const who = (mover) => (mover === 1 ? t("黒") : t("白"));
const signed = (v) => (v > 0 ? "+" + v : String(v));

// 対局の振り返りのパネル（最善の石数差のグラフ）。anchor の直後に差し込む。
//   onStart: 「振り返る」ボタンが押されたときの処理
export function createReviewPanel({ anchor, onStart, maxEmpties }) {
  const root = el("details", "lesson-panel rv-panel");
  root.id = "review";
  root.append(el("summary", "lesson-title", t("対局の振り返り（最善の石数差のグラフ）")));
  const body = el("div", "rv-body");
  body.append(
    el(
      "p",
      "rv-desc",
      t("空きマスが{n}個以下の局面を、最後まで読み切って、「最善に打ち合ったときの石数差」を求めます。グラフが下がった手が、勝負の分かれ目の候補です（それより前の局面は、読み切れないので出ません）。", { n: maxEmpties })
    )
  );
  const bar = el("div", "lesson-bar-row");
  const start = el("button", "btn btn-secondary btn-sm", t("この対局を振り返る"));
  start.type = "button";
  const status = el("span", "lesson-bar-msg");
  status.setAttribute("role", "status");
  bar.append(start, status);
  const chart = el("div", "rv-chart");
  const summary = el("div", "rv-summary");
  const list = el("ol", "rv-list");
  body.append(bar, chart, summary, list);
  root.appendChild(body);
  anchor.insertAdjacentElement("afterend", root);
  start.addEventListener("click", () => onStart());

  function clearResult() {
    chart.textContent = "";
    summary.textContent = "";
    list.textContent = "";
  }
  function clear() {
    clearResult();
    status.textContent = "";
    start.disabled = false;
  }
  function begin(total) {
    clearResult();
    start.disabled = true;
    status.textContent = t("読み切っています… {done} / {total}", { done: 0, total });
  }
  function progress(done, total) {
    status.textContent = t("読み切っています… {done} / {total}", { done, total });
  }
  function message(text) {
    clearResult();
    start.disabled = false;
    status.textContent = text;
  }

  // data = { positions, values, losses, losers: [{ ply, mover, move, loss }], note, seconds }
  function show(data) {
    clearResult();
    start.disabled = false;
    status.textContent = data.note || t("読み切りにかかった時間：{sec}秒", { sec: data.seconds.toFixed(1) });
    const { positions, values, losses } = data;
    const ks = values.map((v, k) => (v == null ? -1 : k)).filter((k) => k >= 0);
    if (ks.length === 0) {
      status.textContent = data.note || t("読み切れた局面がありませんでした。");
      return;
    }
    const s = ks[0];
    const n = ks[ks.length - 1];
    const W = 360;
    const H = 170;
    const padL = 34;
    const padR = 10;
    const padT = 18;
    const padB = 24;
    const vs = ks.map((k) => values[k]);
    const lo = Math.min(...vs, 0) - 2;
    const hi = Math.max(...vs, 0) + 2;
    const x = (k) => padL + (n === s ? (W - padL - padR) / 2 : ((k - s) / (n - s)) * (W - padL - padR));
    const y = (v) => padT + ((hi - v) / (hi - lo)) * (H - padT - padB);

    const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "rv-svg", role: "img" });
    g.setAttribute("aria-label", t("{from}手目から{to}手目までの、最善の石数差（黒−白）のグラフ", { from: s, to: n }));
    g.append(svg("line", { x1: padL, x2: W - padR, y1: y(0), y2: y(0), class: "rv-zero" }));
    const t1 = svg("text", { x: 2, y: padT + 3, class: "rv-axis" });
    t1.textContent = t("黒が有利");
    const t2 = svg("text", { x: 2, y: H - padB + 3, class: "rv-axis" });
    t2.textContent = t("白が有利");
    const t3 = svg("text", { x: padL, y: H - 6, class: "rv-axis" });
    t3.textContent = t("{n}手目", { n: s });
    const t4 = svg("text", { x: W - padR, y: H - 6, class: "rv-axis", "text-anchor": "end" });
    t4.textContent = t("{n}手目", { n });
    g.append(t1, t2, t3, t4);
    g.append(svg("polyline", { class: "rv-line", points: ks.map((k) => `${x(k).toFixed(1)},${y(values[k]).toFixed(1)}`).join(" ") }));
    for (const k of ks) {
      const loss = losses[k];
      const c = svg("circle", {
        cx: x(k).toFixed(1),
        cy: y(values[k]).toFixed(1),
        r: loss != null && loss > 0 ? Math.min(3 + loss * 0.7, 9) : 2.2,
        class: loss != null && loss > 0 ? "rv-dot rv-loss" : "rv-dot",
      });
      const tip = svg("title");
      tip.textContent =
        k === s
          ? t("{k}手目の局面：最善の石数差 {v}", { k, v: signed(values[k]) })
          : t("{k}手目（{who} {move}）：最善の石数差 {v}", { k, who: who(positions[k].mover), move: engine.moveToString(positions[k].move), v: signed(values[k]) }) +
            (loss ? t("、最善より {loss} 石の損", { loss }) : t("、最善の手"));
      c.appendChild(tip);
      g.appendChild(c);
    }
    chart.appendChild(g);

    const v0 = values[s];
    summary.textContent =
      t("{s}手目の局面から、両者が最善を尽くすと、", { s }) + pick("", " ") + (v0 > 0 ? t("黒が {n} 石差で勝ちます。", { n: v0 }) : v0 < 0 ? t("白が {n} 石差で勝ちます。", { n: -v0 }) : t("引き分けです。"));
    const top = data.losers;
    if (top.length === 0) {
      list.appendChild(el("li", "rv-none", t("読み切れた範囲では、最善から外れた手はありませんでした。")));
    } else {
      for (const r of top) {
        list.appendChild(el("li", "", t("{ply}手目 {who} {move}：最善より {loss} 石の損", { ply: r.ply, who: who(r.mover), move: engine.moveToString(r.move), loss: r.loss })));
      }
    }
  }

  return { root, begin, progress, message, show, clear };
}

// 自分のAIの、共有リンクのコピーと、ひな形に戻すボタン。mountBefore の前に差し込む。
//   getShareUrl: () => Promise<string>、onReset: ひな形に戻す処理（確認は、ここで行う）
export function createShareBar({ mountBefore, getShareUrl, onReset }) {
  const root = el("div", "lesson-bar");
  const copy = el("button", "btn btn-secondary btn-sm", t("共有リンクをコピー"));
  copy.type = "button";
  const reset = el("button", "btn btn-secondary btn-sm", t("ひな形に戻す"));
  reset.type = "button";
  const url = el("input", "lesson-url");
  url.type = "text";
  url.readOnly = true;
  url.hidden = true;
  url.setAttribute("aria-label", t("共有リンク"));
  const msg = el("span", "lesson-bar-msg");
  msg.setAttribute("role", "status");
  const note = el("div", "lesson-bar-note", t("自分のAIは、このパソコンのブラウザに自動で保存されます。共有のパソコンでは、使い終わったら「ひな形に戻す」を押してください。"));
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
      say(copied ? t("リンクをコピーしました。") : t("下の欄のリンクを、コピーしてください。"));
    } catch (e) {
      say(t("リンクを作れませんでした。"));
    }
  });
  reset.addEventListener("click", () => {
    if (onReset()) say(t("ひな形に戻しました。"));
  });
  return { root, say };
}
