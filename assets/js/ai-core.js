// AIを1手分動かす共通の部分（Worker の中でも、テストでも使う）。
//
// 生徒のコードは new Function で関数にして動かす。Function コンストラクタで作った関数は、
// モジュールの中から呼んでも strict モードにならないので、昔と同じ書き方（var を付けない変数など）が使える。
import { installLegacy, E } from "./engine/legacy.js";
import { SAMPLES } from "./engine/samples.js";
import { mulberry32 } from "./engine/prng.js";
import { findFullWidth } from "./lesson/code-parse.js";

installLegacy(globalThis);

const compiled = new Map();

// 生徒のコードを関数 (board, turn) => 結果 にする。
//   - コードの先頭の行が、関数の本体の先頭の行になる（行番号を合わせるため）。
//   - コードは { } の中に入れる。コードの一番外側の let / const は、昔の eval の時と同じようにこの中だけで有効になる。
//   - 最後に代入された return_arr を返す。コードの中で直接 return した場合は、その値を返す。
function compile(code) {
  let fn = compiled.get(code);
  if (!fn) {
    fn = new Function("board", "turn", "var return_arr;{" + code + "\n}\n;return return_arr;");
    if (compiled.size > 20) compiled.clear();
    compiled.set(code, fn);
  }
  return fn;
}

// エラーを、生徒に見せるための形にする。{ kind, message, line }
export function describeError(err, code) {
  const name = err && err.name ? err.name : "Error";
  const raw = err && err.message ? String(err.message) : String(err);
  let hint = "";
  if (name === "SyntaxError") {
    hint = "文法のまちがいがあります（カンマ・かっこ・引用符の閉じ忘れ、全角の文字や数字が入っていないか確認してください）。";
    // 全角の文字（数字・記号）が原因のことが多いので、見つかったら、その行を教える
    const fw = typeof code === "string" ? findFullWidth(code) : null;
    if (fw) hint = `${fw.line}行目に、全角の「${fw.char}」があります。半角に直してください。` + hint;
  } else if (name === "ReferenceError") {
    const m = /^(\S+) is not defined/.exec(raw);
    hint = m ? `「${m[1]}」という名前の変数や関数が見つかりません（つづりのまちがいや、let の付け忘れがないか確認してください）。` : "存在しない名前を使っています。";
  } else if (name === "TypeError") {
    hint = "値の使い方がまちがっています（配列の番号が範囲の外になっていないか確認してください）。";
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
    message: (hint ? hint + " " : "") + `（${name}: ${raw}）`,
    line,
  };
}

// 結果を、structured clone できる単純な形にそろえる。{ move: [x, y] | null, evals: [数, ...] | null }
function normalize(out) {
  let move = null;
  let evals = null;
  if (Array.isArray(out)) {
    const m = out[0];
    if (Array.isArray(m) && m.length >= 2 && Number.isInteger(m[0]) && Number.isInteger(m[1])) move = [m[0], m[1]];
    if (Array.isArray(out[1])) evals = out[1].map((v) => (typeof v === "number" ? v : Number(v)));
  }
  return { move, evals };
}

// req = { kind: "sample" | "code", name, code, board（2次元配列）, turn, seed }
export function runAI(req) {
  if (req.seed !== undefined && req.seed !== null) Math.random = mulberry32(req.seed);
  let fn;
  if (req.kind === "sample") {
    fn = SAMPLES[req.name];
    if (!fn) throw new Error("そのサンプルAIはありません: " + req.name);
  } else {
    fn = compile(req.code);
  }
  return normalize(fn(req.board, req.turn));
}

// 局面の完全読み：turn の番から最後まで、両者が最善を尽くしたときの（黒−白）の石数差。
// req = { kind: "solve", board: [36個の数], turn }
export function solvePosition(req) {
  return E.solve(Int8Array.from(req.board), req.turn);
}
