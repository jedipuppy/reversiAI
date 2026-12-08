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
//   game.board     6×6（または 8×8）の配列。game.board[row][col]。左上が A1（row=0, col=0）
//   game.size      盤の1辺のマス数（6 か 8）
//   game.moves     打てる手の一覧。それぞれ { row, col, name, flips（返せる石の数）, openness（開放度）,
//                  theirMoves（その手を打ったあと、相手が打てる手の数）, stable（その手を打ったあとの、自分の確定石の数）, score }
//                  theirMoves は game.after(move).moves.length と、stable は game.after(move).theirStable と、同じ値
//                  ほかに、theirCorners（その手のあと、相手が打てる角の数）、frontier（その手のあとの、自分の外側の石の数）、
//                  region（打つ場所を含む、空きマスのかたまりの大きさ）、oddRegion（そのかたまりが奇数なら 1、偶数なら 0）
//   game.empties   空きマスの数
//   game.score     いまの石の差（自分の石 − 相手の石）
//   game.over      どちらも打てなくなったか（終局）
//   game.theirMoveCount  相手が（いま相手の番だったら）打てる手の数。「game.moves.length − game.theirMoveCount」は、盤の評価に使える
//   game.myStable  自分の確定石（もう裏返されない石）の数。game.theirStable は、相手の確定石の数。
//                  数え漏れはあるが、確定石でない石を、数えることはない（角、角から続く辺の石、盤が埋まったときの全部の石など）
//   game.myFrontier  自分の外側の石（まわり8マスのどこかに、空きマスがある石）の数。game.theirFrontier は、相手の外側の石の数
//   game.after(move)  その手を打ったあとの局面。「相手の番」で、相手から見た局面になる
//   game.pass()    打てる手がないときの、パス。「相手の番」の局面になる
//   game.solve()   最後まで読み切ったときの、石の差（自分の石 − 相手の石）。パスも考える。空きが少ないときだけ使える
//
// 内部は、1次元の盤（Int8Array）で計算している。game.board（2次元）は、使われたときだけ作る。
import { engineFor, sizeOfBoard } from "./engine.js";
import { t } from "../i18n.js";

// game.solve() を使える空きマスの数の上限（これより多いと、遅い端末で、1手の制限時間に間に合わない。bench.html の測定が目安）。盤の大きさごと。
// 8×8 は 13：完全読みを速くしたので、12 から増やした。開発用PCで、ランダムな局面 300 個の最悪は、空き 13 で約 0.06 秒、空き 14 で約 0.20 秒（6×6 の空き 13 は約 0.10 秒）。
// 授業用の端末が 10 倍遅くても、1手の制限時間（3秒）に、6×6 と同じくらいの余裕を残すため。測り直したら、ここを変える。
// Lv.6（めいじん）の読み切りは、手を打ったあとの局面を solve するので、この数より1つ大きい空き（8×8 は 14）まで、使える。
export const SOLVE_MAX_BY_SIZE = { 6: 13, 8: 13 };
export const SOLVE_MAX_EMPTIES = SOLVE_MAX_BY_SIZE[6]; // 6×6 の上限（昔からの名前）

// 生徒に見せるエラー（kind は、画面での分類用）
export class StudentError extends Error {
  constructor(message) {
    super(message);
    this.name = "StudentError";
  }
}

const nameOf = (idx, size) => String.fromCharCode(65 + (idx % size)) + (Math.floor(idx / size) + 1);

// 打てる手 { row, col, name, flips, openness, score }。name と openness は、使われたときに計算する
// （先読みの探索では、局面ごとに何千回も手の一覧を作るので、使わない値は計算しない）。
// どの局面の手かは、見えない印（OWNER）に持たせる。
const OWNER = Symbol("game");
// 使われたときに計算して、覚えておく値の置き場（Symbol なので、Object.keys や JSON.stringify には出ない。手を作るときの仕事は、増やさない）
const NEXT = Symbol("next");
const THEIR = Symbol("theirMoves");
const STABLE = Symbol("stable");
const CORNERS = Symbol("theirCorners");
const REGION = Symbol("region");
const FRONTIER = Symbol("frontier");
class Move {
  constructor(game, idx, flips) {
    const size = game._size;
    this.row = Math.floor(idx / size);
    this.col = idx % size;
    this.flips = flips;
    this.score = undefined;
    this[OWNER] = game;
  }
  get name() {
    const size = this[OWNER]._size;
    return nameOf(this.row * size + this.col, size);
  }
  get openness() {
    const g = this[OWNER];
    return g._E.flipsAndOpenness(g._abs, this.row * g._size + this.col, g._side)[1];
  }
  // その手を打ったあとの盤（絶対の盤）。theirMoves と stable が、同じ盤を使えるように、1度だけ作る
  _next() {
    if (!this[NEXT]) {
      const g = this[OWNER];
      const next = g._abs.slice();
      g._E.applyMove(next, this.row * g._size + this.col, g._side);
      this[NEXT] = next;
    }
    return this[NEXT];
  }
  // その手を打ったあと、相手が打てる手の数（少ないほど、相手は困る）
  get theirMoves() {
    if (this[THEIR] === undefined) {
      const g = this[OWNER];
      const next = this._next();
      let k = 0;
      for (let idx = 0; idx < next.length; idx++) if (g._E.canMove(next, idx, -g._side)) k++;
      this[THEIR] = k;
    }
    return this[THEIR];
  }
  // その手を打ったあとの、自分の確定石（もう裏返されない石）の数
  get stable() {
    if (this[STABLE] === undefined) {
      const g = this[OWNER];
      const [b, w] = g._E.stableCounts(this._next());
      this[STABLE] = g._side === 1 ? b : w;
    }
    return this[STABLE];
  }
  // その手を打ったあと、相手が打てる角の数（0〜4。角を取らせたくないときに使う）
  get theirCorners() {
    if (this[CORNERS] === undefined) {
      const g = this[OWNER];
      const next = this._next();
      const last = g._size - 1;
      let k = 0;
      for (const [r, c] of [[0, 0], [0, last], [last, 0], [last, last]]) if (g._E.canMove(next, r * g._size + c, -g._side)) k++;
      this[CORNERS] = k;
    }
    return this[CORNERS];
  }
  // この手を打つ場所を含む、空きマスのかたまり（ななめにもつながる空きマスの集まり）の、空きマスの数（打つ前）
  get region() {
    if (this[REGION] === undefined) {
      const g = this[OWNER];
      this[REGION] = g._E.emptyRegionSize(g._abs, this.row * g._size + this.col);
    }
    return this[REGION];
  }
  // そのかたまりの空きマスの数が、奇数なら 1、偶数なら 0（奇数のかたまりに打つと、そのかたまりの最後の1手を、自分が打ちやすい）
  get oddRegion() {
    return this.region % 2;
  }
  // その手を打ったあとの、自分の外側の石（まわり8マスに空きマスがある石）の数（少ないほど、相手に打つ場所をあげない）
  get frontier() {
    if (this[FRONTIER] === undefined) {
      const g = this[OWNER];
      const [b, w] = g._E.frontierCounts(this._next());
      this[FRONTIER] = g._side === 1 ? b : w;
    }
    return this[FRONTIER];
  }
}

function moveIndex(move, where, size) {
  if (!move || typeof move !== "object" || !Number.isInteger(move.row) || !Number.isInteger(move.col) || move.row < 0 || move.row >= size || move.col < 0 || move.col >= size) {
    throw new StudentError(t("{where}：手は、game.moves の中の1つを渡してください（row と col が、0〜{max} の整数の手です）。", { where, max: size - 1 }));
  }
  return move.row * size + move.col;
}

export class Game {
  constructor(abs, side, size = sizeOfBoard(abs)) {
    this._abs = abs; // 絶対の盤（黒 = 1、白 = -1）。書きかえない
    this._size = size; // 盤の1辺（6 か 8）
    this._E = engineFor(size);
    this._side = side; // いま打つ人の色
    this._moves = null;
    this._board = null;
    this._counts = null;
    this._stables = null;
    this._frontiers = null;
  }

  get size() {
    return this._size;
  }

  get board() {
    if (!this._board) {
      const SIZE = this._size;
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
      const E = this._E;
      for (let idx = 0; idx < abs.length; idx++) {
        if (abs[idx] !== 0) continue;
        const flips = E.flipsAt(abs, idx, this._side);
        if (flips > 0) moves.push(new Move(this, idx, flips));
      }
      this._moves = moves;
    }
    return this._moves;
  }

  _count() {
    if (!this._counts) this._counts = this._E.count(this._abs);
    return this._counts;
  }
  // 相手が打てる手の数（いま相手の番だったら）。評価の材料に使う。
  get theirMoveCount() {
    let k = 0;
    const E = this._E;
    for (let idx = 0; idx < this._abs.length; idx++) if (E.canMove(this._abs, idx, -this._side)) k++;
    return k;
  }
  get empties() {
    return this._count()[2];
  }
  _stableCounts() {
    if (!this._stables) this._stables = this._E.stableCounts(this._abs);
    return this._stables;
  }
  // 自分の確定石の数（もう裏返されない石。数え漏れはあるが、確定石でない石を数えることはない）
  get myStable() {
    const [b, w] = this._stableCounts();
    return this._side === 1 ? b : w;
  }
  // 相手の確定石の数
  get theirStable() {
    const [b, w] = this._stableCounts();
    return this._side === 1 ? w : b;
  }
  _frontierCounts() {
    if (!this._frontiers) this._frontiers = this._E.frontierCounts(this._abs);
    return this._frontiers;
  }
  // 自分の外側の石（まわり8マスに空きマスがある石）の数。game.theirFrontier は、相手の外側の石の数
  get myFrontier() {
    const [b, w] = this._frontierCounts();
    return this._side === 1 ? b : w;
  }
  get theirFrontier() {
    const [b, w] = this._frontierCounts();
    return this._side === 1 ? w : b;
  }
  get score() {
    const [b, w] = this._count();
    return (b - w) * this._side;
  }
  get over() {
    return this.moves.length === 0 && !this._E.hasMove(this._abs, -this._side);
  }

  after(move) {
    const owner = move && move[OWNER];
    if (owner && owner !== this) {
      throw new StudentError(t("game.after に、別の局面の手を渡しています（game.after には、その game の game.moves の手を渡してください）。"));
    }
    const idx = moveIndex(move, "game.after", this._size);
    if (this._E.flipsAt(this._abs, idx, this._side) === 0) throw new StudentError(t("game.after：{name} には、打てません。", { name: nameOf(idx, this._size) }));
    const next = this._abs.slice();
    this._E.applyMove(next, idx, this._side);
    return new Game(next, -this._side, this._size);
  }

  pass() {
    if (this._E.hasMove(this._abs, this._side)) throw new StudentError(t("game.pass：打てる手があるので、パスはできません。"));
    return new Game(this._abs, -this._side, this._size);
  }

  solve() {
    const max = SOLVE_MAX_BY_SIZE[this._size];
    if (this.empties > max) {
      throw new StudentError(t("game.solve は、空きマスが {max} 個以下のときだけ使えます（いまは {now} 個。if (game.empties <= {safe}) のように、使う場面を決めましょう）。", { max, now: this.empties, safe: max - 1 }));
    }
    return this._side * this._E.solve(this._abs.slice(), this._side);
  }
}

// flat: 絶対の盤（長さ36 か 64、黒 = 1、白 = -1）、turn: いま打つ人の色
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
    throw new StudentError(t("bestMove に、手が1つも渡されていません（bestMove(game.moves) のように、game.moves を渡してください）。"));
  }
  const scores = moves.map((m) => {
    if (!m || typeof m !== "object") throw new StudentError(t("bestMove：手の一覧に、手ではないものが入っています。"));
    if (typeof m.score !== "number" || Number.isNaN(m.score)) {
      throw new StudentError(t("{name} の score が、数になっていません（{score}）。すべての手に、move.score = 数 とつけましたか？", { name: m.name || t("ある手"), score: String(m.score) }));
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
    throw new StudentError(t("chooseMove が、手を返していません（最後に return bestMove(game.moves); を書きましたか？）。"));
  }
  const idx = moveIndex(out, t("chooseMove の返した手"), game._size);
  const owner = out[OWNER];
  if (owner && owner !== game) {
    throw new StudentError(t("chooseMove が、別の局面（game.after で作った局面）の手を返しています。いまの game.moves の手を返してください。"));
  }
  if (game._E.flipsAt(game._abs, idx, turn) === 0) {
    throw new StudentError(t("chooseMove が返した {name} には、打てません（打てる場所は game.moves の中にあります）。", { name: nameOf(idx, game._size) }));
  }
  const scores = [];
  if (game._moves) {
    for (const m of game._moves) if (typeof m.score === "number" && Number.isFinite(m.score)) scores.push({ row: m.row, col: m.col, name: m.name, score: m.score });
  }
  return { idx, scores: scores.length === game._moves?.length ? scores : null };
}
