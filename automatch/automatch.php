<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>


  <script type="text/javascript" src="automatch.js"></script>
  <?php
// 読み込むのは、名前が AI0〜AI99 / AIsample0〜99 の形をした .js だけにする
// （それ以外の名前のファイルがAI/に置かれていても、ページには読み込まない）。
function reversi_ai_files() {
    $files = [];
    foreach (glob(__DIR__ . '/../AI/*.js') as $path) {
        if (is_file($path) && preg_match('/^AI(sample)?[0-9]{1,2}\.js$/', basename($path))) {
            $files[] = $path;
        }
    }
    sort($files);
    return $files;
}
foreach (reversi_ai_files() as $path) {
    echo '<script type="text/javascript" src="../AI/' . htmlspecialchars(basename($path), ENT_QUOTES, 'UTF-8') . '"></script>';
}
?>

</head>

  <main role="main">
    <div class="contents mx-auto p-2">
      <p class="text-white">登録されたＡＩ</p>
      <div class="shadow rounded bg-dark boardarea text-white p-2 ">
        <ul class="list-group">
          <script>
          AINameList = [];
          </script>
          <?php
foreach (reversi_ai_files() as $path) {
    $name = basename($path, '.js'); // 上の正規表現を通っているので、英数字だけ
    echo '<li class="list-group-item bg-dark"><span class="text-white lead">' . htmlspecialchars($name, ENT_QUOTES, 'UTF-8') . '</span>&nbsp;&nbsp;<span class="text-secondary"> ';
    echo htmlspecialchars(date("F d Y H:i:s.", filemtime($path)), ENT_QUOTES, 'UTF-8');
    echo '</span></li>';
    echo '<script>AINameList.push(' . json_encode($name) . ');</script>';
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