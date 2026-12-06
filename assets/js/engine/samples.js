// サンプルAI（6人）。生徒が書くコードと、まったく同じ書き方で書いてある。
// 画面から、コードを見たり、エディタにコピーして、改造したりできる。
//
// 呼び名は、この SAMPLE_INFO の1か所だけで決める（画面・大会・研究室・教材は、ここから作る）。
// 内部の名前（AI1〜AI6）は、保存や試験のためのもので、画面には出さない。
//
// 強さの順番は、AI1 < AI2 < AI3 < AI4 < AI5 < AI6。tests/ladder.test.mjs が、この順番を確かめる。

import LV6 from "./lv6-weights.js";
import LV6_8 from "./lv6-weights-8.js";
import { LV6_CONFIG } from "./lv6-config.js";
import { t } from "../i18n.js";

export const SAMPLE_INFO = {
  AI1: { level: 1, name: t("ガブリ"), idea: t("返せる石が、多い手を選ぶ（ひな形と同じ）") },
  AI2: { level: 2, name: t("すみっこ"), idea: t("評価表だけ（角と辺を、大事にする）") },
  AI3: { level: 3, name: t("ようじん"), idea: t("評価表 ＋ 開放度（相手に、打つ場所をあげない）") },
  AI4: { level: 4, name: t("ラストスパート"), idea: t("ようじん ＋ 終盤（空き11以下）は、最後まで読み切る") },
  AI5: { level: 5, name: t("さきよみ"), idea: t("4手先まで読む ＋ 終盤（空き10以下）は、読み切る") },
  AI6: { level: 6, name: t("めいじん"), idea: t("機械学習で求めた評価 ＋ 深く読む（6〜8手先） ＋ 空き14以下は、読み切る") },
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

// 8×8 の表（6×6 の表と同じ考え方：角は大きく、角のとなりと、角のななめとなりは、小さく）
export const TABLE8_AI1 = Array.from({ length: 8 }, () => Array(8).fill(1));
export const TABLE8_AI2 = [
  [10, 0, 4, 3, 3, 4, 0, 10],
  [0, 1, 2, 2, 2, 2, 1, 0],
  [4, 2, 1, 1, 1, 1, 2, 4],
  [3, 2, 1, 0, 0, 1, 2, 3],
  [3, 2, 1, 0, 0, 1, 2, 3],
  [4, 2, 1, 1, 1, 1, 2, 4],
  [0, 1, 2, 2, 2, 2, 1, 0],
  [10, 0, 4, 3, 3, 4, 0, 10],
];
export const TABLE8_AI3 = [
  [100, -20, 5, 3, 3, 5, -20, 100],
  [-20, -50, 2, 2, 2, 2, -50, -20],
  [5, 2, 1, 1, 1, 1, 2, 5],
  [3, 2, 1, 0, 0, 1, 2, 3],
  [3, 2, 1, 0, 0, 1, 2, 3],
  [5, 2, 1, 1, 1, 1, 2, 5],
  [-20, -50, 2, 2, 2, 2, -50, -20],
  [100, -20, 5, 3, 3, 5, -20, 100],
];

// 盤の大きさごとの設定。E4・E5：読み切りを始める空きマスの数（8×8 は、盤が大きく、読み切りが遅いので、小さい）。P5：さきよみが読む手数。
export const SAMPLE_PARAMS = {
  6: { N: 6, T1: TABLE_AI1, T2: TABLE_AI2, T3: TABLE_AI3, E4: 11, E5: 10, P5: 4 },
  8: { N: 8, T1: TABLE8_AI1, T2: TABLE8_AI2, T3: TABLE8_AI3, E4: 11, E5: 10, P5: 4 },
};

// AI1〜AI5 のコードを作る（盤の大きさごとに、表と、読み切り・先読みの深さが違う）。6×6 の文字列は、昔と1文字も変えない（tests/size8.test.mjs が確かめる）。
// P：{ N（盤の1辺）, T1〜T3（評価表）, E4・E5（読み切る空きマスの数）, P5（読む手数）}
const AI1 = (P) => `// ${t("{label}：返せる石の数が、多い手を選ぶ（ひな形と同じ）", { label: sampleLabel("AI1") })}

// ${t("盤のそれぞれの場所の点数（大きいほど、優先して打つ）")}
const boardScore = ${fmt(P.T1)};
// ${t("返せる石の数を、どれぐらい大事にするか")}
const flipFactor = 1;

function chooseMove(game) {
    // ${t("打てる手のそれぞれに、点数（score）をつける")}
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + flipFactor * move.flips;
    }
    // ${t("いちばん点数の高い手を返す（同じ点数なら、ランダム）")}
    return bestMove(game.moves);
}
`;

const AI2 = (P) => `// ${t("{label}：評価表だけで選ぶ（角と辺を、大事にする）", { label: sampleLabel("AI2") })}

const boardScore = ${fmt(P.T2)};

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col];
    }
    return bestMove(game.moves);
}
`;

const AI3 = (P) => `// ${t("{label}：評価表 ＋ 開放度（相手に、打つ場所をあげない）", { label: sampleLabel("AI3") })}

const boardScore = ${fmt(P.T3)};
// ${t("開放度：裏返した石のまわりの、空きマスの数。マイナスにすると、開放度が小さい手を好む")}
const opennessFactor = -1;

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + opennessFactor * move.openness;
    }
    return bestMove(game.moves);
}
`;

const AI4 = (P) => `// ${t("{label}：{name} ＋ 終盤は、最後まで読み切る", { label: sampleLabel("AI4"), name: sampleName("AI3") })}

const boardScore = ${fmt(P.T3)};
const opennessFactor = -1;

function chooseMove(game) {
    for (const move of game.moves) {
        if (game.empties <= ${P.E4}) {
            // ${t("終盤：その手を打ったあと、最後まで読み切って、最終的な石の差（自分 − 相手）を点数にする。")}
            // ${t("game.after(move) は「相手の番」の局面なので、solve の答えは、相手から見た石の差。マイナスをつけて、自分から見た点数にする")}
            move.score = -game.after(move).solve();
        } else {
            move.score = boardScore[move.row][move.col] + opennessFactor * move.openness;
        }
    }
    return bestMove(game.moves);
}
`;

const AI5 = (P) => `// ${t("{label}：{P5}手先まで読む ＋ 終盤は、最後まで読み切る", { label: sampleLabel("AI5"), P5: P.P5 })}

const boardScore = ${fmt(P.T3)};

// ${t("局面を、いま打つ人から見て、評価する（盤の点数の合計 ＋ 打てる手の数）")}
function evaluate(game) {
    let total = 0;
    for (let row = 0; row < ${P.N}; row++) {
        for (let col = 0; col < ${P.N}; col++) {
            total += boardScore[row][col] * game.board[row][col];
        }
    }
    return total + 3 * game.moves.length;
}

// ${t("depth 手先まで読んだ、局面の点数（いま打つ人から見た点数）")}
function search(game, depth) {
    if (game.over) return game.score * 100;                          // ${t("終局：石の差で決まる")}
    if (game.moves.length == 0) return -search(game.pass(), depth);   // ${t("打てる手がない：パス")}
    if (depth == 0) return evaluate(game);
    let best = -Infinity;
    for (const move of game.moves) {
        // ${t("相手の番の局面の点数は、相手から見た点数なので、マイナスをつける")}
        best = Math.max(best, -search(game.after(move), depth - 1));
    }
    return best;
}

function chooseMove(game) {
    for (const move of game.moves) {
        const next = game.after(move);
        if (game.empties <= ${P.E5}) {
            move.score = -next.solve();       // ${t("終盤：最後まで読み切る")}
        } else {
            move.score = -search(next, ${P.P5 - 1});    // ${t("序盤・中盤：{P5}手先まで読む", { P5: P.P5 })}
        }
    }
    return bestMove(game.moves);
}
`;
const buildSamples = (P) => ({ AI1: AI1(P), AI2: AI2(P), AI3: AI3(P), AI4: AI4(P), AI5: AI5(P) });

// めいじん（AI6）の評価の数字（機械が求めた）。場所の種類の重み（6×6 は6種類：A1、B1、C1、B2、C2、C3。8×8 は10種類）から、盤の表を作る。
const classTable = (n) => {
  const h = n / 2;
  const t = Array.from({ length: h }, () => new Array(h).fill(0));
  let k = 0;
  for (let a = 0; a < h; a++) for (let b = a; b < h; b++) t[a][b] = t[b][a] = k++;
  return t;
};
const placeTable = (cells, n) => {
  const ct = classTable(n);
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => {
      const a = Math.min(r, n - 1 - r);
      const b = Math.min(c, n - 1 - c);
      return cells[ct[Math.min(a, b)][Math.max(a, b)]];
    })
  );
};
const fmt1 = (t) => "[\n" + t.map((r) => "        [" + r.map((x) => String(x).padStart(5)).join(", ") + "]").join(",\n") + "\n    ]";

// 先読みの深さ・読み切りの範囲・評価の段階分けは、engine/lv6-config.js（評価の数字を求める tools/lv6/ と、同じ値）。
export const LV6_DEPTH = LV6_CONFIG[6].depth; // [空きマスの数がこれ以上, 読む手数]。空きが少ないほど、手の数が減るので、深く読める。
export const LV6_EXACT = LV6_CONFIG[6].exact; // 空きがこれ以下なら、最後まで読み切る

// AI6 のコードを作る。size：盤の大きさ、W：評価の数字（lv6-weights*.js）
const buildAI6 = (size, W) => {
  const N = size;
  const { phases: mins, depth: DEPTH, exact: EXACT } = LV6_CONFIG[size];
  const ph = W.phases;
  const pair = (key) => `[${ph.map((p) => p[key]).join(", ")}]`;
  const last = mins.length - 1;
  const phaseNames = mins
    .map((m, i) =>
      i === 0 ? t("序盤（空き{n}以上）", { n: m }) : i === last ? t("{phase}（空き{n}以下）", { phase: last === 1 ? t("中盤") : t("終盤"), n: mins[i - 1] - 1 }) : t("中盤（空き{a}〜{b}）", { a: m, b: mins[i - 1] - 1 })
    )
    .join(", ");
  const phaseExpr = mins.slice(0, last).map((m, i) => `game.empties >= ${m} ? ${i} : `).join("") + String(last);
  return `// ${t("{label}：機械学習で求めた評価 ＋ 深く読む（空きが少ないほど深く） ＋ 空き{EXACT}以下は、最後まで読み切る", { label: sampleLabel("AI6"), EXACT })}
//
// ${t("評価の数字は、{US}個の局面（自己対戦の記録）から、機械が求めた（最小2乗法。tools/lv6/ に作り方がある）。", { US: W.meta.positions.toLocaleString("en-US") })}
// ${t("どの数字も、[{phaseNames}] の{length}つ。いまの評価は、「最後の石の差が、何個になりそうか」の予想。", { phaseNames, length: mins.length })}

// ${t("場所ごとの点数（石があるマスの点数 × （自分の石 = 1、相手の石 = -1））")}
const boardScore = [
    ${ph.map((p) => fmt1(placeTable(p.cells, N))).join(",\n    ")}
];
const mobilityWeight = ${pair("mobility")};    // ${t("自分が打てる手の数 − 相手が打てる手の数")}
const frontierWeight = ${pair("frontier")};    // ${t("空きマスにとなり合っている石の数（自分 − 相手）。少ないほうが、よい")}
const xWeight = ${pair("xsquare")};            // ${t("角が空いているときの、角のななめとなり（B2 など）の石（自分 − 相手）")}
const cWeight = ${pair("csquare")};            // ${t("角が空いているときの、角のたてよことなり（B1、A2 など）の石（自分 − 相手）")}
const edgeWeight = ${pair("edge")};            // ${t("辺で、角からつながっている石の数（自分 − 相手）")}
const bias = ${pair("bias")};

// ${t("4つの角：[角の行, 角の列, 内側に向かう、行の向き, 列の向き]")}
const corners = [[0, 0, 1, 1], [0, ${N - 1}, 1, -1], [${N - 1}, 0, -1, 1], [${N - 1}, ${N - 1}, -1, -1]];

// ${t("空きマスに、となり合っている石か")}
function touchesEmpty(board, row, col) {
    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            const r = row + dr;
            const c = col + dc;
            if (r >= 0 && r < ${N} && c >= 0 && c < ${N} && board[r][c] == 0) return true;
        }
    }
    return false;
}

// ${t("辺（{N}マス。端から端）のうち、角からつながっている同じ色の石の数（自分の石はプラス、相手の石はマイナス）", { N })}
function edgeRun(line) {
    const first = line[0];
    const last = line[${N - 1}];
    let left = 0;
    while (first != 0 && left < ${N} && line[left] == first) left++;
    if (left == ${N}) return first * ${N};
    let right = 0;
    while (last != 0 && right < ${N} && line[${N - 1} - right] == last) right++;
    return first * left + last * right;
}

// ${t("局面を、いま打つ人から見て、評価する（最後の石の差の予想）")}
function evaluate(game) {
    const phase = ${phaseExpr};
    const board = game.board;
    let total = bias[phase];
    let frontier = 0;
    for (let row = 0; row < ${N}; row++) {
        for (let col = 0; col < ${N}; col++) {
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
    const edge = edgeRun(board[0]) + edgeRun(board[${N - 1}]) + edgeRun(board.map((r) => r[0])) + edgeRun(board.map((r) => r[${N - 1}]));
    total += mobilityWeight[phase] * (game.moves.length - game.theirMoveCount);
    total += frontierWeight[phase] * frontier + xWeight[phase] * x + cWeight[phase] * c + edgeWeight[phase] * edge;
    return total;
}

// ${t("点数の高そうな手から順に調べる（枝刈りが、よく効くようになる）")}
function orderedMoves(game) {
    return [...game.moves].sort((a, b) => boardScore[0][b.row][b.col] - boardScore[0][a.row][a.col]);
}

// ${t("枝刈り（アルファ・ベータ法）つきの先読み。")}
//   ${t("alpha：いまの自分が、すでに確保できている点数。beta：相手が、これ以上は許さない点数。")}
function search(game, depth, alpha, beta) {
    if (game.over) return game.score;
    if (game.moves.length == 0) return -search(game.pass(), depth, -beta, -alpha);
    if (depth == 0) return evaluate(game);
    let best = -Infinity;
    for (const move of orderedMoves(game)) {
        best = Math.max(best, -search(game.after(move), depth - 1, -beta, -alpha));
        alpha = Math.max(alpha, best);
        if (alpha >= beta) break;   // ${t("これ以上調べても、結果は変わらない")}
    }
    return best;
}

// ${t("空きマスの数から、読む手数を決める")}
function depthFor(empties) {
${DEPTH.map(([e, d], i) => `    ${i === DEPTH.length - 1 ? "return" : `if (empties >= ${e}) return`} ${d};`).join("\n")}
}

function chooseMove(game) {
    if (game.empties <= ${EXACT}) {
        // ${t("終盤：どの手も、最後まで読み切って、最後の石の差を点数にする")}
        for (const move of game.moves) move.score = -game.after(move).solve();
        return bestMove(game.moves);
    }
    const depth = depthFor(game.empties);
    let alpha = -Infinity;   // ${t("ここまでの手の、いちばんよい点数")}
    for (const move of orderedMoves(game)) {
        // ${t("alpha より悪い手は、点数が正確でなくてよい（同じ点数の手を数えるため、alpha を少しだけ下げて調べる）")}
        move.score = -search(game.after(move), depth - 1, -Infinity, -alpha + 0.01);
        alpha = Math.max(alpha, move.score);
    }
    return bestMove(game.moves);
}
`;
};
const AI6 = buildAI6(6, LV6);

// 6×6：AI1〜AI6。8×8：AI1〜AI6（8×8 の AI6 は、8×8 の自己対戦から求めた、別の評価の数字を使う）。
export const SAMPLE_CODE = { ...buildSamples(SAMPLE_PARAMS[6]), AI6 };
export const SAMPLE_CODE_8 = { ...buildSamples(SAMPLE_PARAMS[8]), AI6: buildAI6(8, LV6_8) };

const codeBySize = { 6: SAMPLE_CODE, 8: SAMPLE_CODE_8 };
export const sampleNamesFor = (size = 6) => Object.keys(codeBySize[size] || SAMPLE_CODE);
// 画面に出す「考え方」の説明。めいじん（AI6）だけは、盤の大きさで、読む手数と読み切る範囲が違う。
export const sampleIdea = (id, size = 6) => {
  if (id !== "AI6") return SAMPLE_INFO[id].idea;
  const { depth, exact } = LV6_CONFIG[size] || LV6_CONFIG[6];
  return t("機械学習で求めた評価 ＋ 深く読む（{a}〜{b}手先） ＋ 空き{n}以下は、読み切る", { a: depth[0][1], b: depth[depth.length - 1][1], n: exact });
};
export const sampleCode = (name, size = 6) => (codeBySize[size] || SAMPLE_CODE)[name];
