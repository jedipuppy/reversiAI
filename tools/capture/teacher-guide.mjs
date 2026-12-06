// 教員向け指導ガイド（teacher-guide.html）の画面写真を撮る（ヘッドレス Chrome）。
//   使い方: （リポジトリのルートで）python -m http.server 8768  →  node tools/capture/teacher-guide.mjs http://127.0.0.1:8768
//   出力先: assets/img/teacher-guide/
//   英語版の画面を撮る： HOWTO_LANG=en node tools/capture/teacher-guide.mjs  →  en/ のページを開いて、assets/img/teacher-guide/en/ に書く。
import { spawnSync } from "node:child_process";
import { launch, mkdirSync } from "./cdp.mjs";

const BASE = process.argv[2] || "http://127.0.0.1:8768";
const EN = process.env.HOWTO_LANG === "en";
const LANGDIR = EN ? "en/" : "";
const OUT = process.argv[3] || (EN ? "assets/img/teacher-guide/en" : "assets/img/teacher-guide");
mkdirSync(OUT, { recursive: true });
const b = await launch({ width: 1280, height: 900, dsf: 2, port: 9400 + Math.floor(Math.random() * 400) }); // 前回の Chrome が残っていても、ぶつからないように
const log = (...a) => console.log(...a);
const pad = (r, p = 10, maxH = 2000) => ({ x: r.x - p, y: r.y - p, width: r.width + 2 * p, height: Math.min(r.height + 2 * p, maxH) });

// 生徒がワークシートで決めそうな評価表（ア=角 100, イ=角のとなり -20, ウ=辺 10, エ=角の斜め -50, オ=1, カ=0）
const STUDENT = "[[100,-20,10,10,-20,100],[-20,-50,1,1,-50,-20],[10,1,0,0,1,10],[10,1,0,0,1,10],[-20,-50,1,1,-50,-20],[100,-20,10,10,-20,100]]";
// 角(A1)と、角の斜め(B5)が、どちらも打てる局面（黒番）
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

const runMission = (idx) => `(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const root=document.getElementById('missions'); root.open=true;
  const card=root.querySelectorAll('.ms-card')[${idx}];
  const btn=[...card.querySelectorAll('button')].find(x=>/挑戦|Try with/.test(x.textContent));
  btn.click();
  for(let i=0;i<200 && !/局）|games\\)/.test(card.querySelector('.ms-result').textContent);i++) await sleep(200);
  return card.querySelector('.ms-result').textContent;
})()`;

const cardRect = (idx) => `(()=>{const c=document.querySelectorAll('#missions .ms-card')[${idx}]; c.scrollIntoView({block:'center'}); const r=c.getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height}})()`;

await b.goto(`${BASE}/${LANGDIR}index.html`);
await b.sleep(800);
await b.js("document.querySelector('header').style.display='none'");

// 1. 対戦設定と盤（白番を Lv.1 ガブリ に）。数手すすめた盤
await b.js(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  document.getElementById('record').value='E4E5B3F4';
  window.loadRecord(); await sleep(300);
  document.Preference.black_role.value='0';
  document.Preference.white_role.value='AI1';
  window.scrollTo(0,0); return true;
})()`);
await b.sleep(400);
{
  const set = await b.js("(()=>{const r=document.forms.Preference.getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height}})()");
  const cv = await b.js("(()=>{const r=document.getElementById('canvas').closest('.col-md-6, .col-sm-12, div').getBoundingClientRect(); const c=document.getElementById('canvas').getBoundingClientRect(); return {x:c.left+scrollX,y:c.top+scrollY,width:c.width,height:c.height}})()");
  await b.shot(`${OUT}/tg-settings.png`, pad(set, 6));
  await b.shot(`${OUT}/tg-board.png`, pad(cv, 6));
  log("settings, board");
}

// 2. 評価盤エディタ（そろえる に✓、生徒の評価表）
await b.js(setCode(STUDENT, 1));
await b.js(`(()=>{const h=document.getElementById('heatmap'); h.open=true; const s=document.getElementById('hm-sym'); if(!s.checked) s.click(); return true})()`);
await b.sleep(400);
{
  const r = await b.rect("#heatmap");
  await b.sleep(300);
  await b.shot(`${OUT}/tg-editor.png`, pad(r, 8));
  // 共有リンクとひな形に戻すボタン（エディタの上）
  const s = await b.js(`(()=>{const btn=[...document.querySelectorAll('button')].find(x=>/共有リンク|share link/i.test(x.textContent)); const p=btn.parentElement; p.scrollIntoView({block:'center'}); const r=p.getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height}})()`);
  await b.sleep(300);
  await b.shot(`${OUT}/tg-share.png`, pad(s, 8));
  log("editor, share");
}

// 3. 解析（角 A1 と、角の斜め B5 が打てる局面）
await b.js(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  document.getElementById('record').value='${RECORD}';
  window.loadRecord(); await sleep(300);
  document.Control.ana_role.value='original';
  await window.analysis(); await sleep(800);
  window.scrollTo(0,0); return true;
})()`);
await b.sleep(400);
{
  const cv = await b.js("(()=>{const c=document.getElementById('canvas').getBoundingClientRect(); return {x:c.left+scrollX,y:c.top+scrollY,width:c.width,height:c.height}})()");
  await b.shot(`${OUT}/tg-analysis.png`, pad(cv, 6));
  const ctl = await b.js("(()=>{const r=document.forms.Control.getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height}})()");
  await b.shot(`${OUT}/tg-controls.png`, pad(ctl, 6));
  const bd = await b.rect("#breakdown");
  await b.sleep(300);
  if (bd) await b.shot(`${OUT}/tg-breakdown.png`, pad(bd, 8));
  log("analysis");
}

// 4. ミッション1（生徒の評価表で、クリア）
log("m1:", await b.js(runMission(0)));
await b.sleep(300);
await b.shot(`${OUT}/tg-mission1.png`, pad(await b.js(cardRect(0)), 6));

// 5. ミッション2：係数 1 のままだと、届かない → 係数 0 でクリア
log("m2 ff=1:", await b.js(runMission(1)));
await b.sleep(300);
await b.shot(`${OUT}/tg-mission2-miss.png`, pad(await b.js(cardRect(1)), 6));
await b.js(setCode(STUDENT, -1));
log("m2 ff=-1:", await b.js(runMission(1)));
await b.sleep(300);
await b.shot(`${OUT}/tg-mission2-clear.png`, pad(await b.js(cardRect(1)), 6));

// 6. 大会の結果（サンプルAIだけで、短く）
await b.goto(`${BASE}/${LANGDIR}tournament.html`);
await b.sleep(800);
await b.js("document.querySelector('header').style.display='none'");
const started = await b.js(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const set=(id,v)=>{const e=document.getElementById(id); if(e.type==='checkbox'){ if(e.checked!==v) e.click(); } else { e.value=v; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); } };
  set('sample-AI6', false); set('sample-AI4', false); set('sample-AI5', false);
  set('use-mine', true); set('mine-name', '${EN ? "Team 1 AI" : "1班のAI"}'); set('s-rounds', '5');
  await sleep(300);
  const btn=[...document.querySelectorAll('button')].find(x=>/大会を始める|Start tournament/.test(x.textContent));
  if(!btn) return 'no start button';
  btn.click();
  for(let i=0;i<600;i++){ await sleep(300); if(/順位|Rank/.test(document.body.innerText) && ![...document.querySelectorAll('button')].find(x=>/止める|Stop/.test(x.textContent) && !x.disabled)) break; }
  return 'done';
})()`);
log("tournament:", started);
{
  const res = await b.js(`(()=>{const h=[...document.querySelectorAll('h2,h3,h4,h5,summary,legend')].find(x=>/3\\. (結果|Results)/.test(x.textContent)); const el=h.closest('section, fieldset, .card, div'); el.scrollIntoView(); const r=el.getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height}})()`);
  await b.sleep(300);
  await b.shot(`${OUT}/tg-tournament.png`, pad(res, 8, 1100));
  log("tournament shot");
}

// 7. ワークシート（印刷したときのイメージ）
await b.send("Emulation.setDeviceMetricsOverride", { width: 860, height: 1200, deviceScaleFactor: 2, mobile: false });
await b.goto(`${BASE}/${LANGDIR}worksheet.html`);
await b.sleep(600);
{
  await b.send("Emulation.setEmulatedMedia", { media: "print" });
  await b.sleep(300);
  const r = await b.js("(()=>{const m=document.querySelector('main'); const r=m.getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height}})()");
  await b.shot(`${OUT}/tg-worksheet.png`, { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, r.width * 1.414) });
  log("worksheet");
}

await Promise.race([b.close(), new Promise((r) => setTimeout(r, 3000))]);
// Browser.close が返らないことや、Chrome の本体が別プロセスで残ることがあるので、この撮影用プロファイルの Chrome をまとめて止める
if (process.platform === "win32") {
  const ps = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${b.dir}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`;
  spawnSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore" });
} else b.proc.kill();
process.exit(0);
