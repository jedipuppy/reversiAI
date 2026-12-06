// サンプルAIのコードを見る・エディタに入れる（主ページのコード欄の上）。
// サンプルAIは、生徒が書くコードと同じ書き方で書いてある。読んで、まねして、改造できる。
import { sampleCode, sampleNamesFor, sampleIdea, sampleLabel } from "../engine/samples.js";
import { t } from "../i18n.js";

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

// mount: この要素の前に差し込む。setCode(text): エディタに入れる。size: 盤の大きさ
export function createSamplePanel({ mount, setCode, size = 6 }) {
  const root = el("details", "lesson-panel ms-panel");
  root.id = "samples";
  root.appendChild(el("summary", "lesson-title", t("サンプルAIのコード（読んで、まねして、改造しよう）")));
  const body = el("div", "ms-body");
  const row = el("div", "ms-actions");
  const sel = el("select", "custom-select custom-select-sm");
  sel.setAttribute("aria-label", t("サンプルAI"));
  for (const n of sampleNamesFor(size)) {
    const o = el("option", "", `${sampleLabel(n)} ― ${sampleIdea(n, size)}`);
    o.value = n;
    sel.appendChild(o);
  }
  const put = el("button", "btn btn-secondary btn-sm", t("このコードを、エディタに入れる（いまのコードは消えます）"));
  put.type = "button";
  row.append(sel, put);
  const pre = el("pre", "ms-code");
  const show = () => {
    pre.textContent = sampleCode(sel.value, size);
  };
  sel.addEventListener("change", show);
  put.addEventListener("click", () => {
    if (confirm(t("エディタの、いまのコードは消えて、このサンプルのコードに入れかわります。よろしいですか？"))) setCode(sampleCode(sel.value, size));
  });
  show();
  body.append(row, pre);
  root.appendChild(body);
  mount.insertAdjacentElement("beforebegin", root);
  return { root };
}
