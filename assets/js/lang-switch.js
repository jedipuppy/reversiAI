// 言語の切り替えボタン（国旗）。ナビの右はしに、「切り替え先」の言語の国旗を出す。
// 日本語のページ（/xxx.html）と、英語のページ（/en/xxx.html）は、対になっている。ボタンは、そのページの、もう一方の言語へ飛ぶ
// （盤の大きさ ?size=8 や、共有リンクの #… は、そのまま持っていく）。
// ナビの HTML は、全ページで同じにしておきたいので、ボタンは、ここで差し込む。
// このスクリプトは、普通のスクリプト（type="module" ではない）。自分の置き場（…/assets/js/lang-switch.js）から、サイトの入り口の位置を求める。
(function () {
  var me = document.currentScript;
  if (!me || !me.src) return;
  var base = me.src.replace(/assets\/js\/lang-switch\.js(\?.*)?$/, ""); // サイトの入り口（…/）
  var here = location.href.split("#")[0].split("?")[0];
  if (here.indexOf(base) !== 0) return;
  var rel = here.slice(base.length); // 入り口からの、ページの場所（例：en/lab.html、instruction/）
  var isEn = /^en\//.test(rel) || document.documentElement.lang.toLowerCase().indexOf("en") === 0;
  var target = isEn ? base + rel.replace(/^en\/?/, "") : base + "en/" + rel;
  if (isEn && rel === "en") target = base; // …/en → 日本語の入り口
  var nav = document.querySelector(".navbar-nav");
  if (!nav) return;

  var flagJP = '<svg viewBox="0 0 24 16" class="flag" aria-hidden="true"><rect width="24" height="16" fill="#fff"/><circle cx="12" cy="8" r="4.6" fill="#BC002D"/></svg>';
  var flagEN = '<svg viewBox="0 0 24 16" class="flag" aria-hidden="true"><rect width="24" height="16" fill="#012169"/><path d="M0 0 L24 16 M24 0 L0 16" stroke="#fff" stroke-width="3.2"/><path d="M0 0 L24 16 M24 0 L0 16" stroke="#C8102E" stroke-width="1.6"/><path d="M12 0 V16 M0 8 H24" stroke="#fff" stroke-width="5"/><path d="M12 0 V16 M0 8 H24" stroke="#C8102E" stroke-width="3"/></svg>';
  var label = isEn ? "日本語で見る" : "View in English";

  var li = document.createElement("li");
  li.className = "nav-item nav-lang-item";
  var a = document.createElement("a");
  a.className = "nav-link nav-lang";
  a.href = target + location.search + location.hash;
  a.lang = isEn ? "ja" : "en";
  a.setAttribute("hreflang", isEn ? "ja" : "en");
  a.setAttribute("aria-label", label);
  a.title = label;
  a.innerHTML = isEn ? flagJP : flagEN;
  li.appendChild(a);
  // 別の ul にして、ナビの右はし（既存の ul の mr-auto の、反対側）に置く
  var ul = document.createElement("ul");
  ul.className = "navbar-nav nav-lang-nav";
  ul.appendChild(li);
  nav.parentNode.insertBefore(ul, nav.nextSibling);

  // 共有リンクの #…（読み込んだあとに消える）や、開いたあとに変わる ?size=… に、あとから合わせる
  window.addEventListener("hashchange", function () { a.href = target + location.search + location.hash; });
})();
