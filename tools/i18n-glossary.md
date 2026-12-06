# 英語版の用語集（固定。画面と「使い方」のページで、同じ言葉を使う）

英語版のページは `en/` に置く（日本語のページと、1対1で対になる）。HTML の構造（id・class・data-*・script）は、日本語のページと同じ。
変えてよいのは、文字・alt・title・aria-label・lang・相対パスだけ。コードの中の英語の名前（chooseMove、boardScore、move.openness …）は、そのまま。

## 画面の名前（`<b class="ui">…</b>` に入れる名前。一字一句、この通りに書く）

| 日本語 | English |
|---|---|
| リバーシAIをつくろう | Build a Reversi AI |
| AI作成 | Build AI |
| 大会 | Tournament |
| 研究室 | Lab |
| 使い方 | Guide |
| 実施例 | Examples (Japanese) |
| 解析 | Analyze |
| 設定 | Settings |
| 黒番 | Black |
| 白番 | White |
| 黒 / 白（石の色） | Black / White |
| 対戦設定 | Match settings |
| ミッション | Missions |
| 点数の内訳 | Score breakdown |
| 大会を始める | Start tournament |
| 勝敗数 | Wins / losses |
| 共有リンクをコピー | Copy share link |
| ひな形に戻す | Reset to template |
| 速さ | Speed |
| 読み込み | Load |
| 自分のAIのコード | My AI code |
| 自分のAI | My AI |
| 人間 | Human |
| 評価盤エディタ（マスの点数を、表で変える） | Score board editor (change square scores in a table) |
| 上下左右（回転・反転）を、そろえる | Keep symmetric (rotations and reflections) |
| サンプルAIのコード | Sample AI code |
| NN（機械学習・4手読み） | NN (machine learning, 4-ply) |
| NN（機械学習・6手読み） | NN (machine learning, 6-ply) |
| 8×8（試作） | 8×8 (prototype) |
| 6×6（授業用） | 6×6 (for class) |
| 盤の大きさ | Board size |
| 2. 設定 | 2. Settings |
| 1. 参加するAI | 1. AIs to enter |
| 3. 結果 | 3. Results |
| 順位表をコピー | Copy ranking |
| 順位 | Rank |
| 止める | Stop |
| 棋譜 | Moves |
| 対局の振り返り（最善の石数差のグラフ） | Game review (graph of the best disc difference) |
| この対局を振り返る | Review this game |
| 友だちのAI（共有リンクを貼る） | Friends' AIs (paste share links) |
| 参加させる | Add to tournament |
| リンクを読み込む | Load link |
| ラウンド数 | Rounds |
| このブラウザの、自分のAI | My AI in this browser |
| いまのコードで、挑戦する | Try with the current code |
| 1手の制限時間 | Time limit per move |
| .js ファイルを選ぶ | Choose .js files |
| ＜ / ＞ | ＜ / ＞ （そのまま） |

## 用語

| 日本語 | English |
|---|---|
| 盤・盤面 | board / position |
| 手 | move |
| 石 | disc |
| マス | square |
| 角（隅） | corner |
| 辺 | edge |
| 評価表 | score table (boardScore) |
| 評価値・点数 | score |
| 返す石の数 | number of flipped discs (flips) |
| 開放度 | openness |
| 相手の手の数 | opponent's mobility (number of moves the opponent will have) |
| 確定石 | stable discs |
| 相手が取れる角 | corners the opponent can take |
| 奇数の空き | odd region (an empty region with an odd number of squares) |
| 外側の石 | frontier discs |
| 先読み | lookahead |
| 手読み（4手読み） | ply (4-ply) |
| 読み切り | solving to the end (perfect endgame play) |
| 枝刈り（アルファ・ベータ法） | pruning (alpha-beta) |
| 序盤・中盤・終盤 | opening / midgame / endgame |
| 得点の割合 | score rate (win = 1, draw = 0.5, loss = 0) |
| 局 | game |
| 世代 | generation |
| 学習 | training |
| 機械学習 | machine learning |
| 自己対戦 | self-play |
| 先手 / 後手 | first player / second player |
| パス | pass |
| 反則 | violation (forfeit) |
| 時間切れ | timeout |
| 失格 | disqualified |
| 共有リンク | share link |
| 授業 | class |
| 訓練の相手 / 確認の相手 | training opponents / test opponents |
| 主ページ | the Build AI page（"main page" とは書かない） |

## サンプルAIの名前

| 日本語 | English |
|---|---|
| ガブリ | Greedy |
| すみっこ | Corner Fan |
| ようじん | Careful |
| ラストスパート | Last Spurt |
| さきよみ | Lookahead |
| めいじん | Master |

## ミッションの題名

| 日本語 | English |
|---|---|
| 角を取る評価表をつくる | Build a score table that takes corners |
| もっと考えて勝ち越す | Think harder and win |
| 相手の手を、へらす | Reduce the opponent's moves |
| もう取られない石を、ふやす | Add discs that can't be flipped |
| 終盤は、最後まで読み切る | Solve the endgame to the end |
| 先を読んで、読み切りにも勝つ | Look ahead and beat the endgame solver |
| チャレンジ：先読みの達人に挑む | Challenge: take on the lookahead master |
| 相手に、角を取らせない（8×8のミッション4） | Don't let the opponent take corners (8×8 mission 4) |
