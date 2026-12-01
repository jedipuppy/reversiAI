<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>
    <main role="main">
        <div class="text-center">
            <h4 class="text-white">評価値を調べる</h4>
            <h5 class="text-secondary">どこがいい手でどこが悪い手？AIの思考を知る</h5>
        </div>

        <hr>
        <div class="text-white col-md-8 offset-md-2">
            <p>AIは、打てる手のそれぞれに、<b>点数（評価値）</b>をつけて、いちばん高い手を選びます。どの手を、何点だと思っているのかを、盤の上に出して、調べてみましょう。</p>

            <h5 class="pt-3">やり方</h5>
            <ol>
                <li>盤の下の、選択肢から、調べたいAI（<b class="ui">自分のAI</b>、または、AIサンプル）を選びます。</li>
                <li><b class="ui">解析</b> を押します。</li>
                <li>打てる場所に、そのAIがつけた点数が、数字で出ます。いちばん大きい数字の手を、AIは打ちます。</li>
                <li><b class="ui">＜</b> と <b class="ui">＞</b> で、局面を変えて、もう一度 <b class="ui">解析</b> を押すと、別の局面の点数が見られます。</li>
            </ol>
            <p>まず、<b>自分なら、どこに打つか</b>を決めてから、押しましょう。AIの考えと、同じでしたか？　くわしい使い方は、<a class="text-info" href="ai-thinking.php">AIの思考を確認する</a> にあります。</p>
        </div>
    </main>
</body>

</html>
