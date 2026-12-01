// AIを1手分動かす共通の部分（Worker の中でも、テストでも使う）。
//
// 生徒のコードは new Function で関数の本体にして動かす（strict モード。つづりのまちがいで、変数が勝手にできないように）。
// コードの中で、function chooseMove(game) { ... } を書く。道具は、game と bestMove（engine/student-api.js を参照）。
//
// 1手ごとに、コードの最初から（外側の const や let も含めて）動かし直す。
// 前の手の変数が残らないので、同じ種（シード）なら、いつも同じ手になる。
import { StudentError, bestMove, playChooseMove, createGame, SOLVE_MAX_EMPTIES } from "./engine/student-api.js";
import { createEngine } from "./engine/engine.js";
import { SAMPLE_CODE } from "./engine/samples.js";
import { mulberry32 } from "./engine/prng.js";
import { findFullWidth } from "./lesson/code-parse.js";

const E = createEngine(6);
const factories = new Map();

// 古い書き方（return_arr、MovelistFunc など）のコードかどうか
export const OLD_STYLE = /\breturn_arr\b|\bMovelistFunc\b|\bputStone\b|\bCountStone(All)?\b|\bEvalBoard\b|\bMinMax\b|\bAlphaBeta\b/;

// コードから、「chooseMove を作る関数」を作る（同じコードは、作り直さない）
function factoryFor(code) {
  let make = factories.get(code);
  if (!make) {
    if (OLD_STYLE.test(code) && !/function\s+chooseMove\b/.test(code)) {
      throw new StudentError("古い書き方のコードです（return_arr や MovelistFunc などを使っています）。新しい書き方に変わりました。「ひな形に戻す」を押して、新しいひな形から、書き直してください。");
    }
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
  let tail = `（${name}: ${raw}）`;
  if (name === "StudentError") {
    hint = raw;
    tail = "";
  } else if (name === "SyntaxError") {
    hint = "文法のまちがいがあります（カンマ・かっこ・引用符の閉じ忘れ、全角の文字や数字が入っていないか確認してください）。";
    // 全角の文字（数字・記号）が原因のことが多いので、見つかったら、その行を教える
    const fw = typeof code === "string" ? findFullWidth(code) : null;
    if (fw) hint = `${fw.line}行目に、全角の「${fw.char}」があります。半角に直してください。` + hint;
  } else if (name === "ReferenceError") {
    const m = /^(\S+) is not defined/.exec(raw);
    hint = m ? `「${m[1]}」という名前の変数や関数が見つかりません（つづりのまちがいや、const / let の付け忘れがないか確認してください）。` : "存在しない名前を使っています。";
  } else if (name === "TypeError") {
    hint = "値の使い方がまちがっています（存在しないものを使っていないか、配列の番号が範囲の外になっていないか確認してください）。";
  } else if (name === "RangeError") {
    hint = "数や再帰の深さが大きすぎます。";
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

// req = { kind: "sample" | "code", name, code, board（長さ36、黒 = 1・白 = -1・空き = 0）, turn（いま打つ人の色）, seed }
// 戻り値：{ move: [row, col], scores: [{ row, col, name, score }] | null }
export function runAI(req) {
  if (req.seed !== undefined && req.seed !== null) Math.random = mulberry32(req.seed);
  let code = req.code;
  if (req.kind === "sample") {
    code = SAMPLE_CODE[req.name];
    if (!code) throw new Error("そのサンプルAIはありません: " + req.name);
  }
  const chooseMove = factoryFor(code)(bestMove);
  if (typeof chooseMove !== "function") {
    throw new StudentError("chooseMove という関数が、見つかりません（function chooseMove(game) { ... } を書きましたか？）。");
  }
  const { idx, scores } = playChooseMove(chooseMove, req.board, req.turn);
  return { move: [Math.floor(idx / 6), idx % 6], scores };
}

// 局面の完全読み：turn の番から最後まで、両者が最善を尽くしたときの（黒−白）の石数差。
// req = { kind: "solve", board: [36個の数], turn }
export function solvePosition(req) {
  return E.solve(Int8Array.from(req.board), req.turn);
}

export { createGame, SOLVE_MAX_EMPTIES };
