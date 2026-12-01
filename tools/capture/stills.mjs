// アプリの画面を、高解像度で撮る（ヘッドレス Chrome）。サイトの教材ページ用。
//   使い方: （リポジトリのルートで）python -m http.server 8768  →  node tools/capture/stills.mjs http://127.0.0.1:8768 出力先
import { launch, mkdirSync } from "./cdp.mjs";

const OUT = process.argv[3] || "capture-out"; // 出力先（第2引数）
const BASE = process.argv[2] || "http://127.0.0.1:8768"; // アプリのURL（第1引数。リポジトリのルートを、http で配っておく）
mkdirSync(OUT, { recursive: true });
const b = await launch({ width: 1360, height: 900, dsf: 1.5 });
const log = (...a) => console.log(...a);
const corner = "[100, -20, 4, 4, -20, 100],\\n    [-20, -50, 2, 2, -50, -20],\\n    [4, 2, 0, 0, 2, 4],\\n    [4, 2, 0, 0, 2, 4],\\n    [-20, -50, 2, 2, -50, -20],\\n    [100, -20, 4, 4, -20, 100]";

// ---- 主ページ ----
await b.goto(`${BASE}/index.html`);
await b.js(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  await sleep(800);
  const tpl = await (await fetch('/assets/js/othello-AI.js')).text();
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  const code = tpl.split(String.fromCharCode(13)).join('').replace(/\\[1, 1, 1, 1, 1, 1\\],\\s*\\[1, 1, 1, 1, 1, 1\\],\\s*\\[1, 1, 1, 1, 1, 1\\],\\s*\\[1, 1, 1, 1, 1, 1\\],\\s*\\[1, 1, 1, 1, 1, 1\\],\\s*\\[1, 1, 1, 1, 1, 1\\]/, ${JSON.stringify(corner)}.split('\\\\n').join(String.fromCharCode(10)));
  cm.setValue(code);
  await sleep(500);
  document.getElementById('record').value='B3B4C5B6A4A3A2B2E4D5C2A1';
  window.loadRecord();
  await sleep(300);
  document.Control.ana_role.value='original';
  await window.analysis();
  await sleep(700);
  return true;
})()`);
await b.js("window.scrollTo(0,0)");
await b.sleep(300);
await b.shot(`${OUT}/app-main.png`);
log("app-main");

// 点数の内訳（盤の下）
const bd = await b.rect("#breakdown");
if (bd) {
  await b.js("window.scrollTo(0, document.getElementById('breakdown').getBoundingClientRect().top + scrollY - 520)");
  await b.sleep(300);
  await b.shot(`${OUT}/app-breakdown.png`);
  log("app-breakdown");
}

await b.js("document.querySelector('header').style.visibility='hidden'");
// ミッション：1を挑戦してクリア
await b.js("window.scrollTo(0,0)");
await b.js(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const root=document.getElementById('missions'); root.open=true;
  const card=root.querySelectorAll('.ms-card')[0];
  [...card.querySelectorAll('button')].find(x=>/挑戦/.test(x.textContent)).click();
  for(let i=0;i<60 && !/勝/.test(card.querySelector('.ms-result').textContent);i++) await sleep(300);
  card.querySelector('.ms-hints').open = true;
  return card.querySelector('.ms-result').textContent;
})()`).then((t) => log("mission1:", t));
const mr = await b.rect("#missions");
await b.sleep(300);
await b.shot(`${OUT}/app-missions.png`, { x: mr.x - 12, y: mr.y - 12, width: mr.width + 24, height: Math.min(mr.height + 24, 760) });
log("app-missions");

// サンプルAIのコード（AI5）
await b.js(`(()=>{ document.getElementById('missions').open=false; const r=document.getElementById('samples'); r.open=true; const s=r.querySelector('select'); s.value='AI5'; s.dispatchEvent(new Event('change')); r.scrollIntoView(); return 1 })()`);
await b.sleep(300);
const sr = await b.rect("#samples");
await b.shot(`${OUT}/app-samples.png`, { x: sr.x - 2, y: sr.y - 2, width: sr.width + 4, height: sr.height + 4 });
log("app-samples");

// ---- 研究室 ----
await b.goto(`${BASE}/lab.html`);
await b.js(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  await sleep(500);
  document.getElementById('lab-seed').value='7';
  document.getElementById('lab-start').click();
  for(let i=0;i<100 && !document.getElementById('lab-stop').disabled===false;i++) await sleep(100);
  for(let i=0;i<200 && document.getElementById('lab-stop').disabled===false;i++) await sleep(100);
  await sleep(300);
  return document.getElementById('lab-status').textContent;
})()`).then((t) => log("lab:", t));
await b.js("document.querySelector('header').style.visibility='hidden'");
const evo = await b.rect("section[aria-labelledby='h-evo']");
await b.shot(`${OUT}/app-lab.png`, { x: evo.x - 8, y: evo.y - 8, width: evo.width + 16, height: evo.height + 16 });
log("app-lab");
const nn = await b.rect("section[aria-labelledby='h-nn']");
await b.shot(`${OUT}/app-lab-nn.png`, { x: nn.x - 8, y: nn.y - 8, width: nn.width + 16, height: nn.height + 16 });
log("app-lab-nn");
const eg = await b.rect("section[aria-labelledby='h-edge']");
if (eg) {
  await b.shot(`${OUT}/app-lab-edge.png`, { x: eg.x - 8, y: eg.y - 8, width: eg.width + 16, height: Math.min(eg.height + 16, 1500) });
  log("app-lab-edge");
}

// ---- 大会 ----
await b.goto(`${BASE}/tournament.html`);
await b.js(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  await sleep(500);
  for (const id of ['ml-MCTS400','ml-NN1000d2']) { const c=document.getElementById(id); c.checked=true; c.dispatchEvent(new Event('change')); }
  const mine=document.getElementById('use-mine'); if(mine.checked){mine.checked=false; mine.dispatchEvent(new Event('change'));}
  document.getElementById('s-rounds').value='6';
  document.getElementById('start').click();
  for(let i=0;i<300 && document.getElementById('start').disabled;i++) await sleep(200);
  await sleep(500);
  return document.getElementById('results').hidden;
})()`).then((h) => log("tournament hidden:", h));
await b.js("document.querySelector('header').style.visibility='hidden'");
const res = await b.rect("#results");
await b.shot(`${OUT}/app-tournament.png`, { x: res.x - 8, y: res.y - 8, width: res.width + 16, height: Math.min(res.height + 16, 1100) });
log("app-tournament");

// ---- ワークシート ----
await b.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 1300, deviceScaleFactor: 1.5, mobile: false });
await b.goto(`${BASE}/worksheet.html`);
await b.js("document.querySelector('.toolbar').style.display='none'");
const ws = await b.rect("main");
await b.shot(`${OUT}/app-worksheet.png`, { x: ws.x, y: ws.y, width: ws.width, height: ws.height });
log("app-worksheet");
await b.close();
