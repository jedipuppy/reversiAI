<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>
    <main role="main">

        <div class="text-center">
            <h4 class="text-white">実践例
            </h4>
            <h5 class="text-secondary">みんなと一緒に楽しく強いリバーシをつくる</h5>
        </div>
        <hr>
        <div class="container">
        <h5 class="text-white">「オセロ×プログラミング」＠ニチガス　2019年8月25日</h5>
        <p class="text-white">オセロ連盟、メガハウス、ニチガスの協力・後援をうけて、ニチガス 本社会議室で『リバーシ×プログラミング』として小中学生の親子１０組を対象に行いました。 詳しくは
            <a href="https://coeteco.jp/articles/10590">コエテコの記事</a>でレポートされています。</p>
        <img class="img-responsive center-block w-50" src="./image/nichigas20190825.jpg ">
        <hr>
        <h5 class="text-white">リバーシ×プログラミング＠東京ガーデンテラス紀尾井町　2018年6月30日</h5>
        <p class="text-white">Social Sports Park主催の元、東京ガーデンテラス紀尾井町で『リバーシ×プログラミング』として小中学生の親子２０組を対象に行いました。子どものペアも大人のペアも大変楽しく盛り上がっていました。 詳しくは<a href="https://pando.life/steamslab/article/318">こちら</a>でレポートされています。</p>
        <iframe width="560" height="315" src="https://www.youtube.com/embed/kR7gUis5MFo" frameborder="0" allow="autoplay; encrypted-media" allowfullscreen></iframe>

            <hr>

        <h5 class="text-white">自分より強いリバーシの人工知能を作ろう＠東北大学　2018年6月9日</h5>
        <p class="text-white">東北大学理学研究科・理学部の広報・アウトリーチ支援室が行っている「ぶらりがく」のイベントの一環として「自分より強いリバーシの人工知能を作ろう」という表題で行いました。約３０名の小中学生が集まり、楽しくオリジナルのAIづくりに取り組みました。詳しくはこちらでレポートされています。</p>
        <div class="row">
            <div class="col-md-6"><img src="./image/kaduo-reversiAI-photo1.jpg" class="img-responsive m-1"> </div>
            <div class="col-md-6"><img src="./image/kaduo-reversiAI-photo2.jpg" class="img-responsive m-1"> </div>
            <div class="col-md-6"><img src="./image/kaduo-reversiAI-photo3.jpg" class="img-responsive m-1"> </div>
            <div class="col-md-6"><img src="./image/kaduo-reversiAI-photo4.jpg" class="img-responsive m-1"> </div>
        </div>

        <hr>
        <h5 class="text-white">リバーシAI講座＠広尾学園　2018年3月20日</h5>
        <p class="text-white">
            2018年3月20日に広尾学園で約30名の学生を対象に本プログラムを用いた２時間の講座を行いました。2名ペアの作業を行い全部で14個のプログラムができ、最後に５００回の総当たり戦を行いました。以下の図はその時の結果でそれぞれの組み合わせに対する勝率（行が黒、列が白番）とイロレーティングを表示しています。参考にCPU2～6も参戦しています。学生が作ったプログラムはおよそ600～1100にレーティングが推移しており、それぞれの３０分程度の最適化によって強さや相性に違いがでていることがわかります。
        </p>
        <img src="./image/hiroo20180320.png">
        <br>
        <br>
        <p class="text-white">
            本講座においてアンケートで以下のようなフィードバックが得られました。
        </p>
        <ul class="list-group">
            <li class="list-group-item bg-dark text-white">プログラミングってすごく頭良くてパソコンカチャカチャしているイメージだったので、私でもできるんだなって思ってすごく印象に残りました。最初、全然変な意見しか出てこない自分が嫌でしたが最後の方になるにつれだんだん割と大事な意見だったんだなと感じることが出来ました！</li>
            <li class="list-group-item bg-dark text-white">盤面評価値を自分で色々いじってどんどん強いプログラムを作る為にはどうするできかと試行錯誤したこと。また、ディープラーニングの動きが加速し実際何をAIが行っているのか分からずただ結果だけを受け取るようになってきてる現代”学び”の概念が変わるのではないかという話もとても興味深かった。</li>
            <li class="list-group-item bg-dark text-white">プログラムを書く行程（考えるところ）が、授業内容としての自由度が高く自分の発想に委ねられている点で、新鮮味があって面白かったです。最後の締めの話は、とても熱い意見だったので参考になりました。</li>
            <li class="list-group-item bg-dark text-white">チームで作ったAIは盤面ごとの対応が出来ず、打って欲しいところに打ってくれなかったので臨機応変に対応するようなプログラミングを作るのは難しいと思いました。初期設定から少し変えるだけで強くなるのは面白かったです。</li>
            <li class="list-group-item bg-dark text-white">オセロは駒を置くときにプロは数字で見えるということに驚いた。また、その数字をAIに関数で入れ、数字を変えるだけで、AIの強さが変わって凄いと思った。</li>
            <li class="list-group-item bg-dark text-white">講演有難うございました。プログラミングはしたことが無く少し不安でしたがめちゃくちゃ楽しかったです。また、第二回とかやって頂けたら嬉しいです。</li>
        </ul>
        </div>
    </main>
    </body>


    </html>