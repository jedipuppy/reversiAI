// 学習データの、終盤の局面の「正解」を、読み切った本当の値に取りかえる。
//   使い方: node tools/lv6/relabel.mjs <入力.bin> <出力.bin> [最大の空き=14] [スレッド数=20]
//   対局の最後の石数差は、ランダムな手や、読み間違いを含むので、ばらつきが大きい。空きが少ない局面は、最後まで読み切った値（両者が最善を尽くしたときの石数差）のほうが、正しい目標になる。
//   形式は、datagen.mjs と同じ（1局面 = 40バイト。最後から3バイトめ：石数差）。
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createEngine } from "../../assets/js/engine/engine.js";

const E = createEngine(6);

if (isMainThread) {
  const [inFile, outFile, maxArg = "14", threadsArg = "20"] = process.argv.slice(2);
  const buf = readFileSync(inFile);
  const n = buf.length / 40;
  const threads = Number(threadsArg);
  const out = Buffer.from(buf); // コピー
  const per = Math.ceil(n / threads);
  let relabeled = 0;
  await Promise.all(
    Array.from({ length: threads }, (_, w) =>
      new Promise((res, rej) => {
        const from = w * per;
        const to = Math.min(n, from + per);
        const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { chunk: buf.subarray(from * 40, to * 40), max: Number(maxArg) } });
        wk.on("message", (m) => {
          Buffer.from(m.data).copy(out, from * 40);
          relabeled += m.count;
        });
        wk.on("error", rej);
        wk.on("exit", res);
      })
    )
  );
  writeFileSync(outFile, out);
  console.log(`wrote ${outFile}: ${n} 局面のうち、${relabeled} 局面を、読み切った値にした（空き ${maxArg} 以下）`);
} else {
  const { chunk, max } = workerData;
  const buf = Buffer.from(chunk);
  let count = 0;
  const board = new Int8Array(36);
  for (let i = 0; i < buf.length / 40; i++) {
    const empties = buf.readInt8(i * 40 + 36);
    if (empties > max || empties < 1) continue;
    for (let k = 0; k < 36; k++) board[k] = buf.readInt8(i * 40 + k);
    buf.writeInt8(E.solve(board, 1), i * 40 + 37); // 手番の側 = 1。値は、手番の側から見た石数差
    count++;
  }
  parentPort.postMessage({ data: buf, count });
}
