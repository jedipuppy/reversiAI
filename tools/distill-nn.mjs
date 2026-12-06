// 強いAIの対局の記録から、ネットワークを学習する（教師あり学習）。
//   使い方: node tools/distill-nn.mjs <データ.bin,データ.bin,...> <出力.json> [--epochs 4] [--hidden 64] [--hidden2 32] [--hidden3 0] [--min-empties 6] [--seed 1] [--lr0 0.003] [--lr1 0.0003] [--batch 256] [--size 6|8]
//   データは、tools/lv6/datagen.mjs が作ったもの（1局面 = n+4 バイト（n = マスの数。6×6 は 40、8×8 は 68）：盤 n（手番の側 = 1）、空きの数、最後の石数差）。
//   --size 8 のときは、8×8 のデータ・ネットワーク（入力 264 個）。検証の局面は、対局ごとのまとまり（連続した 1000 局面おき）で取り分ける（同じ対局の局面が、学習と検証に分かれないように）。6×6 は、昔のとおり、ランダムに 2%。
//   目標：最後の石数差÷n（手番の側から見て）。盤は、ランダムに回して・裏返して使う（8通り）。
//   出力：ネットワークの数字（JSON）。assets/models/ に入れる形（nn-v3.js）にするのは、tools/pack-nn.mjs。
import { readFileSync, writeFileSync } from "node:fs";
import { mulberry32 } from "../assets/js/engine/prng.js";
import * as nn from "../assets/js/ml/mlp.js";

const [filesArg, out, ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const epochs = Number(args.epochs ?? 4);
const hidden = Number(args.hidden ?? 64);
const hidden2 = Number(args.hidden2 ?? 32);
const hidden3 = Number(args.hidden3 ?? 0);
const minEmpties = Number(args["min-empties"] ?? 6);
const seed = Number(args.seed ?? 1);
const lr0 = Number(args.lr0 ?? 0.003);
const lr1 = Number(args.lr1 ?? 0.0003);
const batch = Number(args.batch ?? 256);
const SIZE = Number(args.size ?? 6);
const NN = SIZE * SIZE;
const REC = NN + 4;
const spec = nn.nnSpec(SIZE);

// 読み込む（ふるい分けて、必要な局面の番号だけ持つ）
const buffers = filesArg.split(",").map((f) => readFileSync(f));
const index = []; // [バッファの番号, 局面の番号]
buffers.forEach((buf, b) => {
  for (let i = 0; i < buf.length / REC; i++) {
    const e = buf.readInt8(i * REC + NN);
    if (e >= minEmpties && e <= NN - 4) index.push(b * 0x10000000 + i);
  }
});
console.log(`局面 ${index.length}`);
const rng = mulberry32(seed);
// 検証用に、2%を取り分ける（6×6：シャッフルしてから。8×8：連続した 1000 局面のまとまりを、50個に1個）
let val;
let train;
if (SIZE === 6) {
  for (let i = index.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [index[i], index[j]] = [index[j], index[i]];
  }
  const nVal = Math.floor(index.length * 0.02);
  val = index.slice(0, nVal);
  train = index.slice(nVal);
} else {
  const isVal = (c) => Math.floor((c % 0x10000000) / 1000) % 50 === 25;
  val = index.filter(isVal);
  train = index.filter((c) => !isVal(c));
  for (let i = val.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [val[i], val[j]] = [val[j], val[i]];
  }
}

const board = new Int8Array(NN);
function sampleOf(code, sym) {
  const buf = buffers[Math.floor(code / 0x10000000)];
  const i = code % 0x10000000;
  for (let k = 0; k < NN; k++) board[k] = buf.readInt8(i * REC + k);
  const y = Math.max(-1, Math.min(1, buf.readInt8(i * REC + NN + 1) / NN));
  const active = new Int32Array(spec.maxActive);
  return { active, n: nn.activeInputs(board, 1, active, sym), y };
}

const net = nn.createNet(hidden, hidden2, rng, hidden3, SIZE);
const adam = nn.createAdam(net);
const valSamples = val.slice(0, 20000).map((c) => sampleOf(c, 0));
const valLoss = () => {
  let s = 0;
  for (const v of valSamples) {
    const p = nn.forward(net, v.active, v.n);
    s += (p - v.y) * (p - v.y);
  }
  return s / valSamples.length;
};
console.log(`検証の誤差（学習前）：${valLoss().toFixed(4)}  何も予想しないとき：${(valSamples.reduce((a, v) => a + v.y * v.y, 0) / valSamples.length).toFixed(4)}`);

const stepsPerEpoch = Math.floor(train.length / batch);
const total = epochs * stepsPerEpoch;
let step = 0;
const t0 = Date.now();
for (let ep = 0; ep < epochs; ep++) {
  for (let i = train.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [train[i], train[j]] = [train[j], train[i]];
  }
  let loss = 0;
  for (let s = 0; s < stepsPerEpoch; s++, step++) {
    const lr = lr0 + (lr1 - lr0) * (step / total);
    const samples = [];
    for (let k = 0; k < batch; k++) samples.push(sampleOf(train[s * batch + k], Math.floor(rng() * 8)));
    loss += nn.trainBatch(net, adam, samples, lr);
    if ((s + 1) % 2000 === 0) console.log(`  epoch ${ep + 1}  step ${s + 1}/${stepsPerEpoch}  loss ${(loss / (s + 1)).toFixed(4)}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  console.log(`epoch ${ep + 1}/${epochs}  学習の誤差 ${(loss / stepsPerEpoch).toFixed(4)}  検証の誤差 ${valLoss().toFixed(4)}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  writeFileSync(out, JSON.stringify(nn.netToJSON(net)));
}
console.log("wrote", out);
