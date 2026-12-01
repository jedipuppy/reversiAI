// ミッションの画面の部品（主ページのコード欄の上に差し込む）。ページのHTMLは変えず、ここで要素を作る。
// 作れなかったら、何も出さない（対局の邪魔をしない）。
import { MISSIONS, MISSION_GAMES, runMission, createMissionStore } from "./missions.js";
import { createWorkerPlayer } from "../tournament/player.js";
import { sampleLabel } from "../engine/samples.js";

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
const pct = (x) => Math.round(x * 100) + "%";

// storage: localStorage か null。getCode(): いまのエディタのコード。setCode(text): エディタに入れる。mount: この要素の前に差し込む。
export function createMissionsPanel({ mount, storage, getCode, setCode }) {
  const store = createMissionStore(storage);
  let cleared = store.load();
  let running = null; // { cancel }
  const root = el("details", "lesson-panel ms-panel");
  root.id = "missions";
  const summary = el("summary", "lesson-title");
  const body = el("div", "ms-body");
  root.append(summary, body);
  mount.insertAdjacentElement("beforebegin", root);

  const cards = {};

  function refreshSummary() {
    const n = MISSIONS.filter((m) => cleared[m.id]).length;
    summary.textContent = `ミッション（${n} / ${MISSIONS.length} クリア）`;
  }

  function setBusy(on) {
    for (const m of MISSIONS) {
      cards[m.id].go.disabled = on;
      cards[m.id].stop.hidden = !on || running?.id !== m.id;
    }
    cards.reset.disabled = on;
  }

  function showResult(m, text, kind) {
    const c = cards[m.id];
    c.result.textContent = text;
    c.result.className = "ms-result" + (kind ? " ms-" + kind : "");
  }

  function renderCleared() {
    for (const m of MISSIONS) {
      const c = cards[m.id];
      const done = cleared[m.id];
      c.badge.textContent = done ? `✓ クリア（得点の割合 ${pct(done.rate)}）` : "";
      c.card.classList.toggle("ms-done", !!done);
    }
    const next = MISSIONS.find((m) => !cleared[m.id]);
    for (const m of MISSIONS) cards[m.id].card.classList.toggle("ms-next", !!next && next.id === m.id);
    refreshSummary();
  }

  async function start(m) {
    if (running) return;
    const code = getCode();
    let cancelled = false;
    const players = [];
    running = { id: m.id, cancel() { cancelled = true; for (const p of players) p.abort(); } };
    setBusy(true);
    const c = cards[m.id];
    c.progress.hidden = false;
    c.progress.max = MISSION_GAMES;
    c.progress.value = 0;
    showResult(m, "対戦しています…", "");
    let outcome = null;
    try {
      outcome = await runMission({
        mission: m,
        code,
        makePlayer: (entry) => {
          // 相手のサンプルAIには、長い制限時間を与える（遅い端末で、相手が時間切れになって、勝ちになってしまわないように）
          const p = createWorkerPlayer(entry, { timeoutMs: entry.id === "me" ? 3000 : 20000 });
          players.push(p);
          return p;
        },
        onProgress: (p) => { c.progress.value = p.done; },
        isCancelled: () => cancelled,
      });
    } catch (e) {
      showResult(m, "うまく動かせませんでした：" + String((e && e.message) || e), "bad");
    }
    // 後片づけ：Worker を終わらせる
    for (const p of players) {
      try { p.dispose(); } catch (e) { /* そのまま */ }
    }
    const loadError = players.map((p) => p.loadError).find(Boolean);
    const lastMessage = players.map((p) => p.lastMessage).find(Boolean);
    running = null;
    c.progress.hidden = true;
    setBusy(false);
    if (!outcome) return;
    if (loadError) {
      showResult(m, loadError, "bad");
    } else if (outcome.cancelled) {
      showResult(m, "止めました。", "");
    } else {
      const s = outcome.score;
      const line = `${s.wins}勝 ${s.draws}分 ${s.losses}敗（${s.games}局）　得点の割合 ${pct(s.rate)}（クリアは ${pct(m.pass)} 以上）`;
      if (outcome.unjudged) {
        showResult(m, "相手のAIが、うまく動きませんでした（端末が遅いのかもしれません）。判定できないので、もう一度、試してください。", "bad");
      } else if (outcome.disqualified.me) {
        showResult(m, `${outcome.disqualified.me}。${lastMessage ? "最後のエラー：" + lastMessage : ""}`, "bad");
      } else if (outcome.passed) {
        cleared = store.clear(m.id, s.rate);
        const next = MISSIONS.find((x) => !cleared[x.id]);
        showResult(m, `クリア！　${line}${next ? `　→ つぎは、ミッション${next.no}` : "　→ 全部クリアしました。"}`, "ok");
        renderCleared();
      } else {
        const need = Math.max(0, m.pass - s.rate);
        showResult(m, `${line}　あと ${pct(need)} ぶん。${s.forfeits ? `（反則負けが ${s.forfeits} 局あります。${lastMessage || ""}）` : "ヒントを見て、もう一度！"}`, "retry");
      }
    }
  }

  for (const m of MISSIONS) {
    const card = el("section", "ms-card");
    const head = el("div", "ms-head");
    head.append(el("span", "ms-no", `ミッション${m.no}`), el("span", "ms-title", m.title));
    const badge = el("span", "ms-badge");
    head.appendChild(badge);
    const goal = el("div", "ms-goal", `目標：${m.goal}（${sampleLabel(m.opponent)} と ${MISSION_GAMES}局、得点の割合 ${pct(m.pass)} 以上）`);
    const story = el("div", "ms-story", m.story);
    const actions = el("div", "ms-actions");
    const go = el("button", "btn btn-secondary btn-sm", "いまのコードで、挑戦する");
    go.type = "button";
    const stop = el("button", "btn btn-secondary btn-sm", "止める");
    stop.type = "button";
    stop.hidden = true;
    actions.append(go, stop);
    const progress = el("progress", "ms-progress");
    progress.hidden = true;
    const result = el("div", "ms-result");
    result.setAttribute("role", "status");
    result.setAttribute("aria-live", "polite");
    const hints = el("details", "ms-hints");
    hints.appendChild(el("summary", "", "ヒント"));
    const ul = el("ul");
    for (const h of m.hints) ul.appendChild(el("li", "", h));
    hints.appendChild(ul);
    if (m.code) {
      const d = el("details", "ms-answer");
      d.appendChild(el("summary", "", `どうしても分からないとき：${m.code.label}`));
      d.appendChild(el("p", "ms-note", "コードを読んで、どこが、何をしているか、考えてみよう。そのまま入れても、クリアできます。"));
      const pre = el("pre", "ms-code");
      pre.textContent = m.code.text;
      const put = el("button", "btn btn-secondary btn-sm", "このコードを、エディタに入れる（いまのコードは消えます）");
      put.type = "button";
      put.addEventListener("click", () => {
        if (confirm("エディタの、いまのコードは消えて、このコードに入れかわります。よろしいですか？")) setCode(m.code.text);
      });
      d.append(pre, put);
      hints.appendChild(d);
    }
    card.append(head, goal, story, actions, progress, result, hints);
    body.appendChild(card);
    go.addEventListener("click", () => start(m));
    stop.addEventListener("click", () => running && running.cancel());
    cards[m.id] = { card, badge, go, stop, progress, result };
  }

  const foot = el("div", "ms-foot");
  const reset = el("button", "btn btn-secondary btn-sm", "ミッションの進み具合を、リセット");
  reset.type = "button";
  reset.addEventListener("click", () => {
    if (running) return;
    if (!confirm("クリアの記録を、全部消します。よろしいですか？")) return;
    store.reset();
    cleared = {};
    for (const m of MISSIONS) showResult(m, "", "");
    renderCleared();
  });
  foot.append(reset, el("span", "ms-note", "記録は、このブラウザにだけ保存されます。"));
  body.appendChild(foot);
  cards.reset = reset;

  renderCleared();
  return { root, destroy: () => root.remove() };
}
