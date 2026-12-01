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
    <div class="text-center">
        <p class="text-white">リバーシAIをつくろうでは、リバーシのAI作りをプログラミング経験がなくても簡単に行うことができます。まずは友達やAIと対戦しながら「どんなふうに打ったらいいか」を自分なりに考えてみましょう。</p>

<div class="embed-responsive embed-responsive-16by9 w-75 col-sm-8 offset-md-2" >
<video width="100%" height="100%" controls="controls" type="video/mp4">
<source src="./video/reversiAI-1.mp4" autostart="false">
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