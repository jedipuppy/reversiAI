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
    <div class="text-center">
        <p class="text-white">AIは判断基準を数値化して考えています。どの手がどのぐらいいいと思っているのかを調べてみましょう。</p>

        <div class="embed-responsive embed-responsive-16by9 w-75 col-sm-8 offset-md-2" >
<video width="100%" height="100%" controls="controls" type="video/mp4">
<source src="./video/reversiAI-2.mp4" autostart="false">
Your browser does not support the video tag.
</video>
  </div>
</div>

            </main>
</body>
<script type="text/javascript">
videos = document.querySelectorAll("video"); 
for(video of videos) {
  video.pause(); 
}
</script>
</html>