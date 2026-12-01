// サンプルAI（AIサンプル1〜5、および隠しの6）。
// 昔の reversi-core.js のAI1〜AI6を、そのまま書き直したものです。
// 昔のコードからの違い：
//   - 開放度、AlphaBeta、CountStoneAllAlphaBeta のバグの修正（legacy.js の先頭を参照）
//   - AI3 の評価表の5行目の書き間違い（[-20, 1, 2, 2, 1, -50]）を AI4 と同じ [-20, -50, 2, 2, -50, -20] に直した
//   - AI6 が、グローバルの eval を書き換えたり、前に使った evalNum と比べたりしていたのを直した
//   - AI6 の評価値のリストを、MovelistFunc の並び順に戻して返す（以前は開放度順のままで、解析の数字が別のマスに出ていた）
//   - AI6 が白番のときも、完全読みの窓を正しく使う
import {
  MovelistFunc, putStone, CountStone, CountStoneAll, CountStoneAllAlphaBeta, MinMax, AlphaBeta, EvalBoard,
  copyDeep as cp,
} from "./legacy.js";

// 授業用の「調整つまみ」。サンプルAIの強さを変えたいときは、ここの数字を変える。
// V1_PARAMS は v1（昔のコード）の値で、tests/oracle.test.mjs が v1 と照合するときに使う。
// PARAMS が、実際に使われる値。v1 との違いは AI4 の ENDGAMEPHASE だけ（下の説明）。
export const V1_PARAMS = Object.freeze({
  AI1: { Factor_NumOfDiscs: 1 },
  AI3: { Factor_NumOfOpeness: -1 },
  AI4: { ENDGAMEPHASE: 7, Factor_NumOfOpeness: -0.2 },
  AI5: { ENDGAMEPHASE: 8, DEPTH: 3 },
  AI6: { ENDGAMEPHASE: 11, DEPTH: 4 },
});
export const PARAMS = {
  AI1: { ...V1_PARAMS.AI1 },
  AI3: { ...V1_PARAMS.AI3 },
  // AI4：完全読みを始める空きマス数を 7 → 11 に変えた。v1 では、バグ修正で AI3 が強くなって AI4 と互角になったため
  // （直接対戦の AI4 の勝率 0.54）。11 にすると AI3 に対して約0.73、AI5 には約0.13 で、AI1〜AI5 が強さの順に並ぶ。
  AI4: { ...V1_PARAMS.AI4, ENDGAMEPHASE: 11 },
  AI5: { ...V1_PARAMS.AI5 },
  AI6: { ...V1_PARAMS.AI6 },
};

// 評価表（サンプルAI1〜4）。解析の「点数の内訳」（lesson/breakdown.js）からも使う。
const TABLE_AI1 = [
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
];
const TABLE_AI2 = [
  [10, 0, 4, 4, 0, 10],
  [0, 1, 2, 2, 1, 0],
  [4, 2, 0, 0, 2, 4],
  [4, 2, 0, 0, 2, 4],
  [0, 1, 2, 2, 1, 0],
  [10, 0, 4, 4, 0, 10],
];
const TABLE_AI3 = [
  [100, -20, 4, 4, -20, 100],
  [-20, -50, 2, 2, -50, -20],
  [4, 2, 0, 0, 2, 4],
  [4, 2, 0, 0, 2, 4],
  [-20, -50, 2, 2, -50, -20],
  [100, -20, 4, 4, -20, 100],
];
const TABLE_AI4 = [
  [100, -20, 4, 4, -20, 100],
  [-20, -50, 2, 2, -50, -20],
  [4, 2, 0, 0, 2, 4],
  [4, 2, 0, 0, 2, 4],
  [-20, -50, 2, 2, -50, -20],
  [100, -20, 4, 4, -20, 100],
];

// 「評価値 = 盤面の点 + 係数 × 返す石の数（または開放度）+ 乱数」と書けるAIの仕組み。内訳の表示に使う。
export const SAMPLE_MODELS = {
  AI1: { table: TABLE_AI1, terms: [{ kind: "flips", factor: () => PARAMS.AI1.Factor_NumOfDiscs }] },
  AI2: { table: TABLE_AI2, terms: [] },
  AI3: { table: TABLE_AI3, terms: [{ kind: "openness", factor: () => PARAMS.AI3.Factor_NumOfOpeness }] },
  AI4: { table: TABLE_AI4, terms: [{ kind: "openness", factor: () => PARAMS.AI4.Factor_NumOfOpeness }], exactAtEmpties: () => PARAMS.AI4.ENDGAMEPHASE },
};

const argmax = (list) => list.indexOf(Math.max.apply(null, list));
const argmin = (list) => list.indexOf(Math.min.apply(null, list));

export function AI1(board, turn) {
  const { Factor_NumOfDiscs } = PARAMS.AI1;
  const eval_board = TABLE_AI1;
  const movelist = MovelistFunc(cp(board), turn);
  const eval_list = [];
  for (let i = 0; i < movelist.length; i++) {
    eval_list.push(eval_board[movelist[i][0]][movelist[i][1]] + Factor_NumOfDiscs * movelist[i][2] + Math.random() * 0.1);
  }
  const best = argmax(eval_list);
  return [[movelist[best][0], movelist[best][1]], eval_list];
}

export function AI2(board, turn) {
  const movelist = MovelistFunc(cp(board), turn);
  const eval_list = [];
  const eval_board = TABLE_AI2;
  for (let i = 0; i < movelist.length; i++) {
    eval_list.push(eval_board[movelist[i][0]][movelist[i][1]] + Math.random() * 0.1);
  }
  const best = argmax(eval_list);
  return [[movelist[best][0], movelist[best][1]], eval_list];
}

export function AI3(board, turn) {
  const { Factor_NumOfOpeness } = PARAMS.AI3;
  const movelist = MovelistFunc(cp(board), turn);
  const eval_list = [];
  const eval_board = TABLE_AI3;
  for (let i = 0; i < movelist.length; i++) {
    eval_list.push(eval_board[movelist[i][0]][movelist[i][1]] + Factor_NumOfOpeness * movelist[i][3] + Math.random() * 0.1);
  }
  const best = argmax(eval_list);
  return [[movelist[best][0], movelist[best][1]], eval_list];
}

// 空きマスが少ないときの完全読み（AI4・AI5 共通）。各手の最終的な石数差のリストと、最善の手を返す。
function endgameExact(board, turn) {
  const eval_list = [];
  const movelist = MovelistFunc(cp(board), turn);
  for (let i = 0; i < movelist.length; i++) {
    const [next_board, next_turn] = putStone(cp(board), turn, movelist[i][0], movelist[i][1]);
    eval_list.push(CountStoneAll(cp(next_board), next_turn, 0));
  }
  const best = turn === 1 ? argmax(eval_list) : argmin(eval_list);
  return [[movelist[best][0], movelist[best][1]], eval_list];
}

export function AI4(board, turn) {
  const { ENDGAMEPHASE, Factor_NumOfOpeness } = PARAMS.AI4; // 完全読みを始める空きマス数、開放度を重視する度合い
  const [, , numSpace] = CountStone(board);
  if (numSpace <= ENDGAMEPHASE) return endgameExact(board, turn);

  const movelist = MovelistFunc(cp(board), turn);
  const eval_list = [];
  const eval_board = TABLE_AI4;
  for (let i = 0; i < movelist.length; i++) {
    eval_list.push(eval_board[movelist[i][0]][movelist[i][1]] + Factor_NumOfOpeness * movelist[i][3] + Math.random() * 0.1);
  }
  const best = argmax(eval_list);
  return [[movelist[best][0], movelist[best][1]], eval_list];
}

export function AI5(board, turn) {
  const { ENDGAMEPHASE, DEPTH } = PARAMS.AI5; // 完全読みを始める空きマス数、序中盤の読みの深さ
  const [, , numSpace] = CountStone(cp(board));
  if (numSpace <= ENDGAMEPHASE) return endgameExact(board, turn);

  const movelist = MovelistFunc(cp(board), turn);
  const eval_list = [];
  for (let i = 0; i < movelist.length; i++) {
    const [next_board, next_turn] = putStone(cp(board), turn, movelist[i][0], movelist[i][1]);
    let evalNum = MinMax(cp(next_board), turn, next_turn, DEPTH);
    evalNum += EvalBoard(movelist[i][0], movelist[i][1], turn, turn, cp(board));
    eval_list.push(evalNum);
  }
  const best = argmax(eval_list);
  return [[movelist[best][0], movelist[best][1]], eval_list];
}

// 隠しの AI6（画面の選択肢にはない）：αβ法で先を読む。
export function AI6(board, turn) {
  const { ENDGAMEPHASE, DEPTH } = PARAMS.AI6; // 完全読みを始める空きマス数、序中盤の読みの深さ
  const [, , numSpace] = CountStone(cp(board));
  const movelist = MovelistFunc(cp(board), turn);
  // 開放度の小さい手から調べる（同じ開放度なら元の順番のまま）。評価値は元の並びで返す。
  const order = movelist.map((_, i) => i).sort((a, b) => movelist[a][3] - movelist[b][3] || a - b);
  const eval_list = new Array(movelist.length);
  let bestI = -1;

  if (numSpace <= ENDGAMEPHASE) {
    // 完全読み。bound は「ここまでの最善」（黒なら下限、白なら上限）として窓に使う。
    let bound = turn === 1 ? -36 : 36;
    for (const i of order) {
      const [next_board, next_turn] = putStone(cp(board), turn, movelist[i][0], movelist[i][1]);
      const v =
        turn === 1
          ? CountStoneAllAlphaBeta(cp(next_board), next_turn, turn, 0, bound, 36)
          : CountStoneAllAlphaBeta(cp(next_board), next_turn, turn, 0, -36, bound);
      eval_list[i] = v;
      if (turn === 1 ? v > bound : v < bound) bound = v;
      if (bestI < 0 || (turn === 1 ? v > eval_list[bestI] : v < eval_list[bestI])) bestI = i;
    }
  } else {
    let min_eval = -1000;
    for (const i of order) {
      const [next_board, next_turn] = putStone(cp(board), turn, movelist[i][0], movelist[i][1]);
      const ev = AlphaBeta(cp(next_board), turn, next_turn, DEPTH, min_eval, 1000);
      eval_list[i] = ev;
      if (min_eval < ev) min_eval = ev;
      if (bestI < 0 || ev > eval_list[bestI]) bestI = i;
    }
  }
  return [[movelist[bestI][0], movelist[bestI][1]], eval_list];
}

export const SAMPLES = { AI1, AI2, AI3, AI4, AI5, AI6 };
