<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>


  <script type="text/javascript" src="automatch.js"></script>
  <?php
foreach(glob('../AI/{*.js}',GLOB_BRACE) as $file){
    if(is_file($file)){

        echo "<script type=text/javascript src=";
        echo $file;        
        echo "></script>";
    }
}
?>

</head>
<?php
if(isset($_GET["delete_file"])){
$delete_file = $_GET["delete_file"];
unlink($delete_file);
echo $delete_file."は削除されました。";
}
?>

  <main role="main">
    <div class="contents mx-auto p-2">
      <p class="text-white">登録されたＡＩ</p>
      <div class="shadow rounded bg-dark boardarea text-white p-2 ">
        <ul class="list-group">
          <script>
          AINameList = [];
          </script>
          <?php
foreach(array_filter(glob('../AI/{*.js}',GLOB_BRACE),'is_file') as $file){
    if(is_file($file)){
      $filetime = $file;
      $file = str_replace('../AI/', '', $file);
      $file = str_replace('.js', '', $file);
        echo "<li class=\"list-group-item bg-dark\"><a class=\"text-white lead\" href=\"automatch.php?delete_file=".$filetime."\"  onclick=\"return confirm('".$file."を削除してもよろしいですか？')\">";

        echo $file;  
        echo "</a>&nbsp;&nbsp<span class=\"text-secondary\"> ";
        echo  date ("F d Y H:i:s.", filemtime($filetime));         
        echo "</span></li>";

        echo "  <script>AINameList.push(\"";
        echo $file;        
        echo "\");</script>";
    }
}
?>

        </ul>
      </div>
      <form name="Preference">
        <hr>
        <div class="shadow rounded bg-dark boardarea text-white p-2 ">
          <div class="row">
            <div class="col-2 p-2">
              対戦回数：
            </div>
            <div class="col-3 p-2">
              <input class="form-text" type="text" name="NumOfMatch">
            </div>
            <div class="col-3 p-2">
              <button type="button" class="btn btn-secondary w-100 h-100" onclick="restart()">開始</button>
            </div>
            <div class="col-2 text-white text-right p-2">
              現在 <span id="matchNum"></span>
            </div>
          </div>
        </div>
      </form>
      <hr>
      <div class="shadow rounded bg-dark boardarea text-white p-2 ">
        <div id="table">
          <table class="table text-white" id="tournament_table"></table>
        </div>
      </div>

</body>

</html>