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
            <p>評価表と係数だけのAIは、「どのマスがいいか」しか、考えられません。ここでは、<b>AIに、新しい考え方を、1つずつ足して</b>いきます。コードは、主ページの <b class="ui">自分のAIのコード</b> の欄に、貼りつけて、ためせます（<b class="ui">サンプルAIのコード</b> の欄からも、コピーできます）。そのまま貼るだけでなく、<b>数字や考え方を、自分で変えて</b>みましょう。</p>
            <p class="text-warning">貼る前に、いまのコードを、どこかに保存しておくと、安心です（<b class="ui">共有リンクをコピー</b> でリンクにして、メモしておけます）。</p>

            <h5 class="pt-3">段階1：開放度を使う</h5>
            <p>開放度は、「裏返した石のまわりの、空きマスの数（の合計）」です。裏返した石のまわりに空きマスが多いと、相手に、打つ場所を、あげてしまいます。点数に、開放度の項を足します（<code>move.openness</code> が、その手の開放度です）。</p>
            <pre class="sample-code ms-code">// 評価表 ＋ 開放度

const boardScore = [
    [100, -20, 4, 4, -20, 100],
    [-20, -50, 2, 2, -50, -20],
    [4, 2, 0, 0, 2, 4],
    [4, 2, 0, 0, 2, 4],
    [-20, -50, 2, 2, -50, -20],
    [100, -20, 4, 4, -20, 100]
];
// 開放度：裏返した石のまわりの、空きマスの数。マイナスにすると、開放度が小さい手を好む
const opennessFactor = -0.5;

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + opennessFactor * move.openness;
    }
    return bestMove(game.moves);
}
</pre>

            <h5 class="pt-3">段階2：終盤は、最後まで読み切る</h5>
            <p>空きマスが少なくなったら、全部の手を、最後まで、試せます。<code>game.empties</code> が、空きマスの数です。<code>game.after(move).solve()</code> が、その手を打ったあと、最後まで読んだときの、石の差です。ただし、<b>相手から見た石の差</b>なので、自分の点数にするために、マイナスをつけます。</p>
            <pre class="sample-code ms-code">// 評価表 ＋ 終盤は、最後まで読み切る

const boardScore = [
    [100, -20, 4, 4, -20, 100],
    [-20, -50, 2, 2, -50, -20],
    [4, 2, 0, 0, 2, 4],
    [4, 2, 0, 0, 2, 4],
    [-20, -50, 2, 2, -50, -20],
    [100, -20, 4, 4, -20, 100]
];
const flipFactor = 0;

function chooseMove(game) {
    for (const move of game.moves) {
        if (game.empties &lt;= 12) {
            // 終盤：その手を打ったあと、最後まで読み切って、最終的な石の差（自分 − 相手）を点数にする。
            // game.after(move) は「相手の番」の局面なので、solve の答えは、相手から見た石の差。マイナスをつける
            move.score = -game.after(move).solve();
        } else {
            // 序盤・中盤：評価表と、返す石の数
            move.score = boardScore[move.row][move.col] + flipFactor * move.flips;
        }
    }
    return bestMove(game.moves);
}
</pre>

            <h5 class="pt-3">段階3：先を読む</h5>
            <p>「自分が打つ → 相手が打つ → 自分が打つ」と、何手か先まで考えます。<code>search</code> という関数を、自分で書きます。<code>game.after(move)</code> で相手の番にして、その点数に、マイナスをつけるのが、コツです。深さを大きくすると、強くなりますが、時間がかかります（1手の制限時間は、3秒です）。</p>
            <pre class="sample-code ms-code">// 3手先まで読む ＋ 終盤は、最後まで読み切る

const boardScore = [
    [100, -20, 4, 4, -20, 100],
    [-20, -50, 2, 2, -50, -20],
    [4, 2, 0, 0, 2, 4],
    [4, 2, 0, 0, 2, 4],
    [-20, -50, 2, 2, -50, -20],
    [100, -20, 4, 4, -20, 100]
];

// 局面を、いま打つ人から見て、評価する（盤の点数の合計 ＋ 打てる手の数）
function evaluate(game) {
    let total = 0;
    for (let row = 0; row &lt; 6; row++) {
        for (let col = 0; col &lt; 6; col++) {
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
        if (game.empties &lt;= 12) {
            move.score = -next.solve();       // 終盤：最後まで読み切る
        } else {
            move.score = -search(next, 2);    // 序盤・中盤：3手先まで読む
        }
    }
    return bestMove(game.moves);
}
</pre>

            <h5 class="pt-3">うまくいかないとき</h5>
            <ul>
                <li>エラーの表示が出たら、書いてある行番号と、メッセージを、読みます。全角の数字や記号が入っていることが、よくあります。</li>
                <li>強くなったかは、<a class="text-info" href="strength.php">AIの強さを測る</a> の方法で、確かめます。</li>
                <li>主ページの <b class="ui">ミッション</b> でも、段階ごとに、挑戦できます。</li>
            </ul>

            <h5 class="pt-3">機械に、数字を決めてもらう</h5>
            <p>評価表の数字を、自分で決める代わりに、機械に、試しながら、決めてもらう方法もあります。<a class="text-info" href="../lab.html">研究室</a> で、機械が評価表を調整していく様子を、見られます。盤の「ふち（辺）」の6マスの並びごとの有利さを、機械が自己対戦で覚える実験も、あります。</p>
        </div>
    </main>
</body>

</html>
