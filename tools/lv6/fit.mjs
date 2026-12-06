// Lv.6（めいじん）の評価の数字を、対局のデータから求める（最小2乗法）。
//   使い方: [LV6_SIZE=8] node tools/lv6/fit.mjs <データ.bin,データ.bin,...> [出力]
//     出力の初めの値：6×6 は assets/js/engine/lv6-weights.js、8×8 は lv6-weights-8.js（6×6 の数字を、まちがえて上書きしない）。
//   局面の進み具合（空きマスの数）で、段階に分けて、別々に求める。分け方は、engine/lv6-config.js（AI6 のコードと同じ値）。6×6 は、序盤（空き22以上）と、中盤（空き13〜21）。
//   評価 = 切片 ＋ Σ（場所の種類ごとの重み × （自分の石 − 相手の石）の数） ＋ mobility・frontier・xsquare・csquare・edge の重み × 材料
//   出力する数字は、小数1桁に丸める（読みやすさのため。丸めた数字で評価するので、強さも、丸めたあとのもので確かめる）。
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { vector, SIZE, NUM_CLASSES } from "./features.mjs";
import { LV6_CONFIG } from "../../assets/js/engine/lv6-config.js";

const NN = SIZE * SIZE;
const REC = NN + 4; // 1局面のバイト数
const [filesArg, out = SIZE === 6 ? "assets/js/engine/lv6-weights.js" : `assets/js/engine/lv6-weights-${SIZE}.js`] = process.argv.slice(2);
const files = filesArg.split(",");
const MINS = LV6_CONFIG[SIZE].phases;
const PHASES = MINS.map((lo, i) => [lo, i === 0 ? NN - 6 : MINS[i - 1] - 1]); // [空きの最小, 最大]。最大は、最初の2手（空き NN−4、NN−5）を除く（6×6 は 30。昔と同じ）
const N_FEAT = NUM_CLASSES + 5; // 場所の種類 ＋ 5（材料）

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
for (const b of data) total += b.length / REC;
const rows = PHASES.map(() => ({ X: [], y: [], Xv: [], yv: [] }));
let k = 0;
for (const buf of data) {
  for (let i = 0; i < buf.length / REC; i++, k++) {
    const e = buf.readInt8(i * REC + NN);
    const p = PHASES.findIndex(([lo, hi]) => e >= lo && e <= hi);
    if (p < 0) continue;
    const board = new Int8Array(buf.buffer, buf.byteOffset + i * REC, NN);
    const v = vector(board);
    const label = buf.readInt8(i * REC + NN + 1);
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
  const q = NUM_CLASSES;
  phases.push({ minEmpties: lo, cells: rw.slice(0, q), mobility: rw[q], frontier: rw[q + 1], xsquare: rw[q + 2], csquare: rw[q + 3], edge: rw[q + 4], bias: rw[q + 5] });
});

let commit = "unknown";
try { commit = execFileSync("git", ["-c", "safe.directory=*", "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(); } catch {}
const meta = { description: "evaluation weights of sample AI 6 (Meijin), least-squares fit to final disc difference of self-play games", files: files.map((f) => f.split(/[\\/]/).pop()), positions: total, commit };
writeFileSync(out, "// 自動生成: node tools/lv6/fit.mjs （手で編集しない）\n// 場所の種類（6×6 は6つ：A1（角）、B1、C1、B2（角のななめ）、C2、C3。8×8 は10個）。ほかの材料は、engine/samples.js の AI6 を見る。\nexport default " + JSON.stringify({ meta, phases }, null, 1) + ";\n");
console.log("wrote", out);
