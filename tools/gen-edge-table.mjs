// v1 の reversi-core.js から辺のパターン表（729通り）を取り出して edge-table.js を作る（一度だけ使う）。
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const src = execFileSync("git", ["-c", "safe.directory=*", "show", "v1:assets/js/reversi-core.js"], { encoding: "utf8", maxBuffer: 1 << 26 });
const m = src.match(/eval_edge_list\s*=\s*\[([\s\S]*?)\];/);
const nums = m[1].split(",").map((s) => s.trim()).filter(Boolean).map(Number);
if (nums.length !== 729 || nums.some(Number.isNaN)) throw new Error("unexpected edge table: " + nums.length);
let out = "// 辺のパターン評価表（3の6乗＝729通り）。v1 の reversi-core.js の eval_edge_list と同じ値。\n// 添字 = Σ（辺の i 番目のマス × 3^i）。マスの値は 空き=0、黒=1、白=2。\nexport const EDGE_TABLE = [\n";
for (let i = 0; i < nums.length; i += 18) out += "  " + nums.slice(i, i + 18).join(", ") + ",\n";
out += "];\n";
writeFileSync("assets/js/engine/edge-table.js", out);
console.log("wrote", nums.length, "values");
