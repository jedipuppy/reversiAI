// サンプルAI（6人）。生徒が書くコードと、まったく同じ書き方で書いてある。
// 画面から、コードを見たり、エディタにコピーして、改造したりできる。
//
// 呼び名は、この SAMPLE_INFO の1か所だけで決める（画面・大会・研究室・教材は、ここから作る）。
// 内部の名前（AI1〜AI6）は、保存や試験のためのもので、画面には出さない。
//
// 強さの順番は、AI1 < AI2 < AI3 < AI4 < AI5 < AI6。tests/ladder.test.mjs が、この順番を確かめる。

import LV6 from "./lv6-weights.js";

export const SAMPLE_INFO = {
  AI1: { level: 1, name: "ガブリ", idea: "返せる石が、多い手を選ぶ（ひな形と同じ）" },
  AI2: { level: 2, name: "すみっこ", idea: "評価表だけ（角と辺を、大事にする）" },
  AI3: { level: 3, name: "ようじん", idea: "評価表 ＋ 開放度（相手に、打つ場所をあげない）" },
  AI4: { level: 4, name: "ラストスパート", idea: "ようじん ＋ 終盤（空き11以下）は、最後まで読み切る" },
  AI5: { level: 5, name: "さきよみ", idea: "4手先まで読む ＋ 終盤（空き10以下）は、読み切る" },
  AI6: { level: 6, name: "めいじん", idea: "機械学習で求めた評価 ＋ 深く読む（6〜8手先） ＋ 空き14以下は、読み切る" },
};
export const SAMPLE_NAMES = Object.keys(SAMPLE_INFO);

// 画面に出す呼び名：「Lv.1 ガブリ」
export const sampleLabel = (id) => (SAMPLE_INFO[id] ? `Lv.${SAMPLE_INFO[id].level} ${SAMPLE_INFO[id].name}` : String(id));
// 名前だけ：「ガブリ」
export const sampleName = (id) => (SAMPLE_INFO[id] ? SAMPLE_INFO[id].name : String(id));

const fmt = (t) => "[\n" + t.map((r) => "    [" + r.join(", ") + "]").join(",\n") + "\n]";

export const TABLE_AI1 = [
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1],
];
export const TABLE_AI2 = [
  [10, 0, 4, 4, 0, 10],
  [0, 1, 2, 2, 1, 0],
  [4, 2, 0, 0, 2, 4],
  [4, 2, 0, 0, 2, 4],
  [0, 1, 2, 2, 1, 0],
  [10, 0, 4, 4, 0, 10],
];
export const TABLE_AI3 = [
  [100, -20, 4, 4, -20, 100],
  [-20, -50, 2, 2, -50, -20],
  [4, 2, 0, 0, 2, 4],
  [4, 2, 0, 0, 2, 4],
  [-20, -50, 2, 2, -50, -20],
  [100, -20, 4, 4, -20, 100],
];

const AI1 = `// ${sampleLabel("AI1")}：返せる石の数が、多い手を選ぶ（ひな形と同じ）

// 盤のそれぞれの場所の点数（大きいほど、優先して打つ）
const boardScore = ${fmt(TABLE_AI1)};
// 返せる石の数を、どれぐらい大事にするか
const flipFactor = 1;

function chooseMove(game) {
    // 打てる手のそれぞれに、点数（score）をつける
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + flipFactor * move.flips;
    }
    // いちばん点数の高い手を返す（同じ点数なら、ランダム）
    return bestMove(game.moves);
}
`;

const AI2 = `// ${sampleLabel("AI2")}：評価表だけで選ぶ（角と辺を、大事にする）

const boardScore = ${fmt(TABLE_AI2)};

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col];
    }
    return bestMove(game.moves);
}
`;

const AI3 = `// ${sampleLabel("AI3")}：評価表 ＋ 開放度（相手に、打つ場所をあげない）

const boardScore = ${fmt(TABLE_AI3)};
// 開放度：裏返した石のまわりの、空きマスの数。マイナスにすると、開放度が小さい手を好む
const opennessFactor = -1;

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + opennessFactor * move.openness;
    }
    return bestMove(game.moves);
}
`;

const AI4 = `// ${sampleLabel("AI4")}：${sampleName("AI3")} ＋ 終盤は、最後まで読み切る

const boardScore = ${fmt(TABLE_AI3)};
const opennessFactor = -1;

function chooseMove(game) {
    for (const move of game.moves) {
        if (game.empties <= 11) {
            // 終盤：その手を打ったあと、最後まで読み切って、最終的な石の差（自分 − 相手）を点数にする。
            // game.after(move) は「相手の番」の局面なので、solve の答えは、相手から見た石の差。マイナスをつけて、自分から見た点数にする
            move.score = -game.after(move).solve();
        } else {
            move.score = boardScore[move.row][move.col] + opennessFactor * move.openness;
        }
    }
    return bestMove(game.moves);
}
`;

const AI5 = `// ${sampleLabel("AI5")}：4手先まで読む ＋ 終盤は、最後まで読み切る

const boardScore = ${fmt(TABLE_AI3)};

// 局面を、いま打つ人から見て、評価する（盤の点数の合計 ＋ 打てる手の数）
function evaluate(game) {
    let total = 0;
    for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 6; col++) {
            total += boardScore[row][col] * game.board[row][col];
        }
    }
    return total + 3 * game.moves.length;
}

// depth 手先まで読んだ、局面の点数（いま打つ人から見た点数）
function search(game, depth) {
    if (game.over) return game.score * 100;                          // 終局：石の差で決まる
    if (game.moves.length == 0) return -search(game.pass(), depth);   // 打てる手がない：パス
    if (depth == 0) return evaluate(game);
    let best = -Infinity;
    for (const move of game.moves) {
        // 相手の番の局面の点数は、相手から見た点数なので、マイナスをつける
        best = Math.max(best, -search(game.after(move), depth - 1));
    }
    return best;
}

function chooseMove(game) {
    for (const move of game.moves) {
        const next = game.after(move);
        if (game.empties <= 10) {
            move.score = -next.solve();       // 終盤：最後まで読み切る
        } else {
            move.score = -search(next, 3);    // 序盤・中盤：4手先まで読む
        }
    }
    return bestMove(game.moves);
}
`;

// めいじん（AI6）の評価の数字（機械が求めた）。場所の種類（A1、B1、C1、B2、C2、C3）の重みから、6×6の表を作る。
const CLASS_TABLE = [[0, 1, 2], [1, 3, 4], [2, 4, 5]];
const placeTable = (cells) =>
  Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 6 }, (_, c) => {
      const a = Math.min(r, 5 - r);
      const b = Math.min(c, 5 - c);
      return cells[CLASS_TABLE[Math.min(a, b)][Math.max(a, b)]];
    })
  );
const fmt1 = (t) => "[\n" + t.map((r) => "        [" + r.map((x) => String(x).padStart(5)).join(", ") + "]").join(",\n") + "\n    ]";
const [LV6_EARLY, LV6_MID] = LV6.phases;
const pair = (key) => `[${LV6_EARLY[key]}, ${LV6_MID[key]}]`;

// 先読みの深さ（空きマスの数で決める）。空きが少ないほど、手の数が減るので、深く読める。
export const LV6_DEPTH = [[26, 6], [20, 7], [0, 8]]; // [空きマスの数がこれ以上, 読む手数]
export const LV6_EXACT = 14; // 空きがこれ以下なら、最後まで読み切る

const AI6 = `// ${sampleLabel("AI6")}：機械学習で求めた評価 ＋ 深く読む（空きが少ないほど深く） ＋ 空き${LV6_EXACT}以下は、最後まで読み切る
//
// 評価の数字は、${LV6.meta.positions.toLocaleString("en-US")}個の局面（自己対戦の記録）から、機械が求めた（最小2乗法。tools/lv6/ に作り方がある）。
// どの数字も、[序盤（空き22以上）, 中盤（空き21以下）] の2つ。いまの評価は、「最後の石の差が、何個になりそうか」の予想。

// 場所ごとの点数（石があるマスの点数 × （自分の石 = 1、相手の石 = -1））
const boardScore = [
    ${fmt1(placeTable(LV6_EARLY.cells))},
    ${fmt1(placeTable(LV6_MID.cells))}
];
const mobilityWeight = ${pair("mobility")};    // 自分が打てる手の数 − 相手が打てる手の数
const frontierWeight = ${pair("frontier")};    // 空きマスにとなり合っている石の数（自分 − 相手）。少ないほうが、よい
const xWeight = ${pair("xsquare")};            // 角が空いているときの、角のななめとなり（B2 など）の石（自分 − 相手）
const cWeight = ${pair("csquare")};            // 角が空いているときの、角のたてよことなり（B1、A2 など）の石（自分 − 相手）
const edgeWeight = ${pair("edge")};            // 辺で、角からつながっている石の数（自分 − 相手）
const bias = ${pair("bias")};

// 4つの角：[角の行, 角の列, 内側に向かう、行の向き, 列の向き]
const corners = [[0, 0, 1, 1], [0, 5, 1, -1], [5, 0, -1, 1], [5, 5, -1, -1]];

// 空きマスに、となり合っている石か
function touchesEmpty(board, row, col) {
    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            const r = row + dr;
            const c = col + dc;
            if (r >= 0 && r < 6 && c >= 0 && c < 6 && board[r][c] == 0) return true;
        }
    }
    return false;
}

// 辺（6マス。端から端）のうち、角からつながっている同じ色の石の数（自分の石はプラス、相手の石はマイナス）
function edgeRun(line) {
    const first = line[0];
    const last = line[5];
    let left = 0;
    while (first != 0 && left < 6 && line[left] == first) left++;
    if (left == 6) return first * 6;
    let right = 0;
    while (last != 0 && right < 6 && line[5 - right] == last) right++;
    return first * left + last * right;
}

// 局面を、いま打つ人から見て、評価する（最後の石の差の予想）
function evaluate(game) {
    const phase = game.empties >= 22 ? 0 : 1;
    const board = game.board;
    let total = bias[phase];
    let frontier = 0;
    for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 6; col++) {
            const stone = board[row][col];
            if (stone == 0) continue;
            total += boardScore[phase][row][col] * stone;
            if (touchesEmpty(board, row, col)) frontier += stone;
        }
    }
    let x = 0;
    let c = 0;
    for (const [row, col, dr, dc] of corners) {
        if (board[row][col] != 0) continue;
        x += board[row + dr][col + dc];
        c += board[row][col + dc] + board[row + dr][col];
    }
    const edge = edgeRun(board[0]) + edgeRun(board[5]) + edgeRun(board.map((r) => r[0])) + edgeRun(board.map((r) => r[5]));
    total += mobilityWeight[phase] * (game.moves.length - game.theirMoveCount);
    total += frontierWeight[phase] * frontier + xWeight[phase] * x + cWeight[phase] * c + edgeWeight[phase] * edge;
    return total;
}

// 点数の高そうな手から順に調べる（枝刈りが、よく効くようになる）
function orderedMoves(game) {
    return [...game.moves].sort((a, b) => boardScore[0][b.row][b.col] - boardScore[0][a.row][a.col]);
}

// 枝刈り（アルファ・ベータ法）つきの先読み。
//   alpha：いまの自分が、すでに確保できている点数。beta：相手が、これ以上は許さない点数。
function search(game, depth, alpha, beta) {
    if (game.over) return game.score;
    if (game.moves.length == 0) return -search(game.pass(), depth, -beta, -alpha);
    if (depth == 0) return evaluate(game);
    let best = -Infinity;
    for (const move of orderedMoves(game)) {
        best = Math.max(best, -search(game.after(move), depth - 1, -beta, -alpha));
        alpha = Math.max(alpha, best);
        if (alpha >= beta) break;   // これ以上調べても、結果は変わらない
    }
    return best;
}

// 空きマスの数から、読む手数を決める
function depthFor(empties) {
${LV6_DEPTH.map(([e, d], i) => `    ${i === LV6_DEPTH.length - 1 ? "return" : `if (empties >= ${e}) return`} ${d};`).join("\n")}
}

function chooseMove(game) {
    if (game.empties <= ${LV6_EXACT}) {
        // 終盤：どの手も、最後まで読み切って、最後の石の差を点数にする
        for (const move of game.moves) move.score = -game.after(move).solve();
        return bestMove(game.moves);
    }
    const depth = depthFor(game.empties);
    let alpha = -Infinity;   // ここまでの手の、いちばんよい点数
    for (const move of orderedMoves(game)) {
        // alpha より悪い手は、点数が正確でなくてよい（同じ点数の手を数えるため、alpha を少しだけ下げて調べる）
        move.score = -search(game.after(move), depth - 1, -Infinity, -alpha + 0.01);
        alpha = Math.max(alpha, move.score);
    }
    return bestMove(game.moves);
}
`;

export const SAMPLE_CODE = { AI1, AI2, AI3, AI4, AI5, AI6 };
