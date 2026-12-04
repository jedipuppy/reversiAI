<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>
    <main role="main">
        <div class="text-center">
            <h4 class="text-white">操作方法</h4>
            <h5 class="text-secondary">友達と対戦してみる、AIと対戦してみる</h5>
        </div>

        <hr>
        <div class="text-white col-md-8 offset-md-2">
            <p>リバーシ（6×6のオセロ）です。黒が先に打ちます。相手の石をはさむと、裏返せます。打てる場所がないときは、自動でパスになります。</p>

            <h5 class="pt-3">1. 友達と対戦する</h5>
            <ol>
                <li><b class="ui">対戦設定</b> の <b class="ui">黒番</b> と <b class="ui">白番</b> を、どちらも「人間」にして、<b class="ui">設定</b> を押します。</li>
                <li>盤の、打ちたい場所をクリックします（マウスを近づけると、打てる場所が見えます）。</li>
                <li>終局したあとに盤をクリックすると、次の対局が始まります。</li>
            </ol>

            <h5 class="pt-3">2. AIと対戦する</h5>
            <ol>
                <li><b class="ui">黒番</b> か <b class="ui">白番</b> を、「Lv.1 ガブリ」〜「Lv.6 めいじん」のどれかにして、<b class="ui">設定</b> を押します（数字が大きいほど、強いAIです）。いちばん下の<b class="ui">NN（機械学習・6手読み）</b>は、機械学習で育てたニューラルネットワークで、「Lv.6 めいじん」にも勝ち越せる強さです。</li>
                <li>あなたが打つと、AIが打ち返します。<b class="ui">速さ</b> で、AIが打つまでの間を、変えられます。</li>
                <li>「自分のAI」を選ぶと、自分が書いたAIと対戦できます（<a class="text-info" href="improveAI.php">AIを強くする</a>）。</li>
            </ol>

            <h5 class="pt-3">3. 局面を戻る・進む、棋譜</h5>
            <ul>
                <li><b class="ui">＜</b> と <b class="ui">＞</b> で、1手ずつ、戻ったり進んだりできます。</li>
                <li><b class="ui">棋譜</b> に、打った手が、A1 のような形で、並びます。<b class="ui">読み込み</b> から、棋譜を貼ると、その対局を、再現できます。</li>
                <li><b class="ui">勝敗数</b> の棒は、黒・引き分け・白の回数です（<b class="ui">設定</b> で、0 に戻ります）。</li>
            </ul>
        </div>
    </main>
</body>

</html>
