<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>
    <main role="main">
        <div class="text-center">
            <h4 class="text-white">自分の思考を明確化する</h4>
            <h5 class="text-secondary">”なんとなくいい手”の根拠を</h5>
        </div>

        <hr>
        <div class="text-white col-md-8 offset-md-2">
            <p>強いAIをつくる、いちばんの近道は、<b>自分が「いい手」と思う理由を、言葉にする</b>ことです。言葉になれば、数字にできます。数字になれば、AIに伝えられます。</p>

            <h5 class="pt-3">1. まず、自分で打ってみる</h5>
            <ol>
                <li>主ページの <b class="ui">対戦設定</b> で、<b class="ui">黒番</b> を「人間」、<b class="ui">白番</b> を「AIサンプル２」などにして、<b class="ui">設定</b> を押します。</li>
                <li>盤をクリックして、打ちます。「ここが、いい手だな」と思ったら、<b>なぜそう思ったのか</b>を、声に出してみましょう。</li>
            </ol>

            <h5 class="pt-3">2. 理由を、言葉にする</h5>
            <p>「なんとなく」の中身は、たいてい、つぎのどれかです。ペアで、見つけた理由を、紙に書き出してみましょう（<a class="text-info" href="../worksheet.html">ワークシート</a>）。</p>
            <ul>
                <li><b>場所がいい</b>：四すみ（角）は、あとから裏返されない。角のとなりは、相手に角を取られやすい。</li>
                <li><b>たくさん返せる</b>：返せる石が多い手は、強そう？　でも、序盤に返しすぎると、あとで困ることもあります。</li>
                <li><b>相手の打てる場所が少ない</b>：相手が打てる手を減らせると、有利です。裏返した石のまわりに、空きマスが多いと、相手に、打つ場所をあげてしまいます（その空きマスの数を、開放度と呼びます）。</li>
                <li><b>終盤の読み</b>：空きが少なくなったら、「最後に何個差で勝つか」を、数えられます。</li>
            </ul>

            <h5 class="pt-3">3. 言葉を、数字にする</h5>
            <table class="table table-dark table-sm">
                <thead><tr><th>言葉</th><th>AIのコードでは</th></tr></thead>
                <tbody>
                    <tr><td>「ここは、いい場所」</td><td>評価表の、そのマスの点数を大きく（<code>eval_board</code>）</td></tr>
                    <tr><td>「ここは、悪い場所」</td><td>評価表の、そのマスの点数を、マイナスに</td></tr>
                    <tr><td>「たくさん返す手が好き（嫌い）」</td><td>返す石の数の係数（<code>Factor_NumOfDiscs</code>）を、プラス（マイナス）に</td></tr>
                </tbody>
            </table>
            <p>主ページの <b class="ui">評価盤エディタ（マスの点数を、表で変える）</b> で、6×6の表を、直接、書きかえられます。<b class="ui">上下左右（回転・反転）を、そろえる</b> にチェックがあると、1か所を変えたとき、同じ位置にあたる、ほかのマスも、いっしょに変わります。</p>

            <h5 class="pt-3">4. 2人の意見が分かれたら</h5>
            <p>「角のとなりは、悪い場所？」のように、ペアで意見が分かれたら、<b>2つのAIをつくって、戦わせる</b>のが、いちばんです。<a class="text-info" href="strength.php">AIの強さを測る</a> のページに、やり方があります。</p>
        </div>
    </main>
</body>

</html>
