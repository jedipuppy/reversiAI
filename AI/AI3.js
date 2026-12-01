othello_AI.AI3 = function(board,turn){	//----------------------
//調整する項目
//----------------------
let Factor_NumOfDiscs = 1; //返す石の数をどれぐらい重要視するか（0以上の場合は多く返したがる。0以下だと少なく返したがる。）
let eval_board = [ //盤面のそれぞれの位置の価値を設定（大きい数字なほど優先して打つようになる）
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1]
];

//----------------------
//以下は触る必要はありません
//----------------------
//評価値の計算
let movelist = MovelistFunc(board.copy(), turn); //置ける場所のリストを取得
let eval_list = []; //評価値リストを初期化
for (let i = 0; i < movelist.length; i++) { //評価値をeval_listに詰める
    eval_list.push(
        eval_board[movelist[i][0]][movelist[i][1]] +
        Factor_NumOfDiscs * movelist[i][2] +
        Math.random() * 0.1
    );
}
best_move_index = eval_list.indexOf(Math.max.apply(null, eval_list)); //一番評価値が高いindexを選ぶ
best_move_array = [movelist[best_move_index][0], movelist[best_move_index][1]]; //一番評価値が高い手を選ぶ
return_arr = [best_move_array, eval_list]; //評価値の高い手と評価値リストを返す
 return return_arr; 
 }