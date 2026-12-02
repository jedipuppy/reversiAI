<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>
    <main role="main">
        <div class="text-center">
            <h4 class="text-white">AIを強くする</h4>
            <h5 class="text-secondary">自分より強いAIをつくる</h5>
        </div>

        <hr>
        <div class="text-white col-md-8 offset-md-2">
            <p>「自分のAI」は、最初は、「返せる石の数が多い手」を選ぶだけの、あまり強くないAIです。点数のつけ方を、自分で変えて、強くしていきましょう。</p>

            <h5 class="pt-3">1. AIのしくみ</h5>
            <p>主ページの <b class="ui">自分のAIのコード</b> の欄に、AIのコードがあります。</p>
            <ul>
                <li><code>boardScore</code>：6×6の、マスごとの点数の表（<b>評価表</b>）。大きいマスほど、打ちたい場所です。</li>
                <li><code>flipFactor</code>：返せる石の数を、どれぐらい大事にするか（<b>係数</b>）。</li>
                <li><code>chooseMove(game)</code>：手を決める関数。打てる手（<code>game.moves</code>）のそれぞれに、点数（<code>move.score</code>）をつけて、<code>bestMove</code> で、いちばん高い手を返します。</li>
            </ul>

            <h5 class="pt-3">2. 数字を変える</h5>
            <ol>
                <li><b class="ui">評価盤エディタ（マスの点数を、表で変える）</b> で、マスの点数を、書きかえます。コードの数字も、いっしょに変わります。</li>
                <li>四すみ（A1・F1・A6・F6）の点数を、大きくしてみましょう。</li>
                <li><b class="ui">設定</b> で、「自分のAI」と、サンプルAIを戦わせて、強くなったか、確かめます（<a class="text-info" href="strength.php">AIの強さを測る</a>）。</li>
            </ol>
            <p>自分のAIは、このパソコンのブラウザに、自動で保存されます。共有のパソコンでは、使い終わったら <b class="ui">ひな形に戻す</b> を押してください。</p>

            <h5 class="pt-3">3. もっと強くする</h5>
            <ul>
                <li>主ページの <b class="ui">ミッション</b> で、サンプルAIの Lv.1 ガブリ から順に、倒していきましょう。</li>
                <li><b class="ui">サンプルAIのコード</b> の欄で、サンプルAIのコードを読んで、まねできます。</li>
                <li>新しい考え方は、<a class="text-info" href="complex.php">より複雑なAIをつくる</a> にあります。</li>
            </ul>

            <h5 class="pt-3">書き方の一覧</h5>
            <table class="table table-dark table-sm">
                <thead><tr><th>書き方</th><th>意味</th></tr></thead>
                <tbody>
                    <tr><td><code>game.moves</code></td><td>打てる手の一覧</td></tr>
                    <tr><td><code>move.row</code>、<code>move.col</code></td><td>手の場所（行・列。0〜5。左上が A1）</td></tr>
                    <tr><td><code>move.flips</code></td><td>その手で返せる石の数</td></tr>
                    <tr><td><code>move.openness</code></td><td>開放度（裏返した石のまわりの空きマスの数）</td></tr>
                    <tr><td><code>move.score</code></td><td>自分でつける、その手の点数</td></tr>
                    <tr><td><code>bestMove(game.moves)</code></td><td>点数がいちばん高い手（同点なら、ランダム）</td></tr>
                    <tr><td><code>game.empties</code></td><td>空きマスの数</td></tr>
                    <tr><td><code>game.board[row][col]</code></td><td>盤の石。自分の石 = 1、相手の石 = -1、空き = 0（いつも、いま打つ自分から見る）</td></tr>
                    <tr><td><code>game.theirMoveCount</code></td><td>相手が（いま相手の番だったら）打てる手の数。「自分が打てる手 − 相手が打てる手」は、盤の評価に役立つ</td></tr>
                    <tr><td><code>game.score</code></td><td>いまの石の差（自分 − 相手）</td></tr>
                    <tr><td><code>game.after(move)</code></td><td>その手を打ったあとの局面（相手の番。相手から見た局面）</td></tr>
                    <tr><td><code>game.pass()</code></td><td>打てる手がないときの、パス</td></tr>
                    <tr><td><code>game.over</code></td><td>終局したか</td></tr>
                    <tr><td><code>game.solve()</code></td><td>最後まで読み切った、石の差（空きが13個以下のときだけ）</td></tr>
                </tbody>
            </table>
        </div>
    </main>
</body>

</html>
