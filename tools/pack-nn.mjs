// distill-nn.mjs で学習したネットワーク（JSON）を、assets/models/nn-v3.js にまとめる。
//   使い方: node tools/pack-nn.mjs <net.json> <学習に使ったデータの説明> [--epochs 10] [--out assets/models/nn-v3.js]
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const [netFile, source, ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
const out = args.out ?? "assets/models/nn-v3.js";
const net = JSON.parse(readFileSync(netFile, "utf8"));
let commit = "unknown";
try { commit = execFileSync("git", ["-c", "safe.directory=*", "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(); } catch {}
const meta = {
  description: "6x6 reversi value network (152 inputs, 2 hidden layers), trained by supervised learning on strong self-play games (final disc difference; exact values for 14 or fewer empties)",
  source, epochs: Number(args.epochs ?? 10), hidden: net.H1, hidden2: net.H2, hidden3: net.H3 || 0, commit,
};
writeFileSync(out, "// 自動生成: node tools/distill-nn.mjs と tools/pack-nn.mjs （手で編集しない）\nexport default " + JSON.stringify({ meta, net }) + ";\n");
console.log("wrote", out, (JSON.stringify(net).length / 1024).toFixed(0) + "KB");
