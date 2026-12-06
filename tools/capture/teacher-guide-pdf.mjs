// teacher-guide.html を A4 の PDF にする（ヘッドレス Chrome）。各ページのはみ出しも確かめる。
//   使い方: （リポジトリのルートで）python -m http.server 8768  →  node tools/capture/teacher-guide-pdf.mjs http://127.0.0.1:8768 [ページ画像の出力先]
//   英語版（en/teacher-guide.html → en/teacher-guide.pdf）: HOWTO_LANG=en node tools/capture/teacher-guide-pdf.mjs http://127.0.0.1:8768 [ページ画像の出力先]
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { launch, mkdirSync } from "./cdp.mjs";

const BASE = process.argv[2] || "http://127.0.0.1:8768";
const EN = process.env.HOWTO_LANG === "en";
const LANGDIR = EN ? "en/" : "";
const PNG_DIR = process.argv[3] || ""; // 指定したときだけ、各ページの画像を書き出す（確認用）
const b = await launch({ width: 900, height: 1200, dsf: 1.5, port: 9400 + Math.floor(Math.random() * 400) }); // 前回の Chrome が残っていても、ぶつからないように
await b.goto(`${BASE}/${LANGDIR}teacher-guide.html`);
await b.sleep(1200);
await b.send("Emulation.setEmulatedMedia", { media: "print" });
await b.sleep(400);

// はみ出しの確認（フッターより下に本文が来ていないか）
const report = await b.js(`(()=>{
  const mm = 96/25.4;
  return [...document.querySelectorAll('.page')].map((p,i)=>{
    const pr=p.getBoundingClientRect(); const ft=p.querySelector('.foot').getBoundingClientRect();
    let maxB=0; p.querySelectorAll('*').forEach(e=>{ if(e.closest('.foot')) return; const r=e.getBoundingClientRect(); if(r.height>0) maxB=Math.max(maxB,r.bottom); });
    const room=((ft.top-maxB)/mm).toFixed(1);
    return 'p'+(i+1)+': 余白 '+room+'mm'+(maxB>ft.top-1?'  ← はみ出し':'');
  }).join('\\n');
})()`);
console.log(report);

if (PNG_DIR) {
  mkdirSync(PNG_DIR, { recursive: true });
  const n = await b.js("document.querySelectorAll('.page').length");
  for (let i = 0; i < n; i++) {
    const r = await b.js(`(()=>{const p=document.querySelectorAll('.page')[${i}]; const r=p.getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height}})()`);
    await b.shot(`${PNG_DIR}/page-${String(i + 1).padStart(2, "0")}.png`, r);
  }
}

const pdf = await b.send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
writeFileSync(`${LANGDIR}teacher-guide.pdf`, Buffer.from(pdf.data, "base64"));
console.log(`${LANGDIR}teacher-guide.pdf`);
await Promise.race([b.close(), new Promise((r) => setTimeout(r, 3000))]);
// Browser.close が返らないことや、Chrome の本体が別プロセスで残ることがあるので、この撮影用プロファイルの Chrome をまとめて止める
if (process.platform === "win32") {
  const ps = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${b.dir}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`;
  spawnSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore" });
} else b.proc.kill();
process.exit(0);
