// AIを1手分動かす共通の部分（Worker の中でも、テストでも使う）。
//
// 生徒のコードは new Function で関数の本体にして動かす（strict モード。つづりのまちがいで、変数が勝手にできないように）。
// コードの中で、function chooseMove(game) { ... } を書く。道具は、game と bestMove（engine/student-api.js を参照）。
//
// 1手ごとに、コードの最初から（外側の const や let も含めて）動かし直す。
// 前の手の変数が残らないので、同じ種（シード）なら、いつも同じ手になる。
import { StudentError, bestMove, playChooseMove, createGame, SOLVE_MAX_EMPTIES } from "./engine/student-api.js";
import { engineFor, sizeOfBoard } from "./engine/engine.js";
import { sampleCode } from "./engine/samples.js";
import { mulberry32 } from "./engine/prng.js";
import { findFullWidth, isOldStyle, OLD_STYLE_MESSAGE } from "./lesson/code-parse.js";
import { t, SP } from "./i18n.js";

const factories = new Map();

// コードから、「chooseMove を作る関数」を作る（同じコードは、作り直さない）
function factoryFor(code) {
  let make = factories.get(code);
  if (!make) {
    if (isOldStyle(code)) throw new StudentError(OLD_STYLE_MESSAGE);
    // 先頭の行を、関数の本体の先頭の行に合わせる（エラーの行番号を、生徒のコードの行番号と同じにするため）
    make = new Function("bestMove", '"use strict";' + code + "\n;return typeof chooseMove === 'function' ? chooseMove : undefined;");
    if (factories.size > 30) factories.clear();
    factories.set(code, make);
  }
  return make;
}

// エラーを、生徒に見せるための形にする。{ kind, message, line }
export function describeError(err, code) {
  const name = err && err.name ? err.name : "Error";
  const raw = err && err.message ? String(err.message) : String(err);
  let hint = "";
  let tail = t("（{name}: {raw}）", { name, raw });
  if (name === "StudentError") {
    hint = raw;
    tail = "";
  } else if (name === "SyntaxError") {
    hint = t("文法のまちがいがあります（カンマ・かっこ・引用符の閉じ忘れ、全角の文字や数字が入っていないか確認してください）。");
    // 全角の文字（数字・記号）が原因のことが多いので、見つかったら、その行を教える
    const fw = typeof code === "string" ? findFullWidth(code) : null;
    if (fw) hint = t("{line}行目に、全角の「{char}」があります。半角に直してください。", { line: fw.line, char: fw.char }) + SP + hint;
  } else if (name === "ReferenceError") {
    const m = /^(\S+) is not defined/.exec(raw);
    hint = m ? t("「{name}」という名前の変数や関数が見つかりません（つづりのまちがいや、const / let の付け忘れがないか確認してください）。", { name: m[1] }) : t("存在しない名前を使っています。");
  } else if (name === "TypeError") {
    hint = t("値の使い方がまちがっています（存在しないものを使っていないか、配列の番号が範囲の外になっていないか確認してください）。");
  } else if (name === "RangeError") {
    hint = t("数や再帰の深さが大きすぎます。");
  }
  // 行番号（Chrome 系は "<anonymous>:行:列"。関数の頭に2行付くので引く）
  let line = null;
  const stack = err && err.stack ? String(err.stack) : "";
  const lm = /<anonymous>:(\d+):\d+/.exec(stack);
  if (lm && name !== "SyntaxError") {
    const n = parseInt(lm[1], 10) - 2;
    if (n >= 1) line = n;
  }
  return {
    kind: name === "SyntaxError" ? "syntax" : "exception",
    message: (hint ? hint + " " : "") + tail,
    line,
  };
}

// req = { kind: "sample" | "code", name, code, board（長さ36 か 64、黒 = 1・白 = -1・空き = 0。長さで盤の大きさが決まる）, turn（いま打つ人の色）, seed }
// 戻り値：{ move: [row, col], scores: [{ row, col, name, score }] | null }
export function runAI(req) {
  if (req.seed !== undefined && req.seed !== null) Math.random = mulberry32(req.seed);
  let code = req.code;
  if (req.kind === "sample") {
    code = sampleCode(req.name, sizeOfBoard(req.board));
    if (!code) throw new Error(t("そのサンプルAIは、この大きさの盤にはありません: {name}", { name: req.name }));
  }
  const chooseMove = factoryFor(code)(bestMove);
  if (typeof chooseMove !== "function") {
    throw new StudentError(t("chooseMove という関数が、見つかりません（function chooseMove(game) { ... } を書きましたか？）。"));
  }
  const { idx, scores } = playChooseMove(chooseMove, req.board, req.turn);
  const size = sizeOfBoard(req.board);
  return { move: [Math.floor(idx / size), idx % size], scores };
}

// 局面の完全読み：turn の番から最後まで、両者が最善を尽くしたときの（黒−白）の石数差。
// req = { kind: "solve", board: [36個か64個の数], turn }
export function solvePosition(req) {
  return engineFor(sizeOfBoard(req.board)).solve(Int8Array.from(req.board), req.turn);
}

export { createGame, SOLVE_MAX_EMPTIES };
