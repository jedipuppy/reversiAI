// ミッションの、模範解答の材料（テストと測定用。配信しない）。ひな形（othello-AI.js）の数字を書き換えて作る。
import { readFileSync } from "node:fs";
import { findEvalBoard, findNumberVar, applyChanges } from "../assets/js/lesson/code-parse.js";

export const TEMPLATE = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");

export const TEMPLATE8 = readFileSync(new URL("../assets/js/othello-AI-8.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");

// ひな形の、評価表と係数の数字だけを変える（size：6 か 8）
export function withTable(table, factor, size = 6) {
  const tpl = size === 8 ? TEMPLATE8 : TEMPLATE;
  const t = findEvalBoard(tpl, size);
  const f = findNumberVar(tpl, "flipFactor");
  if (!t.ok || !f.ok) throw new Error("ひな形を読み取れませんでした");
  const changes = t.cells.map((c, i) => ({ from: c.from, to: c.to, value: table[Math.floor(i / size)][i % size] }));
  changes.push({ from: f.from, to: f.to, value: factor });
  return applyChanges(tpl, changes);
}

export const TABLE_CORNER = [
  [30, -5, 2, 2, -5, 30],
  [-5, -10, 1, 1, -10, -5],
  [2, 1, 0, 0, 1, 2],
  [2, 1, 0, 0, 1, 2],
  [-5, -10, 1, 1, -10, -5],
  [30, -5, 2, 2, -5, 30],
];

// 8×8：角を大きく、角のとなりを小さくした、かんたんな表
export const TABLE8_CORNER = [
  [30, -5, 2, 2, 2, 2, -5, 30],
  [-5, -10, 1, 1, 1, 1, -10, -5],
  [2, 1, 0, 0, 0, 0, 1, 2],
  [2, 1, 0, 0, 0, 0, 1, 2],
  [2, 1, 0, 0, 0, 0, 1, 2],
  [2, 1, 0, 0, 0, 0, 1, 2],
  [-5, -10, 1, 1, 1, 1, -10, -5],
  [30, -5, 2, 2, 2, 2, -5, 30],
];
