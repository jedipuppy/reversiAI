<?php
// 停止中です。旧実装は、GETで受け取ったパスをそのまま unlink() に渡していました
// （認証なしで、サーバー上の任意のファイルを削除できる問題）。
http_response_code(410);
header('Content-Type: text/plain; charset=UTF-8');
echo "この機能は停止しています。";
exit;
