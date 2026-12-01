<?php
$webroot = $_SERVER['DOCUMENT_ROOT'];
include($webroot."/app/reversiAI/header.php");
?>
    <main role="main">
      <form name="Preference">
        <div class="row">
          <div class="col-md-12 col-sm-12">
            <div class="shadow p-3 m-1 rounded bg-dark h-100 row">
              <h5 class="col-12 text-white">対戦設定</h5>
              <div class="col-md-3">
                <label class="text-white" for="black_role">黒番</label>
                <select class="custom-select " name="black_role">
                  <option value="0">人間</option>
                  <option value="original">自分のAI</option>
                  <option value="AI1">AIサンプル１</option>
                  <option value="AI2">AIサンプル２</option>
                  <option value="AI3">AIサンプル３</option>
                  <option value="AI4">AIサンプル４</option>
                  <option value="AI5">AIサンプル５</option>
                </select>
              </div>
              <div class="text-white col-md-3">
                <label for="white_role">白番</label>
                <select class="custom-select rounded" name="white_role">
                  <option value="0">人間</option>
                  <option value="original">自分のAI</option>
                  <option value="AI1">AIサンプル１</option>
                  <option value="AI2">AIサンプル２</option>
                  <option value="AI3">AIサンプル３</option>
                  <option value="AI4">AIサンプル４</option>
                  <option value="AI5">AIサンプル５</option>
                </select>
              </div>
              <div class="text-white col-md-3">
                <label class="text-white" for="game_speed">速さ</label>
                <select class="custom-select form-control" name="game_speed">
                  <option value="0">低速</option>
                  <option value="1">高速</option>
                  <option value="2">超高速</option>
                </select>
              </div>
              <div class="col-md-3">
                <button
                  type="button"
                  class="btn btn-secondary w-100 h-100"
                  onclick="restart()"
                >
                  設定
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>
      <hr />
      <div class="contents mx-auto row p-2">
        <div class="col-sm-12 col-md-6 ">
          <div class="shadow p-3 m-1 pb-4 rounded bg-dark h-100 boardarea ">
            <canvas id="canvas" class=""></canvas>
            <hr />
            <form name="Control" class="w-100">
              <div class="row">
                <div class="p-2 col-md-3 col-sm-6">
                  <button
                    type="button"
                    class="btn btn-secondary w-100"
                    onclick="moves_back()"
                  >
                    ＜
                  </button>
                </div>
                <div class="p-2 col-md-3 col-sm-6">
                  <button
                    type="button"
                    class="btn btn-secondary w-100"
                    onclick="moves_next()"
                  >
                    ＞
                  </button>
                </div>

                <div class="p-2 col-md-3 col-sm-6">
                  <select class=" custom-select" name="ana_role">
                    <option value="original">自分のAI</option>
                    <option value="AI1">AIサンプル１</option>
                    <option value="AI2">AIサンプル２</option>
                    <option value="AI3">AIサンプル３</option>
                    <option value="AI4">AIサンプル４</option>
                    <option value="AI5">AIサンプル５</option>
                  </select>
                </div>
                <div class="p-2 col-md-3 col-sm-6">
                  <button
                    type="button"
                    class="btn btn-secondary w-100"
                    onclick="analysis()"
                  >
                    解析
                  </button>
                </div>
                <hr class="col-12" />
                <div id="log_title" class="col-md-2 col-sm-2 text-white">
                  棋譜
                </div>
                <div class="p-2 col-md-8 col-sm-8 text-white">
                  <div
                    id="log"
                    class="w-100"
                    style="word-wrap: break-word;"
                  ></div>
                </div>
                <div id="log_title" class="col-md-2 col-sm-2 text-white">
                <button
                    type="button"
                    class="btn btn-secondary w-100"
                    data-toggle="modal" data-target="#loadRecord"
                   
                  >
                    読み込み
                  </button>
                  </div>
              </div>
            </form>
          </div>
        </div>
<!-- Modal -->
<div class="modal fade" id="loadRecord" tabindex="-1" role="dialog" aria-labelledby="loadRecordLabel" aria-hidden="true">
    <div class="modal-dialog" role="document">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title" id="exampleModalLabel">棋譜を読み込む</h5>
          <button type="button" class="close" data-dismiss="modal" aria-label="Close">
            <span aria-hidden="true">&times;</span>
          </button>
        </div>
        <div class="modal-body">
            <textarea class="form-control" id="record" rows="3"></textarea>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-dismiss="modal">キャンセル</button>
          <button type="button" class="btn btn-primary" onclick="loadRecord()">読み込み</button>
        </div>
      </div>
    </div>
  </div>

        <div class="col-sm-12 col-md-6 ">
          <div class="shadow p-3 m-1 rounded bg-dark">
            <div class="codingarea">
              <form name="CodingForm">
                <div class="form-group-sm">
                  <label for="AIfunc" class="text-white"
                    >自分のAIのコード</label
                  >
                  <textarea
                    class="form-control"
                    name="AIfunc"
                    rows="30"
                  ></textarea>
                </div>
              </form>
            </div>
          </div>
          <div class="shadow p-3 m-1 rounded bg-dark">
            <label for="win_lose" class="text-white">勝敗数</label>
            <div class="progress">
              <div
                id="black_wins"
                class="progress-bar progress-bar-striped progress-bar-animated bg-dark"
                role="progressbar"
                style="width: 33%"
                aria-valuenow="15"
                aria-valuemin="0"
                aria-valuemax="100"
              >
                黒　0 回
              </div>
              <div
                id="draws"
                class="progress-bar progress-bar-striped progress-bar-animated bg-success"
                role="progressbar"
                style="width: 34%"
                aria-valuenow="30"
                aria-valuemin="0"
                aria-valuemax="100"
              >
                引き分け　0 回
              </div>
              <div
                id="white_wins"
                class="progress-bar progress-bar-striped progress-bar-animated bg-secondary"
                role="progressbar"
                style="width: 33%"
                aria-valuenow="20"
                aria-valuemin="0"
                aria-valuemax="100"
              >
                白　0 回
              </div>
            </div>
          </div>
          <div class="shadow p-3 m-1 rounded bg-dark row">
            <h5 class="col-12 text-white">AI登録</h5>

            <div class="form-group-sm col-sm-3 col-md-6">
            <form name="upload">
              <label for="AIname" class=" text-white col-form-label"
                >AIの名前</label
              >
              <select name="AIname" class="form-control"
                >Choose
                <option value="AI0">AI0</option>
                <option value="AI1">AI1</option>
                <option value="AI2">AI2</option>
                <option value="AI3">AI3</option>
                <option value="AI4">AI4</option>
                <option value="AI5">AI5</option>
                <option value="AI6">AI6</option>
                <option value="AI7">AI7</option>
                <option value="AI8">AI8</option>
                <option value="AI9">AI9</option>
                <option value="AI10">AI10</option>
                <option value="AI11">AI11</option>
                <option value="AI12">AI12</option>
                <option value="AI13">AI13</option>
                <option value="AI14">AI14</option>
                <option value="AI15">AI15</option>
                <option value="AI16">AI16</option>
                <option value="AI17">AI17</option>
                <option value="AI18">AI18</option>
                <option value="AI19">AI19</option>
                <option value="AI20">AI20</option>
                <option value="AI21">AI21</option>
                <option value="AI22">AI22</option>
                <option value="AI23">AI23</option>
                <option value="AI24">AI24</option>
                <option value="AI25">AI25</option>
                <option value="AI26">AI26</option>
                <option value="AI27">AI27</option>
                <option value="AI28">AI28</option>
                <option value="AI29">AI29</option>
                <option value="AI30">AI30</option>
              </select>
              </form>
            </div>
            <div class="col-md-6">
              <button
                type="button"
                class="btn btn-secondary w-100 h-100"
                onclick="uploadAI();"
              >
                登録
              </button>
            </div>

          </div>
        </div>
      </div>
    </main>
  </body>
    <!-- CodeMirror -->
    <link rel="stylesheet" href="assets/codemirror/lib/codemirror.css" />
    <script src="assets/codemirror/lib/codemirror.js"></script>
    <script src="assets/codemirror/mode/javascript/javascript.js"></script>
    <link rel="stylesheet" href="assets/codemirror/theme/monokai.css" />
    <script type="text/javascript" src="./assets/js/reversi-core.js"></script>
  <script type="text/javascript">
    //----------------------------------------
    // CodeMirrorの設定
    //----------------------------------------
    let editor = CodeMirror.fromTextArea(document.CodingForm.AIfunc, {
      lineNumbers: true,
      mode: "javascript",
      theme: "monokai"
    });
    editor.setSize(null, 700);
    editor.setValue(loadAI());

    //----------------------------------------
    // AIファイルの読み込み
    //----------------------------------------
    function loadAI() {
      let xmlHttp = new XMLHttpRequest();
      xmlHttp.open("GET", "./assets/js/othello-AI.js", false);
      xmlHttp.send(null);
      return xmlHttp.responseText;
    }
  </script>
</html>