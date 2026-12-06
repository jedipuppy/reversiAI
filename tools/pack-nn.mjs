// distill-nn.mjs で学習したネットワーク（JSON）を、assets/models/nn-v3.js にまとめる。
//   使い方: node tools/pack-nn.mjs <net.json> <学習に使ったデータの説明> [--epochs 10] [--size 6|8] [--out assets/models/nn-v3.js（6×6）| assets/models/nn-8-v1.js（8×8）]
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const [netFile, source, ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const size = Number(args.size ?? 6);
const out = args.out ?? (size === 6 ? "assets/models/nn-v3.js" : `assets/models/nn-${size}-v1.js`);
if (size !== 6 && /nn-v[0-9]\.js$/.test(out)) throw new Error("8×8 のネットワークで、6×6 のもの（nn-v2.js・nn-v3.js）を上書きしないでください");
const net = JSON.parse(readFileSync(netFile, "utf8"));
const nIn = 4 * size * size + 8;
if (net.w1.length !== net.H1 * nIn) throw new Error(`ネットワークの入力の数が、${size}×${size} の ${nIn} 個と合いません（${net.w1.length / net.H1}）`);
let commit = "unknown";
try { commit = execFileSync("git", ["-c", "safe.directory=*", "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(); } catch {}
const meta = {
  description: `${size}x${size} reversi value network (${nIn} inputs, 2 hidden layers), trained by supervised learning on strong self-play games (final disc difference; exact values for 14 or fewer empties)`,
  size, source, epochs: Number(args.epochs ?? 10), hidden: net.H1, hidden2: net.H2, hidden3: net.H3 || 0, commit,
};
writeFileSync(out, "// 自動生成: node tools/distill-nn.mjs と tools/pack-nn.mjs （手で編集しない）\nexport default " + JSON.stringify({ meta, net }) + ";\n");
console.log("wrote", out, (JSON.stringify(net).length / 1024).toFixed(0) + "KB");
