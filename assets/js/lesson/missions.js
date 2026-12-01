// ミッション：授業の流れ（評価表 → 係数・開放度 → 終盤の読み切り → 先読み）を、画面の上の「ステージ」にする。
// 各ミッションは、サンプルAIと、先手・後手を入れ替えて 40局（同じ開局を、先後入れ替えて使う）戦い、
// 得点の割合（勝ち1、引き分け0.5）がしきい値以上なら、クリア。
//
// このファイルは、画面に依存しない部分：ミッションの定義、勝敗の集計、進み具合の保存、実行。
// 実行は、大会（tournament/runner.js）と同じ審判を使う。生徒のコードは、Worker の中でだけ動かす（makePlayer を渡してもらう）。
//
// しきい値は、tools/missions-calibrate.mjs で測って決めた（ひな形は不合格、模範解答は十分な余裕をもって合格）。
// tests/missions.test.mjs が、そのことを毎回確かめる。同じ種・同じコードなら、同じ結果になる（時間切れを起こさない場合）。
import { runTournament } from "../tournament/runner.js";
import { outcomeOf } from "../tournament/standings.js";

export const MISSION_GAMES = 40;
export const MISSION_STORAGE_KEY = "kaduo.reversiAI.v1.missions";

// ---- 答えのコード（どうしても分からないとき用。tests/missions.test.mjs で、合格することを確かめている） ----
const TABLE = `[
    [100, -20, 4, 4, -20, 100],
    [-20, -50, 2, 2, -50, -20],
    [4, 2, 0, 0, 2, 4],
    [4, 2, 0, 0, 2, 4],
    [-20, -50, 2, 2, -50, -20],
    [100, -20, 4, 4, -20, 100]
]`;

// ミッション3：評価表 ＋ 終盤（空きが12個以下）は最後まで読み切る
export const CODE_ENDGAME = `//調整する項目
let Factor_NumOfDiscs = 0;
let eval_board = ${TABLE};

//空きマスの数
let numSpace = CountStone(board)[2];
//置ける場所のリスト
let movelist = MovelistFunc(board.copy(), turn);
let eval_list = [];
for (let i = 0; i < movelist.length; i++) {
    if (numSpace <= 12) {
        //終盤：打ったあと、最後まで読み切って、最終的な石の差（黒−白）を評価値にする
        let [nextBoard, nextTurn] = putStone(board.copy(), turn, movelist[i][0], movelist[i][1]);
        eval_list.push(CountStoneAll(nextBoard.copy(), nextTurn, 0));
    } else {
        //序盤・中盤：評価表と、返す石の数
        eval_list.push(eval_board[movelist[i][0]][movelist[i][1]] + Factor_NumOfDiscs * movelist[i][2] + Math.random() * 0.1);
    }
}
let best_move_index;
if (numSpace <= 12 && turn == -1) {
    best_move_index = eval_list.indexOf(Math.min.apply(null, eval_list)); //白は、石の差（黒−白）が小さいほうがいい
} else {
    best_move_index = eval_list.indexOf(Math.max.apply(null, eval_list));
}
return_arr = [[movelist[best_move_index][0], movelist[best_move_index][1]], eval_list];
`;

// ミッション4・5：先読み（MinMax）＋ 終盤の読み切り
export const CODE_LOOKAHEAD = `//先読みするAI
let numSpace = CountStone(board)[2];
let movelist = MovelistFunc(board.copy(), turn);
let eval_list = [];
for (let i = 0; i < movelist.length; i++) {
    let [nextBoard, nextTurn] = putStone(board.copy(), turn, movelist[i][0], movelist[i][1]);
    if (numSpace <= 12) {
        //終盤：最後まで読み切る
        eval_list.push(CountStoneAll(nextBoard.copy(), nextTurn, 0));
    } else {
        //序盤・中盤：3手先まで読んだ評価値 ＋ その場所の評価表の点
        eval_list.push(MinMax(nextBoard.copy(), turn, nextTurn, 3) + EvalBoard(movelist[i][0], movelist[i][1], turn, turn, board.copy()));
    }
}
let best_move_index;
if (numSpace <= 12 && turn == -1) {
    best_move_index = eval_list.indexOf(Math.min.apply(null, eval_list));
} else {
    best_move_index = eval_list.indexOf(Math.max.apply(null, eval_list));
}
return_arr = [[movelist[best_move_index][0], movelist[best_move_index][1]], eval_list];
`;

// ---- ミッションの定義 ----
// opponent: サンプルAIの名前、pass: 得点の割合のしきい値、seed: 対局の種（同じコードなら同じ結果）
export const MISSIONS = [
  {
    id: "m1", no: 1, opponent: "AI1", pass: 0.65, seed: 2631,
    title: "角を取る評価表をつくる",
    goal: "AIサンプル1 に勝ち越す",
    story: "ひな形のAIは、全部のマスが同じ1点。「返す石が多い手」だけを選ぶ、AIサンプル1と同じAIです。マスごとに、点数を変えてみましょう。",
    hints: [
      "評価盤エディタで、四すみ（A1・F1・A6・F6）の点数を、大きくしてみよう。隅の石は、あとから裏返されません。",
      "隅のとなり（B1・A2・B2 など）は、相手に隅を取られやすいので、低い（マイナスの）点数にしてみよう。",
      "「返す石の数の係数」を 0 にすると、点数だけで選ぶようになります。",
    ],
  },
  {
    id: "m2", no: 2, opponent: "AI2", pass: 0.5, seed: 2632,
    title: "もっと考えて勝ち越す",
    goal: "AIサンプル2 と、互角以上に戦う",
    story: "AIサンプル2は、隅や辺の価値を知っています。評価表の点数と、返す石の数の係数、そして開放度（相手に打つ場所をあげない工夫）を、組み合わせて、互角以上を目指そう。",
    hints: [
      "「解析」ボタンで、いまの局面で、自分のAIが、どの手を何点と考えているかを見てみよう。変な手を選んでいたら、その場所の点数を直そう。",
      "「研究室」では、機械が評価表を調整してくれます。できたAIを「エディタで開く」で、ここに持ってこられます。",
      "それでも勝てないときは、「使い方」の「より複雑なAIをつくる」の段階1（開放度を使う）を、試してみよう。",
    ],
  },
  {
    id: "m3", no: 3, opponent: "AI3", pass: 0.6, seed: 2613,
    title: "終盤は、最後まで読み切る",
    goal: "AIサンプル3 に勝ち越す",
    story: "盤面の空きが少なくなったら、「最後に、石が何個差で勝つか」まで、全部の手を試せます。終盤だけ、評価表をやめて、読み切ってみましょう。",
    hints: [
      "空きマスの数は CountStone(board)[2] で分かります。これが 12 以下のときだけ、別のやり方にします（if 文）。",
      "打ったあとの局面は putStone(board.copy(), turn, x, y) で作れます。最後まで読んだ石の差（黒−白）は CountStoneAll(盤面, 次の手番, 0) で分かります。",
      "白番のときは、石の差（黒−白）が小さいほうが、白に有利です。Math.max ではなく Math.min で選びます。",
    ],
    code: { label: "終盤を読み切るコード", text: CODE_ENDGAME },
  },
  {
    id: "m4", no: 4, opponent: "AI4", pass: 0.6, seed: 2614,
    title: "先を読んで、読み切りにも勝つ",
    goal: "AIサンプル4 に勝ち越す",
    story: "AIサンプル4は、終盤を読み切ります。それでも勝つには、序盤・中盤も、先を読む必要があります。",
    hints: [
      "MinMax(盤面, 自分の手番, 次の手番, 深さ) は、何手か先まで読んだ評価値を返します。深さ 2〜3 から試そう。",
      "先を読むと、時間がかかります。深さを大きくしすぎて、1手の制限時間（3秒）を超えると、その手は反則になり、3回で失格です。",
      "読み切りを始める空きマスの数を、12 より大きくしすぎると、遅くなります。",
    ],
    code: { label: "先読み＋終盤の読み切りのコード", text: CODE_LOOKAHEAD },
  },
  {
    id: "m5", no: 5, opponent: "AI5", pass: 0.5, seed: 2615,
    title: "チャレンジ：先読みの達人に挑む",
    goal: "AIサンプル5 と、互角以上に戦う",
    story: "AIサンプル5は、3手先まで読んで、終盤は読み切ります。同じ作戦では、互角が精一杯です。ほかの工夫（評価表の調整、開放度、読みの深さ）を加えて、上を目指そう。少し時間がかかるミッションです（10秒ほど）。",
    hints: [
      "ミッション4のコードが、そのまま、互角に戦えます。ここから、少しずつ改良してみよう。",
      "評価表の点数や、読みの深さ・読み切りの範囲を変えて、何度も試そう。",
    ],
    code: { label: "ミッション4と同じコード", text: CODE_LOOKAHEAD },
  },
];

// ---- 集計 ----
// results: runTournament の results。meId の側から見た成績。
//   walkover（失格のため打たずに負け）や反則負け（forfeit）も、負けとして数える。
export function scoreMission(results, meId = "me") {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let forfeits = 0;
  let oppForfeits = 0;
  for (const r of results) {
    const mine = r.black === meId ? "black" : "white";
    const p = outcomeOf(r)[mine];
    if (p === 1) wins++;
    else if (p === 0.5) draws++;
    else losses++;
    if (r.forfeit) {
      if ((r.forfeit === 1) === (mine === "black")) forfeits++;
      else oppForfeits++;
    }
  }
  const games = wins + draws + losses;
  return { games, wins, draws, losses, forfeits, oppForfeits, points: wins + draws / 2, rate: games ? (wins + draws / 2) / games : 0 };
}

// クリアか。決められた局数が、全部、終わっていること（途中で止めたものは、クリアにしない）
export function judge(mission, score, { completed = true } = {}) {
  return completed && score.games >= MISSION_GAMES && score.rate >= mission.pass;
}

// 実行。entries は { me（コード）, opp（サンプルAI）}。makePlayer(entry) は、審判用の player を返す。
// 戻り値：{ score, passed, unjudged, cancelled, disqualified }
//   unjudged：相手のサンプルAIが、時間切れなどで反則負け・失格になった（端末が遅いときなど）。そのときは、判定しない（クリアにしない）。
export async function runMission({ mission, code, makePlayer, onProgress = () => {}, isCancelled = () => false }) {
  const entries = [
    { id: "me", name: "自分のAI", kind: "code", code },
    { id: "opp", name: "AIサンプル" + mission.opponent.slice(2), kind: "sample", sampleName: mission.opponent },
  ];
  const res = await runTournament({
    entries,
    options: { rounds: MISSION_GAMES / 2, seed: mission.seed, openingPlies: 4, policy: "forfeit", maxTimeouts: 3, maxFailures: 6, maxConcurrent: 1 },
    makePlayer,
    onProgress: (p) => onProgress({ done: p.done, total: p.total }),
    isCancelled,
  });
  const score = scoreMission(res.results, "me");
  const completed = !res.cancelled && res.results.length === MISSION_GAMES;
  const unjudged = score.oppForfeits > 0 || !!res.disqualified.opp;
  return { score, passed: !unjudged && judge(mission, score, { completed }), unjudged, cancelled: res.cancelled, disqualified: res.disqualified };
}

// ---- 進み具合の保存（このブラウザの localStorage。取り出せなくても、動く） ----
export function createMissionStore(storage, key = MISSION_STORAGE_KEY) {
  const safe = (fn, fallback) => {
    try {
      return fn();
    } catch (e) {
      return fallback;
    }
  };
  const load = () =>
    safe(() => {
      const raw = JSON.parse(storage ? storage.getItem(key) || "null" : "null");
      const cleared = raw && typeof raw === "object" && raw.cleared && typeof raw.cleared === "object" ? raw.cleared : {};
      const out = {};
      for (const m of MISSIONS) {
        const c = cleared[m.id];
        if (c && typeof c.rate === "number" && Number.isFinite(c.rate)) out[m.id] = { rate: c.rate, at: typeof c.at === "number" ? c.at : 0 };
      }
      return out;
    }, {});
  return {
    load,
    // クリアを記録（よい成績だけ、上書き）
    clear(id, rate) {
      const cur = load();
      if (!cur[id] || rate > cur[id].rate) cur[id] = { rate, at: Date.now() };
      safe(() => storage && storage.setItem(key, JSON.stringify({ version: 1, cleared: cur })));
      return cur;
    },
    reset() {
      safe(() => storage && storage.removeItem(key));
    },
  };
}
