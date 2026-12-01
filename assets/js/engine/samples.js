// サンプルAI（AIサンプル1〜5）。生徒が書くコードと、まったく同じ書き方で書いてある。
// 画面から、コードを見たり、エディタにコピーして、改造したりできる。
//
// 強さの順番は、AI1 < AI2 < AI3 < AI4 < AI5。tests/ladder.test.mjs が、この順番を確かめる。
//   AI1  返せる石が多い手を選ぶ（ひな形と同じ）
//   AI2  評価表だけ（角と辺を大事にする）
//   AI3  評価表 ＋ 開放度（相手に打つ場所をあげない）
//   AI4  AI3 ＋ 終盤（空き11以下）は、最後まで読み切る
//   AI5  3手先まで読む ＋ 終盤（空き9以下）は、最後まで読み切る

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

const AI1 = `// AIサンプル1：返せる石の数が、多い手を選ぶ（ひな形と同じ）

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

const AI2 = `// AIサンプル2：評価表だけで選ぶ（角と辺を、大事にする）

const boardScore = ${fmt(TABLE_AI2)};

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col];
    }
    return bestMove(game.moves);
}
`;

const AI3 = `// AIサンプル3：評価表 ＋ 開放度（相手に、打つ場所をあげない）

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

const AI4 = `// AIサンプル4：AIサンプル3 ＋ 終盤は、最後まで読み切る

const boardScore = ${fmt(TABLE_AI3)};
const opennessFactor = -0.2;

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

const AI5 = `// AIサンプル5：3手先まで読む ＋ 終盤は、最後まで読み切る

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
    if (game.over) return game.score * 100;                   // 終局：石の差で決まる
    if (game.moves.length == 0) return -search(game.pass(), depth); // 打てる手がない：パス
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
        if (game.empties <= 9) {
            move.score = -next.solve();       // 終盤：最後まで読み切る
        } else {
            move.score = -search(next, 2);    // 序盤・中盤：3手先まで読む
        }
    }
    return bestMove(game.moves);
}
`;

export const SAMPLE_CODE = { AI1, AI2, AI3, AI4, AI5 };
export const SAMPLE_NAMES = Object.keys(SAMPLE_CODE);
