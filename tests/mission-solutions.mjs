// ミッションの、模範解答（テストと測定用。配信しない）。
//   生徒のコードと同じ形（board と turn を受け取り、return_arr を設定する）。ひな形（othello-AI.js）を書き換えて作る。
import { readFileSync } from "node:fs";

export const TEMPLATE = readFileSync(new URL("../assets/js/othello-AI.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");

const rows = (t) => t.map((r) => "    [" + r.join(", ") + "]").join(",\n");

// ひな形の、係数と評価表だけを変える
export function withTable(table, factor) {
  let code = TEMPLATE.replace(/let Factor_NumOfDiscs = [^;]*;/, `let Factor_NumOfDiscs = ${factor};`);
  code = code.replace(/let eval_board = \[[^\]]*\](?:,\s*\[[^\]]*\])*\s*\];?/, `let eval_board = [\n${rows(table)}\n];`);
  if (code === TEMPLATE) throw new Error("ひな形を書き換えられませんでした");
  return code;
}

// 開放度の項を足す（コードの中の評価値の式に）
export function withOpenness(code, factor) {
  const a = code.replace("let Factor_NumOfDiscs", `let Factor_NumOfOpeness = ${factor};\nlet Factor_NumOfDiscs`);
  const b = a.replace("Factor_NumOfDiscs * movelist[i][2] +", "Factor_NumOfDiscs * movelist[i][2] +\n        Factor_NumOfOpeness * movelist[i][3] +");
  if (b === code || !b.includes("Factor_NumOfOpeness * movelist")) throw new Error("開放度の項を足せませんでした");
  return b;
}

// 空きが少ないときは、最後まで読み切る（CountStoneAll を使う）。それ以外は、元のコード。
export function withEndgame(code, empties) {
  const exact = `
//終盤は、最後まで読み切る
let numSpace = CountStone(board)[2];
if (numSpace <= ${empties}) {
    let ml = MovelistFunc(board.copy(), turn);
    let endList = [];
    for (let i = 0; i < ml.length; i++) {
        let [nextBoard, nextTurn] = putStone(board.copy(), turn, ml[i][0], ml[i][1]);
        endList.push(CountStoneAll(nextBoard.copy(), nextTurn, 0));
    }
    let bi = turn == 1 ? endList.indexOf(Math.max.apply(null, endList)) : endList.indexOf(Math.min.apply(null, endList));
    return_arr = [[ml[bi][0], ml[bi][1]], endList];
} else {
`;
  const marker = "//評価値の計算";
  if (!code.includes(marker)) throw new Error("目印が見つかりません");
  return code.replace(marker, exact + marker) + "\n}\n";
}

export const TABLE_CORNER = [
  [30, -5, 2, 2, -5, 30],
  [-5, -10, 1, 1, -10, -5],
  [2, 1, 0, 0, 1, 2],
  [2, 1, 0, 0, 1, 2],
  [-5, -10, 1, 1, -10, -5],
  [30, -5, 2, 2, -5, 30],
];
export const TABLE_STRONG = [
  [100, -20, 4, 4, -20, 100],
  [-20, -50, 2, 2, -50, -20],
  [4, 2, 0, 0, 2, 4],
  [4, 2, 0, 0, 2, 4],
  [-20, -50, 2, 2, -50, -20],
  [100, -20, 4, 4, -20, 100],
];

// 先読み（MinMax か AlphaBeta）＋終盤の読み切り。序盤〜中盤は、先読みの値に、評価表の点を足す（サンプルAI5と同じ考え方）。
export function lookahead({ depth, empties, alphabeta = false }) {
  const mid = alphabeta
    ? `        let ev = AlphaBeta(nextBoard.copy(), turn, nextTurn, ${depth}, minEval, 1000);
        if (minEval < ev) minEval = ev;`
    : `        let ev = MinMax(nextBoard.copy(), turn, nextTurn, ${depth}) + EvalBoard(ml[i][0], ml[i][1], turn, turn, board.copy());`;
  return `//先読みするAI
let numSpace = CountStone(board)[2];
let ml = MovelistFunc(board.copy(), turn);
let list = [];
let minEval = -1000;
for (let i = 0; i < ml.length; i++) {
    let [nextBoard, nextTurn] = putStone(board.copy(), turn, ml[i][0], ml[i][1]);
    if (numSpace <= ${empties}) {
        list.push(CountStoneAll(nextBoard.copy(), nextTurn, 0)); //最後まで読み切る
    } else {
${mid}
        list.push(ev);
    }
}
let bi;
if (numSpace <= ${empties} && turn == -1) bi = list.indexOf(Math.min.apply(null, list));
else bi = list.indexOf(Math.max.apply(null, list));
return_arr = [[ml[bi][0], ml[bi][1]], list];
`;
}
