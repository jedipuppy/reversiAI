// 「使い方」のページ（instruction/）に載せる、画面の写真を撮る（ヘッドレス Chrome）。番号つきの印も、画面に描き込んでから撮る。
//   使い方: （リポジトリのルートで）python -m http.server 8768  →  node tools/capture/howto.mjs [http://127.0.0.1:8768] [出力先=capture-out/howto] [撮る名前,名前,…]
//   出力: PNG（<出力先>/<名前>.png）。サイトに載せるのは、WebP： python tools/capture/make-howto-webp.py capture-out/howto assets/img/howto
//   図（SVG）は、node tools/capture/howto-diagrams.mjs
//   番号の意味は、ページ（instruction/*.html）の説明文と同じ番号（説明の文字は、画像ではなく、HTML に書く）。
//   盤・コード・点数は、毎回同じになるように、棋譜と、決まったコードを使う。
import { spawnSync } from "node:child_process";
import { launch, mkdirSync } from "./cdp.mjs";

const BASE = process.argv[2] || "http://127.0.0.1:8768";
const OUT = process.argv[3] || "capture-out/howto"; // PNG の置き場（リポジトリには入れない）
const ONLY = process.argv[4] ? process.argv[4].split(",") : null;
mkdirSync(OUT, { recursive: true });
const want = (name) => !ONLY || ONLY.includes(name);
const log = (...a) => console.log(...a);
// 英語版の画面を撮る：HOWTO_LANG=en node tools/capture/howto.mjs … 出力先は capture-out/howto-en にして、WebP は assets/img/howto/en へ。
const EN = process.env.HOWTO_LANG === "en";
const LANGDIR = EN ? "en/" : "";

// 画面に描き込む部品：枠（rose-2）と、番号の丸。要素 か {x,y,w,h}（ページ上の位置）を渡す。
const HELP = `(()=>{
  if (window.__h) return true;
  const h = {};
  h.rect = (e) => { if (e.getBoundingClientRect) { const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; } return e; };
  h.mark = (e, n, o = {}) => {
    const r = h.rect(e); const pad = o.pad ?? 4;
    if (!o.noFrame) {
      const f = document.createElement('div'); f.className = '__howto';
      Object.assign(f.style, { position: 'absolute', left: (r.x - pad) + 'px', top: (r.y - pad) + 'px', width: (r.w + 2 * pad) + 'px', height: (r.h + 2 * pad) + 'px', border: '3px solid #B4546F', borderRadius: (o.radius ?? 10) + 'px', boxSizing: 'border-box', pointerEvents: 'none', zIndex: 99998 });
      document.body.appendChild(f);
    }
    const b = document.createElement('div'); b.className = '__howto'; b.textContent = n;
    const S = 34; const at = o.at || 'tl';
    let x = r.x - pad - S / 2, y = r.y - pad - S / 2;
    if (at === 'tr') x = r.x + r.w + pad - S / 2;
    if (at === 'tm') x = r.x + r.w / 2 - S / 2;
    if (at === 'l') { x = r.x - pad - S - 6; y = r.y + r.h / 2 - S / 2; }
    if (at === 'bl') y = r.y + r.h + pad - S / 2;
    if (at === 'c') { x = r.x + r.w / 2 - S / 2; y = r.y + r.h / 2 - S / 2; }
    Object.assign(b.style, { position: 'absolute', left: x + 'px', top: y + 'px', width: S + 'px', height: S + 'px', borderRadius: '50%', background: '#B4546F', color: '#fff', font: '700 19px/28px "Noto Sans JP", sans-serif', textAlign: 'center', border: '3px solid #fff', boxSizing: 'border-box', boxShadow: '0 2px 6px rgba(0,0,0,.35)', zIndex: 99999, pointerEvents: 'none' });
    document.body.appendChild(b);
  };
  // 盤（canvas）の、row 行 col 列のマスの位置
  h.cell = (row, col, size = 6) => {
    const c = document.getElementById('canvas').getBoundingClientRect();
    const block = (c.width - 21) / size;
    return { x: c.left + scrollX + 20 + col * block, y: c.top + scrollY + 20 + row * block, w: block, h: block };
  };
  h.clear = () => document.querySelectorAll('.__howto').forEach((e) => e.remove());
  window.__h = h; return true;
})()`;

const STUDENT = "[[100,-20,10,10,-20,100],[-20,-50,1,1,-50,-20],[10,1,0,0,1,10],[10,1,0,0,1,10],[-20,-50,1,1,-50,-20],[100,-20,10,10,-20,100]]";
// 角（A1）と、角の斜めとなり（B5）が、どちらも打てる局面（黒番）
const RECORD = "E4E5B3F4F5F6E6D5C6D6E3F3B2C2A2";

const setCode = (table, ff) => `(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const cm=document.querySelector('.CodeMirror').CodeMirror;
  let code=cm.getValue().split(String.fromCharCode(13)).join('');
  code=code.replace(/const boardScore = \\[[\\s\\S]*?\\];/, 'const boardScore = ' + ${JSON.stringify(table)}
    .replace(/\\],\\[/g, '],\\n    [').replace('[[', '[\\n    [').replace(']]', ']\\n]').replace(/,/g, ', ').replace(/, \\n/g, ',\\n') + ';');
  code=code.replace(/const flipFactor = [-\\d.]+;/, 'const flipFactor = ${ff};');
  cm.setValue(code); await sleep(500); return true;
})()`;

const b = await launch({ width: 1360, height: 900, dsf: 1.5, port: 9400 + Math.floor(Math.random() * 400) });
const page = async (path, keep = false) => {
  if (!keep) {
    await b.goto(`${BASE}/index.html`);
    await b.js("localStorage.clear(); true"); // 前の撮影で保存された「自分のAI」を、消す
  }
  await b.goto(`${BASE}/${LANGDIR}${path}`);
  await b.sleep(900);
  await b.js(HELP);
  await b.js("document.querySelector('header').style.display='none'; document.body.style.paddingTop='24px'; true");
};
const rectOf = (expr) => b.js(`(()=>{const e=${expr}; const r=window.__h.rect(e); return r})()`);
const shot = async (name, clip, pad = 10, maxH = 4000) => {
  const r = { x: Math.max(0, clip.x - pad), y: Math.max(0, clip.y - pad), width: clip.w + 2 * pad, height: Math.min(clip.h + 2 * pad, maxH) };
  await b.sleep(250);
  await b.shot(`${OUT}/${name}.png`, r);
  log("shot", name);
};
const union = (...rs) => { const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y)); return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y }; };
const load = (rec) => b.js(`(async()=>{ document.getElementById('record').value='${rec}'; window.loadRecord(); await new Promise(r=>setTimeout(r,400)); return true })()`);
const byText = (sel, re) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>${re}.test(x.textContent))`;

try {
  // ---- 1. 全体（番号つき） ----
  if (want("overview")) {
    await page("index.html");
    await load("E4E5B3F4F5F6");
    await b.js(`document.getElementById('heatmap').open=true; document.getElementById('hm-sym').click(); true`);
    await b.js(setCode("[[100,-20,10,10,-20,100],[-20,-50,1,1,-50,-20],[10,1,0,0,1,10],[10,1,0,0,1,10],[-20,-50,1,1,-50,-20],[100,-20,10,10,-20,100]]", 1));
    await b.js("window.scrollTo(0,0); true");
    const H = await b.js(`(()=>{ const h=window.__h; const q=s=>document.querySelector(s);
      h.mark(document.forms.Preference, 1, {at:'tl'});
      h.mark(q('#canvas'), 2, {pad:2});
      { const f = document.forms.Control; const rs = [...f.querySelectorAll('button'), f.ana_role].map((e) => h.rect(e)); const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y)), x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h)); h.mark({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, 3); }
      { const a = h.rect(q('#log_title')), b = h.rect(q('#log_button')); h.mark({ x: a.x, y: Math.min(a.y, b.y) - 4, w: b.x + b.w - a.x, h: Math.max(a.h, b.h) + 8 }, 4, {at:'bl'}); }
      h.mark(q('#heatmap'), 5);
      h.mark(q('.CodeMirror'), 6);
      h.mark(q('#black_wins').parentElement, 7);
      return h.rect(document.body); })()`);
    const ww = await rectOf("document.getElementById('black_wins').parentElement");
    const top = await rectOf("document.forms.Preference");
    await shot("overview", { x: 0, y: top.y - 20, w: 1360, h: ww.y + ww.h + 20 - (top.y - 20) }, 0);
  }

  // ---- 2. 対戦設定 ----
  // settings：黒＝人間、白＝Lv.3（AIと対戦する用）／ settings-pvp：どちらも人間（友達と対戦する用）
  for (const [name, white] of [["settings", "AI3"], ["settings-pvp", "0"]]) if (want(name)) {
    await page("index.html");
    await b.js(`(()=>{ const f=document.forms.Preference; f.black_role.value='0'; f.white_role.value='${white}'; true })()`);
    await b.js(`(()=>{ const h=window.__h; const f=document.forms.Preference; const btn=[...f.querySelectorAll('button')].find(x=>/設定|Settings/.test(x.textContent));
      h.mark(f.black_role, 1); h.mark(f.white_role, 2); h.mark(f.game_speed, 3); h.mark(btn, 4, {at:'tl'}); return true })()`);
    await shot(name, await rectOf("document.forms.Preference"), 16);
  }

  // ---- 3. 盤（打てる場所） ----
  if (want("board")) {
    await page("index.html");
    await load("E4E5B3F4");
    await b.js(`(()=>{ const h=window.__h;
      h.mark(h.cell(4, 3), 1, {pad:-4, radius:40, at:'tr'});   // 打てる場所のしるし（D5）
      h.mark(h.cell(3, 5), 2, {pad:-4, radius:40, at:'tr'});   // 直前の手（赤い点。F4）
      return true })()`);
    await shot("board", await rectOf("document.getElementById('canvas')"), 12);
  }

  // ---- 4. ＜ ＞ 解析 と 棋譜 ----
  if (want("controls")) {
    await page("index.html");
    await load("E4E5B3F4F5F6E6D5");
    await b.js(`(()=>{ const h=window.__h; const q=s=>document.querySelector(s); const f=document.forms.Control; const bs=[...f.querySelectorAll('button')];
      h.mark(bs[0], 1); h.mark(bs[1], 2); h.mark(f.ana_role, 3); h.mark(bs[2], 4);
      h.mark(q('#log_title'), 5, {at:'tl'}); h.mark([...document.querySelectorAll('#log_button button')][0] || q('#log_button'), 6, {at:'tr'});
      return true })()`);
    const a = await rectOf("document.forms.Control");
    const l = await rectOf("document.getElementById('log_button')");
    await shot("controls", union(a, l, await rectOf("document.getElementById('log')")), 26);
  }

  // ---- 5. 解析（評価値が盤に出る）と、点数の内訳 ----
  if (want("analysis") || want("breakdown")) {
    await page("index.html");
    await load(RECORD);
    await b.js(`(async()=>{ document.forms.Control.ana_role.value='AI3'; await window.analysis(); await new Promise(r=>setTimeout(r,900)); return true })()`);
    if (want("analysis")) {
      await b.js(`(()=>{ const h=window.__h;
        h.mark(h.cell(0, 0), 1, {pad:-2, radius:12, at:'tr'});   // A1（角）
        h.mark(h.cell(4, 1), 2, {pad:-2, radius:12, at:'tr'});   // B5（角のとなりの斜め）
        return true })()`);
      await shot("analysis", await rectOf("document.getElementById('canvas')"), 12);
      await b.js("window.__h.clear(); true");
    }
    if (want("breakdown")) {
      await b.js(`(()=>{ const h=window.__h; const e=document.getElementById('breakdown'); e.scrollIntoView(); return true })()`);
      await b.sleep(400);
      await shot("breakdown", await rectOf("document.getElementById('breakdown')"), 12);
    }
  }

  // ---- 6. 評価盤エディタ ----
  if (want("editor")) {
    await page("index.html");
    await b.js(setCode(STUDENT, 1));
    await b.js(`(()=>{ document.getElementById('heatmap').open=true; const s=document.getElementById('hm-sym'); if(!s.checked) s.click(); return true })()`);
    await b.sleep(400);
    await b.js(`(()=>{ const h=window.__h; const q=s=>document.querySelector(s); const root=q('#heatmap');
      h.mark(q('#hm-sym').parentElement, 1, {at:'tl'});
      h.mark(root.querySelector('table, .hm-grid, .hm-board') || root.querySelectorAll('input[type=number]')[1].parentElement.parentElement, 2, {pad:6});
      return true })()`);
    await shot("editor", await rectOf("document.getElementById('heatmap')"), 14);
  }

  // ---- 7. 自分のAIのコード（共有リンク・ひな形） ----
  if (want("mycode")) {
    await page("index.html");
    await b.js("document.getElementById('heatmap').open=false; true");
    await b.js(`(()=>{ const h=window.__h; const bs=[...document.querySelectorAll('button')];
      const share=bs.find(x=>/共有リンクをコピー|Copy share link/.test(x.textContent)); const reset=bs.find(x=>/ひな形に戻す|Reset to template/.test(x.textContent));
      h.mark(share, 1); h.mark(reset, 2); h.mark(document.querySelector('.CodeMirror'), 3, {pad:2, radius:8});
      return true })()`);
    const share = await rectOf(`(${byText("button", "/共有リンクをコピー|Copy share link/")}).parentElement`);
    const cm = await rectOf("document.querySelector('.CodeMirror')");
    await shot("mycode", { x: share.x - 6, y: share.y - 40, w: Math.max(share.w, cm.w) + 12, h: cm.y - share.y + 40 + 330 }, 12);
  }

  // ---- 8. ミッション ----
  if (want("missions")) {
    await page("index.html");
    await b.js(setCode(STUDENT, 1));
    const res = await b.js(`(async()=>{
      const sleep=ms=>new Promise(r=>setTimeout(r,ms));
      const root=document.getElementById('missions'); root.open=true;
      const card=root.querySelectorAll('.ms-card')[0];
      [...card.querySelectorAll('button')].find(x=>/挑戦|Try with/.test(x.textContent)).click();
      for(let i=0;i<300 && !/局）|games\\)/.test(card.querySelector('.ms-result').textContent);i++) await sleep(200);
      card.querySelector('.ms-hints').open=false;
      return card.querySelector('.ms-result').textContent })()`);
    log("mission:", res);
    await b.js(`(()=>{ const h=window.__h; const root=document.getElementById('missions'); const card=root.querySelectorAll('.ms-card')[0];
      h.mark(root.querySelector('summary'), 1); h.mark([...card.querySelectorAll('button')].find(x=>/挑戦|Try with/.test(x.textContent)), 2); h.mark(card.querySelector('.ms-result'), 3);
      return true })()`);
    const r = await rectOf("document.getElementById('missions')");
    const first = await rectOf("document.querySelectorAll('#missions .ms-card')[0]");
    await shot("missions", { x: r.x, y: r.y, w: r.w, h: first.y + first.h - r.y + 6 }, 14);
  }

  // ---- 9. サンプルAIのコード ----
  if (want("samples")) {
    await page("index.html");
    await b.js(`(()=>{ const r=document.getElementById('samples'); r.open=true; const s=r.querySelector('select'); s.value='AI3'; s.dispatchEvent(new Event('change')); return true })()`);
    await b.sleep(500);
    await b.js(`(()=>{ const h=window.__h; const r=document.getElementById('samples');
      h.mark(r.querySelector('select'), 1); h.mark([...r.querySelectorAll('button')].find(x=>/エディタに入れる|Put this code/.test(x.textContent)), 2);
      h.mark(r.querySelector('pre, .CodeMirror, code') , 3, {pad:2, radius:8}); return true })()`);
    await shot("samples", await rectOf("document.getElementById('samples')"), 14, 1000);
  }

  // ---- 10. 対局の振り返り ----
  if (want("review")) {
    await page("index.html");
    // めいじん と ガブリ の1局を、棋譜にする（毎回、同じ）
    const rec = await b.js(`(async()=>{
      const { engineFor } = await import('/assets/js/engine/engine.js'); const { runAI } = await import('/assets/js/ai-core.js');
      const E = engineFor(6); const bd = E.initialBoard(); let turn = 1; let rec = ''; let seed = 7;
      for (;;) { const name = turn === 1 ? 'AI1' : 'AI3'; const r = runAI({ kind:'sample', name, board: Array.from(bd), turn, seed: seed++ }); const idx = r.move[0]*6+r.move[1]; rec += E.moveToString(idx); E.applyMove(bd, idx, turn); const nt = E.nextTurn(bd, turn); if (nt.over) break; turn = nt.turn; }
      return rec })()`);
    log("record:", rec);
    await load(rec);
    await b.js(`(async()=>{ const r=document.getElementById('review'); r.open=true; const btn=[...r.querySelectorAll('button')].find(x=>/振り返る|Review this/.test(x.textContent)); btn.click(); await new Promise(r=>setTimeout(r,2500)); return true })()`);
    await b.js(`(()=>{ const h=window.__h; const r=document.getElementById('review');
      h.mark([...r.querySelectorAll('button')].find(x=>/振り返る|Review this/.test(x.textContent)), 1); const c=r.querySelector('canvas, svg'); if (c) h.mark(c, 2, {pad:2, radius:6});
      return true })()`);
    await shot("review", await rectOf("document.getElementById('review')"), 14, 1000);
  }

  // ---- 11. 8×8 の盤 ----
  if (want("board8")) {
    await page("index.html?size=8");
    await b.js(`(()=>{ const f=document.forms.Preference; f.black_role.value='0'; f.white_role.value='NNL5'; true })()`);
    await load("F5D6C3D3C4");
    await b.js(`(()=>{ const h=window.__h; const f=document.forms.Preference; h.mark(document.getElementById('board_size'), 1, {at:'tr'}); h.mark(f.white_role, 2); h.mark(document.getElementById('canvas'), 3, {pad:2}); return true })()`);
    const f = await rectOf("document.forms.Preference");
    const cv = await rectOf("document.getElementById('canvas')");
    await shot("board8", { x: f.x, y: f.y, w: f.w, h: cv.y + cv.h - f.y }, 14);
  }

  // ---- 12. 大会 ----
  if (want("tournament-entries") || want("tournament-start") || want("tournament-result")) {
    // 主ページで「自分のAI」を書いて（自動で保存される）から、大会のページへ
    await page("index.html");
    await b.js(setCode(STUDENT, 1));
    await b.sleep(800);
    await page("tournament.html", true);
    await b.js(`(async()=>{
      const sleep=ms=>new Promise(r=>setTimeout(r,ms));
      const set=(id,v)=>{const e=document.getElementById(id); if(!e) return; if(e.type==='checkbox'){ if(e.checked!==v) e.click(); } else { e.value=v; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); } };
      set('sample-AI6', false); set('sample-AI5', false); set('sample-AI4', false);
      set('use-mine', true); set('mine-name', '${EN ? "Team 1 AI" : "1班のAI"}'); set('s-rounds', '5');
      await sleep(400); return true })()`);
    if (want("tournament-entries")) {
      await b.js(`(()=>{ const h=window.__h; const q=s=>document.querySelector(s);
        h.mark(q('#sample-list'), 1); h.mark(q('#use-mine').closest('fieldset, div'), 2); h.mark(q('#links'), 3, {pad:6});
        return true })()`);
      const e = await rectOf("document.getElementById('sample-list').closest('fieldset')");
      const l = await rectOf("document.getElementById('add-links')");
      await shot("tournament-entries", { x: e.x - 10, y: e.y - 10, w: 1260, h: l.y + l.h - e.y + 40 }, 20);
      await b.js("window.__h.clear(); true");
    }
    if (want("tournament-start")) {
      await b.js(`(()=>{ const h=window.__h; const q=s=>document.querySelector(s);
        h.mark(q('#s-rounds').closest('div'), 1); h.mark(q('#start'), 2);
        return true })()`);
      const r = await rectOf("document.getElementById('s-rounds').closest('div')");
      const s = await rectOf("document.getElementById('start')");
      await shot("tournament-start", { x: r.x - 10, y: r.y - 50, w: 1260, h: s.y + s.h - r.y + 90 }, 20);
      await b.js("window.__h.clear(); true");
    }
    if (want("tournament-result")) {
      const done = await b.js(`(async()=>{
        const sleep=ms=>new Promise(r=>setTimeout(r,ms));
        document.getElementById('start').click();
        for(let i=0;i<900;i++){ await sleep(300); if(document.getElementById('stop').disabled && /順位|Rank/.test(document.body.innerText)) break; }
        return 'done' })()`);
      log("tournament:", done);
      await b.js(`(()=>{ const h=window.__h; const q=s=>document.querySelector(s); h.mark(q('#standings'), 1); h.mark(q('#matrix'), 2); return true })()`);
      const r = await rectOf("document.getElementById('results')");
      await shot("tournament-result", r, 12, 1400);
    }
  }

  // ---- 13. 何局も続けて戦わせる（勝敗数） ----
  if (want("winbar") || want("winbar-plain")) {
    await page("index.html");
    await b.js(`(async()=>{ const f=document.forms.Preference; f.black_role.value='AI3'; f.white_role.value='AI2'; f.game_speed.value='2';
      [...f.querySelectorAll('button')].find(x=>/設定|Settings/.test(x.textContent)).click(); await new Promise(r=>setTimeout(r,14000)); return true })()`);
    await b.js(`(()=>{ const h=window.__h; const f=document.forms.Preference; const q=s=>document.querySelector(s);
      h.mark(f.black_role, 1); h.mark(f.white_role, 2); h.mark(f.game_speed, 3); h.mark(q('#black_wins').parentElement, 4); return true })()`);
    const f = await rectOf("document.forms.Preference");
    const w = await rectOf("document.getElementById('black_wins').parentElement");
    // 設定と、勝敗数を、1枚に（間は、切る）。2枚の写真を、別々に撮る
    await shot("winbar-settings", f, 16);
    await shot("winbar", w, 16);
    await b.js("window.__h.clear(); true");
    await shot("winbar-plain", w, 8);   // 番号なし（操作方法のページ用）
  }
} finally {
  await Promise.race([b.close(), new Promise((r) => setTimeout(r, 3000))]);
  // Browser.close が返らないことがあるので、この撮影用プロファイルの Chrome をまとめて止める
  if (process.platform === "win32") {
    const ps = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${b.dir}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`;
    spawnSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore" });
  } else b.proc.kill();
}
process.exit(0);
