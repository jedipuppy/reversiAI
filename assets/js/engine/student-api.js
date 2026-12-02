// 生徒のコードが使う道具：局面（game）と、手の選び方（bestMove）。
//
// 生徒のコードは、こう書く：
//   function chooseMove(game) {
//     for (const move of game.moves) move.score = ...;   // 打てる手のそれぞれに、点数をつける
//     return bestMove(game.moves);                        // いちばん点数の高い手（同点ならランダム）
//   }
//
// 局面（game）は、いつも「いま打つ人（自分）」から見る：盤の上で、自分の石 = 1、相手の石 = -1、空き = 0。
// なので、黒か白かで、コードを分ける必要はない。
//   game.board     6×6 の配列。game.board[row][col]。左上が A1（row=0, col=0）
//   game.moves     打てる手の一覧。それぞれ { row, col, name, flips（返せる石の数）, openness（開放度）, score }
//   game.empties   空きマスの数
//   game.score     いまの石の差（自分の石 − 相手の石）
//   game.over      どちらも打てなくなったか（終局）
//   game.theirMoveCount  相手が（いま相手の番だったら）打てる手の数。「game.moves.length − game.theirMoveCount」は、盤の評価に使える
//   game.after(move)  その手を打ったあとの局面。「相手の番」で、相手から見た局面になる
//   game.pass()    打てる手がないときの、パス。「相手の番」の局面になる
//   game.solve()   最後まで読み切ったときの、石の差（自分の石 − 相手の石）。パスも考える。空きが少ないときだけ使える
//
// 内部は、1次元の盤（Int8Array）で計算している。game.board（2次元）は、使われたときだけ作る。
import { createEngine } from "./engine.js";

const E = createEngine(6);
const SIZE = 6;
export const SOLVE_MAX_EMPTIES = 13; // game.solve() を使える空きマスの数の上限（これより多いと、遅い端末で、1手の制限時間に間に合わない。bench.html の測定が目安）

// 生徒に見せるエラー（kind は、画面での分類用）
export class StudentError extends Error {
  constructor(message) {
    super(message);
    this.name = "StudentError";
  }
}

const nameOf = (idx) => String.fromCharCode(65 + (idx % SIZE)) + (Math.floor(idx / SIZE) + 1);

// 打てる手 { row, col, name, flips, openness, score }。name と openness は、使われたときに計算する
// （先読みの探索では、局面ごとに何千回も手の一覧を作るので、使わない値は計算しない）。
// どの局面の手かは、見えない印（OWNER）に持たせる。
const OWNER = Symbol("game");
class Move {
  constructor(game, idx, flips) {
    this.row = Math.floor(idx / SIZE);
    this.col = idx % SIZE;
    this.flips = flips;
    this.score = undefined;
    this[OWNER] = game;
  }
  get name() {
    return nameOf(this.row * SIZE + this.col);
  }
  get openness() {
    return E.flipsAndOpenness(this[OWNER]._abs, this.row * SIZE + this.col, this[OWNER]._side)[1];
  }
}

function moveIndex(move, where) {
  if (!move || typeof move !== "object" || !Number.isInteger(move.row) || !Number.isInteger(move.col) || move.row < 0 || move.row >= SIZE || move.col < 0 || move.col >= SIZE) {
    throw new StudentError(`${where}：手は、game.moves の中の1つを渡してください（row と col が、0〜5 の整数の手です）。`);
  }
  return move.row * SIZE + move.col;
}

export class Game {
  constructor(abs, side) {
    this._abs = abs; // 絶対の盤（黒 = 1、白 = -1）。書きかえない
    this._side = side; // いま打つ人の色
    this._moves = null;
    this._board = null;
    this._counts = null;
  }

  get board() {
    if (!this._board) {
      const rows = [];
      for (let r = 0; r < SIZE; r++) {
        const row = [];
        for (let c = 0; c < SIZE; c++) { const v = this._abs[r * SIZE + c]; row.push(v === 0 ? 0 : v * this._side); }
        rows.push(row);
      }
      this._board = rows;
    }
    return this._board;
  }

  get moves() {
    if (!this._moves) {
      const moves = [];
      const abs = this._abs;
      for (let idx = 0; idx < 36; idx++) {
        if (abs[idx] !== 0) continue;
        const flips = E.flipsAt(abs, idx, this._side);
        if (flips > 0) moves.push(new Move(this, idx, flips));
      }
      this._moves = moves;
    }
    return this._moves;
  }

  _count() {
    if (!this._counts) this._counts = E.count(this._abs);
    return this._counts;
  }
  // 相手が打てる手の数（いま相手の番だったら）。評価の材料に使う。
  get theirMoveCount() {
    let k = 0;
    for (let idx = 0; idx < 36; idx++) if (E.canMove(this._abs, idx, -this._side)) k++;
    return k;
  }
  get empties() {
    return this._count()[2];
  }
  get score() {
    const [b, w] = this._count();
    return (b - w) * this._side;
  }
  get over() {
    return this.moves.length === 0 && !E.hasMove(this._abs, -this._side);
  }

  after(move) {
    const owner = move && move[OWNER];
    if (owner && owner !== this) {
      throw new StudentError("game.after に、別の局面の手を渡しています（game.after には、その game の game.moves の手を渡してください）。");
    }
    const idx = moveIndex(move, "game.after");
    if (E.flipsAt(this._abs, idx, this._side) === 0) throw new StudentError(`game.after：${nameOf(idx)} には、打てません。`);
    const next = this._abs.slice();
    E.applyMove(next, idx, this._side);
    return new Game(next, -this._side);
  }

  pass() {
    if (E.hasMove(this._abs, this._side)) throw new StudentError("game.pass：打てる手があるので、パスはできません。");
    return new Game(this._abs, -this._side);
  }

  solve() {
    if (this.empties > SOLVE_MAX_EMPTIES) {
      throw new StudentError(`game.solve は、空きマスが ${SOLVE_MAX_EMPTIES} 個以下のときだけ使えます（いまは ${this.empties} 個。if (game.empties <= 12) のように、使う場面を決めましょう）。`);
    }
    return this._side * E.solve(this._abs.slice(), this._side);
  }
}

// flat: 絶対の盤（長さ36、黒 = 1、白 = -1）、turn: いま打つ人の色
export function createGame(flat, turn) {
  return new Game(Int8Array.from(flat), turn);
}

// 点数の並びから、最大の番号を選ぶ。同点が複数あるときは、rand() で選ぶ（1つだけなら、rand は使わない）。
// bestMove と、機械学習（ml/table-ai.js）の選び方が、同じものを使うための、共通の部品。
export function pickBestIndex(scores, rand) {
  let best = -Infinity;
  let ties = [];
  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    if (s > best) {
      best = s;
      ties = [i];
    } else if (s === best) {
      ties.push(i);
    }
  }
  if (ties.length === 0) return -1;
  return ties.length === 1 ? ties[0] : ties[Math.floor(rand() * ties.length)];
}

// 生徒のコードに渡す：score がいちばん高い手（同点は、Math.random で選ぶ）
export function bestMove(moves) {
  if (!Array.isArray(moves) || moves.length === 0) {
    throw new StudentError("bestMove に、手が1つも渡されていません（bestMove(game.moves) のように、game.moves を渡してください）。");
  }
  const scores = moves.map((m) => {
    if (!m || typeof m !== "object") throw new StudentError("bestMove：手の一覧に、手ではないものが入っています。");
    if (typeof m.score !== "number" || Number.isNaN(m.score)) {
      throw new StudentError(`${m.name || "ある手"} の score が、数になっていません（${String(m.score)}）。すべての手に、move.score = 数 とつけましたか？`);
    }
    return m.score;
  });
  return moves[pickBestIndex(scores, Math.random)];
}

// 1手分：chooseMove(game) を呼んで、返された手を確かめる。
//   戻り値：{ idx（マス番号）, scores: [{ row, col, name, score }]（score がついた手だけ。解析の表示用）}
export function playChooseMove(fn, flat, turn) {
  const game = createGame(flat, turn);
  const out = fn(game);
  if (out === undefined || out === null) {
    throw new StudentError("chooseMove が、手を返していません（最後に return bestMove(game.moves); を書きましたか？）。");
  }
  const idx = moveIndex(out, "chooseMove の返した手");
  const owner = out[OWNER];
  if (owner && owner !== game) {
    throw new StudentError("chooseMove が、別の局面（game.after で作った局面）の手を返しています。いまの game.moves の手を返してください。");
  }
  if (E.flipsAt(game._abs, idx, turn) === 0) {
    throw new StudentError(`chooseMove が返した ${nameOf(idx)} には、打てません（打てる場所は game.moves の中にあります）。`);
  }
  const scores = [];
  if (game._moves) {
    for (const m of game._moves) if (typeof m.score === "number" && Number.isFinite(m.score)) scores.push({ row: m.row, col: m.col, name: m.name, score: m.score });
  }
  return { idx, scores: scores.length === game._moves?.length ? scores : null };
}
