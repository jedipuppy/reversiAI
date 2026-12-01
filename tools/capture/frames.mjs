// 研究室の進化・ミッションの挑戦を、コマ撮りする（アニメーション WebP の元になる jpg）。
//   使い方: node tools/capture/frames.mjs http://127.0.0.1:8768 出力先   → 出力先/lab/*.jpg、出力先/mission/*.jpg
//   アニメーション WebP にまとめるのは、tools/capture/make-webp.py
import { launch, mkdirSync } from "./cdp.mjs";
import { writeFileSync } from "node:fs";

const BASE = process.argv[2] || "http://127.0.0.1:8768";
const ROOT = process.argv[3] || "capture-out";
const b = await launch({ width: 1180, height: 900, dsf: 2, port: 9334 });

async function grab(dir, clip, until, maxFrames = 80) {
  mkdirSync(`${ROOT}/${dir}`, { recursive: true });
  let n = 0;
  const t0 = Date.now();
  for (; n < maxFrames; n++) {
    const r = await b.send("Page.captureScreenshot", { format: "jpeg", quality: 82, captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
    writeFileSync(`${ROOT}/${dir}/f${String(n).padStart(3, "0")}.jpg`, Buffer.from(r.data, "base64"));
    if (await b.js(until)) { n++; break; }
  }
  // 最後の結果を、少し長く見せる（同じコマを足す）
  for (let k = 0; k < 6; k++) {
    const r = await b.send("Page.captureScreenshot", { format: "jpeg", quality: 82, captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
    writeFileSync(`${ROOT}/${dir}/f${String(n + k).padStart(3, "0")}.jpg`, Buffer.from(r.data, "base64"));
  }
  console.log(dir, n + 6, "frames", ((Date.now() - t0) / 1000).toFixed(1) + "s");
}

// ---- 研究室：進化の様子 ----
await b.goto(`${BASE}/lab.html`);
await b.js("document.querySelector('header').style.visibility='hidden'; document.getElementById('lab-gens').value='60'; document.getElementById('lab-games').value='60'; document.getElementById('lab-seed').value='11'; 1");
let r = await b.rect("section[aria-labelledby='h-evo']");
// 「できたAIを使う」より上（グラフ・評価表まで）だけを撮る
const res = await b.rect("#lab-result");
await b.js("document.getElementById('lab-start').click(); 1");
await b.sleep(900);
const evo = await b.js(`(()=>{const e=document.querySelector("section[aria-labelledby='h-evo']").getBoundingClientRect(); const c=document.getElementById('lab-chart').getBoundingClientRect(); const h=document.getElementById('lab-heat').getBoundingClientRect(); return {x:e.left+scrollX, y:e.top+scrollY, w:e.width, chartTop:c.top+scrollY, heatBottom:h.bottom+scrollY}})()`);
const clipLab = { x: evo.x, y: evo.chartTop - 70, width: evo.w, height: evo.heatBottom - evo.chartTop + 150 };
await grab("lab", clipLab, "document.getElementById('lab-stop').disabled === true", 90);

// ---- ミッション：挑戦する ----
await b.goto(`${BASE}/index.html`);
await b.js(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  await sleep(800);
  const tpl = await (await fetch('/assets/js/othello-AI.js')).text();
  const cm = document.querySelector('.CodeMirror').CodeMirror;
  const rows = "[100, -20, 4, 4, -20, 100],|[-20, -50, 2, 2, -50, -20],|[4, 2, 0, 0, 2, 4],|[4, 2, 0, 0, 2, 4],|[-20, -50, 2, 2, -50, -20],|[100, -20, 4, 4, -20, 100]".split('|').join(String.fromCharCode(10)+'    ');
  const t = tpl.split(String.fromCharCode(13)).join('');
  const a = t.indexOf('const boardScore = [') + 'const boardScore = ['.length;
  const z = t.indexOf('];', a);
  cm.setValue(t.slice(0, a) + String.fromCharCode(10) + '    ' + rows + String.fromCharCode(10) + t.slice(z));
  document.querySelector('header').style.visibility='hidden';
  const root = document.getElementById('missions'); root.open = true;
  await sleep(500);
  return 1;
})()`);
const mr = await b.js(`(()=>{const e=document.querySelectorAll('#missions .ms-card')[0].getBoundingClientRect(); return {x:e.left+scrollX-6, y:e.top+scrollY-6, width:e.width+12, height:e.height+12+170}})()`);
await b.js(`window.__t = setTimeout(()=>{ const c=document.querySelectorAll('#missions .ms-card')[0]; [...c.querySelectorAll('button')].find(x=>/挑戦/.test(x.textContent)).click(); }, 600); 1`);
await grab("mission", mr, "/勝/.test(document.querySelectorAll('#missions .ms-card')[0].querySelector('.ms-result').textContent)", 60);

await b.close();
