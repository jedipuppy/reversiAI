// テスト用の道具：ランダムな局面、昔（v1）のコードを読み込む仕組み。
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { createEngine } from "../assets/js/engine/engine.js";
import { mulberry32 } from "../assets/js/engine/prng.js";
import { toNested } from "../assets/js/engine/legacy.js";

export const E = createEngine(6);

// 初期局面から、ランダムに plies 手進めた局面（パスは自動）。{ board（1次元）, turn, over }
export function randomPosition(rng, plies) {
  const board = E.initialBoard();
  let turn = 1;
  for (let i = 0; i < plies; i++) {
    const moves = E.legalMoves(board, turn);
    if (moves.length === 0) break;
    E.applyMove(board, moves[Math.floor(rng() * moves.length)], turn);
    const nt = E.nextTurn(board, turn);
    if (nt.over) return { board, turn: nt.turn, over: true };
    turn = nt.turn;
  }
  return { board, turn, over: false };
}

// 空きマスが minEmpty〜maxEmpty の局面をランダムに作る
export function positionWithEmpties(rng, minEmpty, maxEmpty) {
  for (let tries = 0; tries < 1000; tries++) {
    // 初期局面は4石なので、パスがなければ「空きマス = 32 − 打った手数」
    const target = minEmpty + Math.floor(rng() * (maxEmpty - minEmpty + 1));
    const p = randomPosition(rng, 32 - target);
    const e = E.count(p.board)[2];
    if (!p.over && e >= minEmpty && e <= maxEmpty) return p;
  }
  throw new Error("could not build a position");
}

export const nested = toNested;

export function withSeed(seed, fn) {
  const orig = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

// ---- v1（Phase 0 より前の reversi-core.js）を vm に読み込む ----
function v1Source() {
  return execFileSync("git", ["-c", "safe.directory=*", "show", "v1:assets/js/reversi-core.js"], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
  }).replace(/\r/g, "");
}

function mustReplace(src, re, rep, label) {
  const out = src.replace(re, rep);
  if (out === src) throw new Error("v1 patch did not apply: " + label);
  return out;
}

// 昔のバグだけを直したv1（修正の内容は legacy.js の先頭に書いてある）
function patchV1(src) {
  // 1. 開放度をマスごとに0から数え直す
  src = mustReplace(
    src,
    /(turn_num_all = 0;\s*\n\s*if \(board\[x\]\[y\] == 0\) \{\s*\n\s*for \(let i = -1; i <= 1; i\+\+\) \{\s*\n\s*for \(let j = -1; j <= 1; j\+\+\) \{\s*\n\s*\[turn_num, openess\])/,
    "openess_all = 0;\n      $1",
    "openness reset"
  );
  // 2. 開放度の数え方：盤の外は、ただ飛ばす（y+i の書き間違いも直す）
  src = mustReplace(
    src,
    /function countOpenessEach\(board, x, y\) \{[\s\S]*?\n\}\n/,
    `function countOpenessEach(board, x, y) {
  openess = 0;
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      if (x + i < 0 || x + i > BOARDSIZE - 1 || y + j < 0 || y + j > BOARDSIZE - 1) continue;
      if (board[x + i][y + j] == 0) openess++;
    }
  }
  return openess;
}
`,
    "countOpenessEach"
  );
  // 3. 後ろにある AlphaBeta が、枝刈りのときに eval（組み込み関数）を返す
  src = mustReplace(src, /return eval;/, "return evalNum;", "AlphaBeta return eval");
  // 4. AI6：グローバルの eval を壊さず、今の評価値と比べる
  src = mustReplace(
    src,
    /eval = AlphaBeta\(([^;]*)\);\s*eval_list\.push\(eval\);\s*if \(min_eval < evalNum\) \{\s*min_eval = evalNum;\s*\}/,
    "const ev6 = AlphaBeta($1); eval_list.push(ev6); if (min_eval < ev6) { min_eval = ev6; }",
    "AI6 eval"
  );
  // 5. AI3 の評価表の5行目の書き間違い（意図した修正。samples.js の先頭を参照）
  src = mustReplace(src, /\[-20, 1, 2, 2, 1, -50\]/, "[-20, -50, 2, 2, -50, -20]", "AI3 table row");
  return src;
}

// patched=true: バグだけ直したv1、false: 昔のまま
export function loadV1({ patched }) {
  let src = v1Source();
  if (patched) src = patchV1(src);
  const holder = { rand: Math.random };
  const sandbox = {
    console: { log() {}, time() {}, timeEnd() {} },
    window: {},
    document: {},
    __rand: () => holder.rand(),
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(src, ctx, { filename: "reversi-core.v1.js" });
  vm.runInContext("Math.random = () => __rand();", ctx);
  return {
    // 関数の式（例 "MovelistFunc"）を、JSONにできる引数で呼ぶ。返り値もJSONを通して返る。
    call(expr, ...args) {
      sandbox.__a = JSON.stringify(args);
      const s = vm.runInContext(`JSON.stringify((${expr})(...JSON.parse(__a)))`, ctx);
      return s === undefined ? undefined : JSON.parse(s);
    },
    seed(seed) {
      holder.rand = mulberry32(seed);
    },
  };
}
