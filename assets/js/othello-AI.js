// 自分のAI：打てる手のそれぞれに「点数」をつけて、いちばん点数の高い手を打ちます。

//----------------------
// 調整する項目
//----------------------
// 盤のそれぞれの場所の点数（大きいほど、優先して打つようになる）。左上が A1
const boardScore = [
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1]
];
// 返せる石の数を、どれぐらい大事にするか（プラスなら、たくさん返したがる。マイナスなら、少なく返したがる）
const flipFactor = 1;

//----------------------
// 以下は、考え方のもと
//----------------------
// game は、いまの局面です。いつも「いま打つ自分」から見ています（自分の石 = 1、相手の石 = -1、空き = 0）。
//   game.moves  ... 打てる手の一覧（move.row 行、move.col 列、move.flips 返せる石の数、move.openness 開放度）
//     （ほかに move.theirMoves ... その手を打ったあと、相手が打てる手の数。move.stable ... その手を打ったあとの、自分の確定石の数）
//     （そのほかにも move.theirCorners ... 相手が打てる角の数、move.frontier ... 自分の外側の石の数、move.oddRegion ... 空きのかたまりが奇数なら1）
//   game.empties ... 空きマスの数
function chooseMove(game) {
    // 打てる手のそれぞれに、点数（score）をつける
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + flipFactor * move.flips;
    }
    // いちばん点数の高い手を返す（同じ点数なら、ランダム）
    return bestMove(game.moves);
}
