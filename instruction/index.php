<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>
    <main role="main">
        <h4 class="text-white">使い方</h4>
        <div class="row pl-3 pr-3">

            <div class="card text-white bg-dark m-2 col-md-3 p-0">
                <a href="operation.php" class="card-link text-white">
                    <div class="card-header">操作方法</div>
                    <div class="card-body">
                        <p class="card-text">友達と対戦してみる、AIと対戦してみる</p>
                    </div>
                </a>
            </div>
            <div class="card text-white bg-dark m-2 col-md-3 p-0">
                <a href="evaluation.php" class="card-link text-white">
                    <div class="card-header">評価値を調べる</div>
                    <div class="card-body">
                        <p class="card-text">どこがいい手でどこが悪い手？AIの思考を知る</p>
                    </div>
                </a>
            </div>


            <div class="card text-white bg-dark m-2 col-md-3 p-0">
                <a href="improveAI.php" class="card-link text-white">
                    <div class="card-header">AIを強くする</div>
                    <div class="card-body">
                        <p class="card-text">自分より強いAIをつくる</p>
                    </div>
                </a>
            </div>
            <div class="card text-white bg-dark m-2 col-md-3 p-0">
                <a href="" class="card-link text-white">
                    <div class="card-header">AI大会を開く
                        <span class="text-danger">　　準備中</span>
                    </div>
                    <div class="card-body">
                        <p class="card-text">みんなのAIと対戦する</p>

                    </div>
                </a>
            </div>

            </div>
            <h4 class="text-white pt-5">強いAIをつくるコツ</h4>
            <div class="row pl-3 pr-3">

                <div class="card text-white bg-dark m-2 col-md-3 p-0">
                    <a href="" class="card-link text-white">
                        <div class="card-header">自分の思考を明確化する <span class="text-danger">　　準備中</span></div>
                        <div class="card-body">
                            <p class="card-text">”なんとなくいい手”の根拠を</p>
                        </div>
                    </a>
                </div>
                <div class="card text-white bg-dark m-2 col-md-3 p-0">
                    <a href="" class="card-link text-white">
                        <div class="card-header">AIの思考を確認する <span class="text-danger">　　準備中</span></div>
                        <div class="card-body">
                            <p class="card-text">自分の思考とAIの思考を比べる</p>
                        </div>
                    </a>
                </div>
                <div class="card text-white bg-dark m-2 col-md-3 p-0">
                    <a href="" class="card-link text-white">
                        <div class="card-header">AIの強さを測る　 <span class="text-danger">　　準備中</span></div>
                        <div class="card-body">
                            <p class="card-text">他AIとの対戦成績から評価する</p>
                        </div>
                    </a>
                </div>

                <div class="card text-white bg-dark m-2 col-md-3 p-0">
                    <a href="" class="card-link text-white">
                        <div class="card-header">より複雑なAIをつくる　 <span class="text-danger">　　準備中</span></div>
                        <div class="card-body">
                            <p class="card-text">自分の思考をAIに伝える</p>
                        </div>
                    </a>
                </div>
            </div>
            </main>
</body>

</html>