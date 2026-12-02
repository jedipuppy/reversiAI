// Lv.6（めいじん）の評価の数字を、対局のデータから求める（最小2乗法）。
//   使い方: node tools/lv6/fit.mjs <データ.bin,データ.bin,...> [出力=assets/js/engine/lv6-weights.js]
//   序盤（空き22以上）と、中盤（空き13〜21）で、別々に求める（空き12以下は、読み切るので、使わない）。
//   評価 = 切片 ＋ Σ（場所の種類ごとの重み × （自分の石 − 相手の石）の数） ＋ mobility・frontier・xsquare・csquare・edge の重み × 材料
//   出力する数字は、小数1桁に丸める（読みやすさのため。丸めた数字で評価するので、強さも、丸めたあとのもので確かめる）。
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { vector } from "./features.mjs";

const [filesArg, out = "assets/js/engine/lv6-weights.js"] = process.argv.slice(2);
const files = filesArg.split(",");
const PHASES = [[22, 30], [13, 21]];
const N_FEAT = 11; // 6（場所）＋ 5（材料）

function solveRidge(X, y, lam) {
  const d = X[0].length;
  const n = d + 1;
  const A = Array.from({ length: n }, () => new Float64Array(n));
  const b = new Float64Array(n);
  for (let i = 0; i < X.length; i++) {
    const x = [...X[i], 1];
    for (let a = 0; a < n; a++) {
      b[a] += x[a] * y[i];
      for (let c = 0; c < n; c++) A[a][c] += x[a] * x[c];
    }
  }
  for (let a = 0; a < d; a++) A[a][a] += lam;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = i + 1; r < n; r++) {
      const k = M[r][i] / M[i][i];
      for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c];
    }
  }
  const w = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let c = i + 1; c < n; c++) s -= M[i][c] * w[c];
    w[i] = s / M[i][i];
  }
  return w; // 最後が切片
}

const data = files.map((f) => readFileSync(f));
let total = 0;
for (const b of data) total += b.length / 40;
const rows = PHASES.map(() => ({ X: [], y: [], Xv: [], yv: [] }));
let k = 0;
for (const buf of data) {
  for (let i = 0; i < buf.length / 40; i++, k++) {
    const e = buf.readInt8(i * 40 + 36);
    const p = PHASES.findIndex(([lo, hi]) => e >= lo && e <= hi);
    if (p < 0) continue;
    const board = new Int8Array(buf.buffer, buf.byteOffset + i * 40, 36);
    const v = vector(board);
    const label = buf.readInt8(i * 40 + 37);
    if (k % 10 === 0) { rows[p].Xv.push(v); rows[p].yv.push(label); } else { rows[p].X.push(v); rows[p].y.push(label); }
  }
}

const r1 = (x) => Math.round(x * 10) / 10;
const phases = [];
PHASES.forEach(([lo, hi], p) => {
  const { X, y, Xv, yv } = rows[p];
  const w = solveRidge(X, y, 1);
  const rw = Array.from(w, r1);
  const rmse = (XX, yy, ww) => Math.sqrt(XX.reduce((s, r, i) => { let q = ww[N_FEAT]; for (let j = 0; j < N_FEAT; j++) q += r[j] * ww[j]; return s + (q - yy[i]) ** 2; }, 0) / XX.length);
  console.log(`空き ${lo}〜${hi}: 局面 ${X.length}、検証の誤差 ${rmse(Xv, yv, w).toFixed(2)}（丸めたあと ${rmse(Xv, yv, rw).toFixed(2)}）、何も予想しないときの誤差 ${Math.sqrt(yv.reduce((s, v) => s + v * v, 0) / yv.length).toFixed(2)}`);
  phases.push({ minEmpties: lo, cells: rw.slice(0, 6), mobility: rw[6], frontier: rw[7], xsquare: rw[8], csquare: rw[9], edge: rw[10], bias: rw[11] });
});

let commit = "unknown";
try { commit = execFileSync("git", ["-c", "safe.directory=*", "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(); } catch {}
const meta = { description: "evaluation weights of sample AI 6 (Meijin), least-squares fit to final disc difference of self-play games", files: files.map((f) => f.split(/[\\/]/).pop()), positions: total, commit };
writeFileSync(out, "// 自動生成: node tools/lv6/fit.mjs （手で編集しない）\n// 場所の種類（6つ）：A1（角）、B1、C1、B2（角のななめ）、C2、C3。ほかの材料は、engine/samples.js の AI6 を見る。\nexport default " + JSON.stringify({ meta, phases }, null, 1) + ";\n");
console.log("wrote", out);
