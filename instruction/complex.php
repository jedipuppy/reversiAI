<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>
    <main role="main">
        <div class="text-center">
            <h4 class="text-white">より複雑なAIをつくる</h4>
            <h5 class="text-secondary">自分の思考をAIに伝える</h5>
        </div>

        <hr>
        <div class="text-white col-md-8 offset-md-2">
            <p>評価表と係数だけのAIは、「どのマスがいいか」しか、考えられません。ここでは、<b>AIに、新しい考え方を、1つずつ足して</b>いきます。コードは、主ページの <b class="ui">自分のAIのコード</b> の欄に、貼りつけて、ためせます。そのまま貼るだけでなく、<b>数字や考え方を、自分で変えて</b>みましょう。</p>
            <p class="text-warning">貼る前に、いまのコードを、どこかに保存しておくと、安心です（<b class="ui">共有リンクをコピー</b> でリンクにして、メモしておけます）。</p>

            <h5 class="pt-3">段階1：開放度を使う</h5>
            <p>開放度は、「裏返した石のまわりの、空きマスの数（の合計）」です。裏返した石のまわりに空きマスが多いと、相手に、打つ場所を、あげてしまいます。評価値に、開放度の項を足します（<code>movelist[i][3]</code> が、その手の開放度です）。</p>
            <pre class="sample-code ms-code">//----------------------
//調整する項目
//----------------------
let Factor_NumOfOpeness = -0.5; //開放度をどれぐらい重要視するか（マイナスだと、開放度が小さい手を好む）
let Factor_NumOfDiscs = 0; //返す石の数をどれぐらい重要視するか（0以上の場合は多く返したがる。0以下だと少なく返したがる。）
let eval_board = [
    [100, -20, 4, 4, -20, 100],
    [-20, -50, 2, 2, -50, -20],
    [4, 2, 0, 0, 2, 4],
    [4, 2, 0, 0, 2, 4],
    [-20, -50, 2, 2, -50, -20],
    [100, -20, 4, 4, -20, 100]
];

//----------------------
//以下は触る必要はありません
//----------------------
//評価値の計算
let movelist = MovelistFunc(board.copy(), turn); //置ける場所のリストを取得
let eval_list = []; //評価値リストを初期化
for (let i = 0; i &lt; movelist.length; i++) { //評価値をeval_listに詰める
    eval_list.push(
        eval_board[movelist[i][0]][movelist[i][1]] +
        Factor_NumOfDiscs * movelist[i][2] +
        Factor_NumOfOpeness * movelist[i][3] +
        Math.random() * 0.1
    );
}
best_move_index = eval_list.indexOf(Math.max.apply(null, eval_list)); //一番評価値が高いindexを選ぶ
best_move_array = [movelist[best_move_index][0], movelist[best_move_index][1]]; //一番評価値が高い手を選ぶ
return_arr = [best_move_array, eval_list]; //評価値の高い手と評価値リストを返す</pre>

            <h5 class="pt-3">段階2：終盤は、最後まで読み切る</h5>
            <p>空きマスが少なくなったら、全部の手を、最後まで、試せます。<code>CountStone(board)[2]</code> が、空きマスの数です。<code>CountStoneAll(盤面, 次の手番, 0)</code> が、最後まで読んだときの、石の差（黒−白）です。白番のときは、石の差が小さいほうがいいので、<code>Math.min</code> を使います。</p>
            <pre class="sample-code ms-code">//調整する項目
let Factor_NumOfDiscs = 0;
let eval_board = [
    [100, -20, 4, 4, -20, 100],
    [-20, -50, 2, 2, -50, -20],
    [4, 2, 0, 0, 2, 4],
    [4, 2, 0, 0, 2, 4],
    [-20, -50, 2, 2, -50, -20],
    [100, -20, 4, 4, -20, 100]
];

//空きマスの数
let numSpace = CountStone(board)[2];
//置ける場所のリスト
let movelist = MovelistFunc(board.copy(), turn);
let eval_list = [];
for (let i = 0; i &lt; movelist.length; i++) {
    if (numSpace &lt;= 12) {
        //終盤：打ったあと、最後まで読み切って、最終的な石の差（黒−白）を評価値にする
        let [nextBoard, nextTurn] = putStone(board.copy(), turn, movelist[i][0], movelist[i][1]);
        eval_list.push(CountStoneAll(nextBoard.copy(), nextTurn, 0));
    } else {
        //序盤・中盤：評価表と、返す石の数
        eval_list.push(eval_board[movelist[i][0]][movelist[i][1]] + Factor_NumOfDiscs * movelist[i][2] + Math.random() * 0.1);
    }
}
let best_move_index;
if (numSpace &lt;= 12 &amp;&amp; turn == -1) {
    best_move_index = eval_list.indexOf(Math.min.apply(null, eval_list)); //白は、石の差（黒−白）が小さいほうがいい
} else {
    best_move_index = eval_list.indexOf(Math.max.apply(null, eval_list));
}
return_arr = [[movelist[best_move_index][0], movelist[best_move_index][1]], eval_list];
</pre>

            <h5 class="pt-3">段階3：先を読む</h5>
            <p><code>MinMax(盤面, 自分の手番, 次の手番, 深さ)</code> は、何手か先まで読んだときの、評価値を返します。深さを大きくすると、強くなりますが、時間がかかります（1手の制限時間は、3秒です）。</p>
            <pre class="sample-code ms-code">//先読みするAI
let numSpace = CountStone(board)[2];
let movelist = MovelistFunc(board.copy(), turn);
let eval_list = [];
for (let i = 0; i &lt; movelist.length; i++) {
    let [nextBoard, nextTurn] = putStone(board.copy(), turn, movelist[i][0], movelist[i][1]);
    if (numSpace &lt;= 12) {
        //終盤：最後まで読み切る
        eval_list.push(CountStoneAll(nextBoard.copy(), nextTurn, 0));
    } else {
        //序盤・中盤：3手先まで読んだ評価値 ＋ その場所の評価表の点
        eval_list.push(MinMax(nextBoard.copy(), turn, nextTurn, 3) + EvalBoard(movelist[i][0], movelist[i][1], turn, turn, board.copy()));
    }
}
let best_move_index;
if (numSpace &lt;= 12 &amp;&amp; turn == -1) {
    best_move_index = eval_list.indexOf(Math.min.apply(null, eval_list));
} else {
    best_move_index = eval_list.indexOf(Math.max.apply(null, eval_list));
}
return_arr = [[movelist[best_move_index][0], movelist[best_move_index][1]], eval_list];
</pre>

            <h5 class="pt-3">うまくいかないとき</h5>
            <ul>
                <li>エラーの表示が出たら、書いてある行番号と、メッセージを、読みます。全角の数字や記号が入っていることが、よくあります。</li>
                <li>強くなったかは、<a class="text-info" href="strength.php">AIの強さを測る</a> の方法で、確かめます。</li>
                <li>主ページの <b class="ui">ミッション</b> でも、段階ごとに、挑戦できます。</li>
            </ul>

            <h5 class="pt-3">機械に、数字を決めてもらう</h5>
            <p>評価表の数字を、自分で決める代わりに、機械に、試しながら、決めてもらう方法もあります。<a class="text-info" href="../lab.html">研究室</a> で、機械が評価表を調整していく様子を、見られます。</p>
        </div>
    </main>
</body>

</html>
