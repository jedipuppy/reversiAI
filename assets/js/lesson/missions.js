// ミッション：授業の流れ（評価表 → 開放度 → 相手の手の数 → 確定石 → 終盤の読み切り → 先読み → 枝刈り）を、画面の上の「ステージ」にする。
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
import { sampleLabel, sampleName, TABLE_AI3, TABLE8_AI3 } from "../engine/samples.js";
import { SOLVE_MAX_BY_SIZE } from "../engine/student-api.js";
import { t, pick } from "../i18n.js";

export const MISSION_GAMES = 40;
export const MISSION_STORAGE_KEY = "kaduo.reversiAI.v2.missions";

// ---- 答えのコード（どうしても分からないとき用。tests/missions.test.mjs と tests/missions8.test.mjs で、合格することを確かめている） ----
// 盤の大きさごとの設定：評価表、係数、読み切り・先読みの深さ。6×6 の文字列は、昔と1文字も変えない。
const fmtTable = (t) => "[\n" + t.map((r) => "    [" + r.join(", ") + "]").join(",\n") + "\n]";
export const MISSION_CONFIG = {
  6: { N: 6, table: TABLE_AI3, openness: -0.5, mobility: -6, stable: 20, endgame: 11, look: { exact: 11, depth: 3, mob: 3 }, prune: { exact: 10, depth: 5, mob: 6 } },
  8: { N: 8, table: TABLE8_AI3, openness: -0.5, mobility: -1, stable: 20, corner: -30, endgame: 11, look: { exact: 10, depth: 3, mob: 3 }, prune: { exact: 10, depth: 4, mob: 6 } },
};

function buildCodes(size) {
  const C = MISSION_CONFIG[size];
  const N = C.N;
  const TABLE = fmtTable(C.table);

  // ミッション2：評価表 ＋ 開放度（相手に、打つ場所をあげない）
  const openness = `// ${t("評価表 ＋ 開放度")}

const boardScore = ${TABLE};
// ${t("開放度：裏返した石のまわりの、空きマスの数。マイナスにすると、開放度が小さい手を好む")}
const opennessFactor = ${C.openness};

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + opennessFactor * move.openness;
    }
    return bestMove(game.moves);
}
`;

  // ミッション3：評価表 ＋ 相手の手の数（相手の選べる手を、へらす）
  const mobility = `// ${t("評価表 ＋ 相手の手の数")}

const boardScore = ${TABLE};
// ${t("相手の手の数：その手を打ったあと、相手が打てる場所の数。マイナスにすると、相手の手をへらす手を好む")}
const mobilityFactor = ${C.mobility};

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col] + mobilityFactor * move.theirMoves;
    }
    return bestMove(game.moves);
}
`;

  // ミッション4：評価表 ＋ 相手の手の数 ＋ 確定石（もう裏返されない石を、ふやす）
  const stable = `// ${t("評価表 ＋ 相手の手の数 ＋ 確定石")}

const boardScore = ${TABLE};
const mobilityFactor = ${C.mobility};
// ${t("確定石：その手を打ったあとの、自分の確定石（もう裏返されない石）の数。プラスにすると、確定石がふえる手を好む")}
const stableFactor = ${C.stable};

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col]
            + mobilityFactor * move.theirMoves
            + stableFactor * move.stable;
    }
    return bestMove(game.moves);
}
`;

  // ミッション4（8×8 だけ）：評価表 ＋ 相手の手の数 ＋ 相手が取れる角（角を、取らせない）。
  //   8×8 では、確定石を足しても、強さがほとんど変わらなかった（測定）。かわりに、角を取らせない部品を使う。
  const corner = `// ${t("評価表 ＋ 相手の手の数 ＋ 相手が取れる角")}

const boardScore = ${TABLE};
const mobilityFactor = ${C.mobility};
// ${t("相手が取れる角：その手を打ったあと、相手が打てる角の数（0〜4）。マイナスにすると、相手に角を取らせる手を避ける")}
const cornerRiskFactor = ${C.corner};

function chooseMove(game) {
    for (const move of game.moves) {
        move.score = boardScore[move.row][move.col]
            + mobilityFactor * move.theirMoves
            + cornerRiskFactor * move.theirCorners;
    }
    return bestMove(game.moves);
}
`;

  // ミッション5：評価表 ＋ 終盤（空きが少なくなったら）は、最後まで読み切る
  const endgame = `// ${t("評価表 ＋ 終盤は、最後まで読み切る")}

const boardScore = ${TABLE};
const flipFactor = 0;

function chooseMove(game) {
    for (const move of game.moves) {
        if (game.empties <= ${C.endgame}) {
            // ${t("終盤：その手を打ったあと、最後まで読み切って、最終的な石の差（自分 − 相手）を点数にする。")}
            // ${t("game.after(move) は「相手の番」の局面なので、solve の答えは、相手から見た石の差。マイナスをつける")}
            move.score = -game.after(move).solve();
        } else {
            // ${t("序盤・中盤：評価表と、返す石の数")}
            move.score = boardScore[move.row][move.col] + flipFactor * move.flips;
        }
    }
    return bestMove(game.moves);
}
`;

  // ミッション6：先読み ＋ 終盤の読み切り
  const lookahead = `// ${t("{depth}手先まで読む ＋ 終盤は、最後まで読み切る", { depth: C.look.depth + 1 })}

const boardScore = ${TABLE};

// ${t("局面を、いま打つ人から見て、評価する（盤の点数の合計 ＋ 打てる手の数）")}
function evaluate(game) {
    let total = 0;
    for (let row = 0; row < ${N}; row++) {
        for (let col = 0; col < ${N}; col++) {
            total += boardScore[row][col] * game.board[row][col];
        }
    }
    return total + ${C.look.mob} * game.moves.length;
}

// ${t("depth 手先まで読んだ、局面の点数（いま打つ人から見た点数）")}
function search(game, depth) {
    if (game.over) return game.score * 100;                          // ${t("終局：石の差で決まる")}
    if (game.moves.length == 0) return -search(game.pass(), depth);   // ${t("打てる手がない：パス")}
    if (depth == 0) return evaluate(game);
    let best = -Infinity;
    for (const move of game.moves) {
        // ${t("相手の番の局面の点数は、相手から見た点数なので、マイナスをつける")}
        best = Math.max(best, -search(game.after(move), depth - 1));
    }
    return best;
}

function chooseMove(game) {
    for (const move of game.moves) {
        const next = game.after(move);
        if (game.empties <= ${C.look.exact}) {
            move.score = -next.solve();       // ${t("終盤：最後まで読み切る")}
        } else {
            move.score = -search(next, ${C.look.depth});    // ${t("序盤・中盤：{depth}手先まで読む", { depth: C.look.depth + 1 })}
        }
    }
    return bestMove(game.moves);
}
`;

  // ミッション7：枝刈り（アルファ・ベータ法）つきの先読み ＋ 終盤の読み切り
  const pruning = `// ${t("枝刈りつきで、{depth}手先まで読む ＋ 終盤は、最後まで読み切る", { depth: C.prune.depth + 1 })}

const boardScore = ${TABLE};

// ${t("局面を、いま打つ人から見て、評価する（盤の点数の合計 ＋ 打てる手の数）")}
function evaluate(game) {
    let total = 0;
    for (let row = 0; row < ${N}; row++) {
        for (let col = 0; col < ${N}; col++) {
            total += boardScore[row][col] * game.board[row][col];
        }
    }
    return total + ${C.prune.mob} * game.moves.length;
}

// ${t("点数の高そうな手から順に調べる（枝刈りが、よく効くようになる）")}
function orderedMoves(game) {
    return [...game.moves].sort((a, b) => boardScore[b.row][b.col] - boardScore[a.row][a.col]);
}

// ${t("枝刈りつきの先読み：「相手が、この局面を選ぶはずがない」と分かったら、そこから先は、調べるのをやめる")}
function search(game, depth, alpha, beta) {
    if (game.over) return game.score * 100;
    if (game.moves.length == 0) return -search(game.pass(), depth, -beta, -alpha);
    if (depth == 0) return evaluate(game);
    let best = -Infinity;
    for (const move of orderedMoves(game)) {
        best = Math.max(best, -search(game.after(move), depth - 1, -beta, -alpha));
        alpha = Math.max(alpha, best);
        if (alpha >= beta) break;
    }
    return best;
}

function chooseMove(game) {
    for (const move of game.moves) {
        const next = game.after(move);
        if (game.empties <= ${C.prune.exact}) {
            move.score = -next.solve();                          // ${t("終盤：最後まで読み切る")}
        } else {
            move.score = -search(next, ${C.prune.depth}, -Infinity, Infinity);  // ${t("序盤・中盤：{depth}手先まで読む", { depth: C.prune.depth + 1 })}
        }
    }
    return bestMove(game.moves);
}
`;
  return { openness, mobility, stable, corner, endgame, lookahead, pruning };
}
export const MISSION_CODES = { 6: buildCodes(6), 8: buildCodes(8) };
// 6×6 の答えのコード（昔からの名前）
export const CODE_OPENNESS = MISSION_CODES[6].openness;
export const CODE_MOBILITY = MISSION_CODES[6].mobility;
export const CODE_STABLE = MISSION_CODES[6].stable;
export const CODE_ENDGAME = MISSION_CODES[6].endgame;
export const CODE_CORNER8 = MISSION_CODES[8].corner;
export const CODE_LOOKAHEAD = MISSION_CODES[6].lookahead;
export const CODE_PRUNING = MISSION_CODES[6].pruning;

// ---- ミッションの定義 ----
// 並べる順番は、授業で教える順番（評価表 → 開放度 → 相手の手の数 → 確定石 → 終盤 → 先読み → 枝刈り）。
// id は、進み具合の保存に使うので、あとから足した m6・m7 も、そのまま（no が、画面に出る番号）。
// opponent: サンプルAIの名前、pass: 得点の割合のしきい値、seed: 対局の種（同じコードなら同じ結果）
// 盤の大きさごとの違い：しきい値と種（6×6 と 8×8 では、サンプルAIの強さも違うので、別々に測った）、ヒントの中のマスの名前や数。
const PASS = {
  6: { m1: 0.65, m2: 0.55, m6: 0.55, m7: 0.65, m3: 0.6, m4: 0.6, m5: 0.6 },
  8: { m1: 0.7, m2: 0.6, m6: 0.6, m7: 0.7, m3: 0.62, m4: 0.7, m5: 0.75 },
};
const SEED_SHIFT = { 6: 0, 8: 100 };
export const MISSION_STORAGE_KEYS = { 6: MISSION_STORAGE_KEY, 8: "kaduo.reversiAI.v2.missions8" };

export function missionsFor(size = 6) {
  const codes = MISSION_CODES[size];
  const pass = PASS[size];
  const sh = SEED_SHIFT[size];
  const last = size - 1;
  const L = String.fromCharCode(65 + last);
  const corners = ["A1", `${L}1`, `A${size}`, `${L}${size}`].join(pick("・", ", "));
  const solveMax = SOLVE_MAX_BY_SIZE[size];
  const C = MISSION_CONFIG[size];
  const list = [
    {
      id: "m1", no: 1, opponent: "AI1", pass: pass.m1, seed: 2631 + sh,
      title: t("角を取る評価表をつくる"),
      goal: t("{label} に勝ち越す", { label: sampleLabel("AI1") }),
      story: t("ひな形のAIは、全部のマスが同じ1点。「返す石が多い手」だけを選ぶ、{name}と同じAIです。マスごとに、点数を変えてみましょう。", { name: sampleName("AI1") }),
      hints: [
        t("評価盤エディタで、四すみ（{corners}）の点数を、大きくしてみよう。隅の石は、あとから裏返されません。", { corners }),
        t("隅のとなり（B1・A2・B2 など）は、相手に隅を取られやすいので、低い（マイナスの）点数にしてみよう。"),
        t("「返す石の数の係数」を 0 にすると、点数だけで選ぶようになります。"),
      ],
    },
    {
      id: "m2", no: 2, opponent: "AI2", pass: pass.m2, seed: 2632 + sh,
      title: t("もっと考えて勝ち越す"),
      goal: t("{label} に勝ち越す", { label: sampleLabel("AI2") }),
      story: t("{name}は、隅や辺の価値を知っています。評価表の点数と、返す石の数の係数、そして開放度（相手に打つ場所をあげない工夫）を、組み合わせて、勝ち越しを目指そう。", { name: sampleName("AI2") }),
      hints: [
        t("「解析」ボタンで、いまの局面で、自分のAIが、どの手を何点と考えているかを見てみよう。変な手を選んでいたら、その場所の点数を直そう。"),
        t("「研究室」では、機械が評価表を調整してくれます。できたAIを「エディタで開く」で、ここに持ってこられます。"),
        t("開放度は move.openness で分かります。move.score に、opennessFactor * move.openness を足してみよう（マイナスの係数だと、開放度が小さい手を好みます）。"),
      ],
      code: { label: t("評価表＋開放度のコード"), text: codes.openness },
    },
    {
      id: "m6", no: 3, opponent: "AI3", pass: pass.m6, seed: 2616 + sh,
      title: t("相手の手を、へらす"),
      goal: t("{label} に勝ち越す", { label: sampleLabel("AI3") }),
      story: t("{name}は、開放度を使って、相手に打つ場所をあげないように打ちます。こちらは別の考え方で、「その手を打ったあと、相手が打てる場所の数」を数えて、相手の選べる手が少なくなる手を選んでみましょう。", { name: sampleName("AI3") }),
      hints: [
        t("その手を打ったあとに、相手が打てる場所の数は、move.theirMoves で分かります。"),
        t("move.score に、mobilityFactor * move.theirMoves を足してみよう。係数をマイナスにすると、相手の手をへらす手を好みます。"),
        t("係数の名前を mobilityFactor にしておくと、「解析」の点数の内訳に、「相手の手の数×係数」の欄が出ます。"),
      ],
      code: { label: t("評価表＋相手の手の数のコード"), text: codes.mobility },
    },
    {
      id: "m7", no: 4, opponent: "AI3", pass: pass.m7, seed: 2617 + sh,
      title: t("もう取られない石を、ふやす"),
      goal: t("{label} に、大きく勝ち越す", { label: sampleLabel("AI3") }),
      story: t("角から続く石のように、この先どう打っても、もう裏返されない石を、確定石と呼びます。確定石がふえる手に、ごほうびの点数をつけてみましょう。"),
      hints: [
        t("その手を打ったあとの、自分の確定石の数は、move.stable で分かります。"),
        t("move.score に、stableFactor * move.stable を足してみよう。係数をプラスにすると、確定石がふえる手を好みます。確定石は、そう多くは出ないので、係数は、大きめ（10〜30ぐらい）から試そう。"),
        t("「相手の手の数」も、いっしょに使えます。係数の名前を stableFactor にしておくと、点数の内訳に、「確定石×係数」の欄が出ます。"),
      ],
      code: { label: t("確定石を使うコード"), text: codes.stable },
    },
    {
      id: "m3", no: 5, opponent: "AI3", pass: pass.m3, seed: 2613 + sh,
      title: t("終盤は、最後まで読み切る"),
      goal: t("{label} に勝ち越す", { label: sampleLabel("AI3") }),
      story: t("盤面の空きが少なくなったら、「最後に、石が何個差で勝つか」まで、全部の手を試せます。終盤だけ、評価表をやめて、読み切ってみましょう。"),
      hints: [
        t("空きマスの数は game.empties で分かります。これが {endgame} 以下のときだけ、別のやり方にします（if 文）。", { endgame: C.endgame }),
        t("move を打ったあとの局面は game.after(move) です。その局面を、最後まで読み切った石の差は game.after(move).solve() で分かります。"),
        t("solve() の答えは、「相手の番の局面」を、相手から見た石の差です。自分の点数にするには、マイナスをつけます（move.score = -game.after(move).solve()）。"),
      ],
      code: { label: t("終盤を読み切るコード"), text: codes.endgame },
    },
    {
      id: "m4", no: 6, opponent: "AI4", pass: pass.m4, seed: 2614 + sh,
      title: t("先を読んで、読み切りにも勝つ"),
      goal: t("{label} に勝ち越す", { label: sampleLabel("AI4") }),
      story: t("{name}は、終盤を読み切ります。それでも勝つには、序盤・中盤も、先を読む必要があります。", { name: sampleName("AI4") }),
      hints: [
        t("自分で、先を読む関数（search）を書きます。「game.after(move) で相手の番にして、その点数にマイナスをつける」をくり返すと、何手か先まで読めます。深さは 2〜3 から試そう。"),
        t("先を読むと、時間がかかります。深さを大きくしすぎて、1手の制限時間（3秒）を超えると、その手は反則になり、3回で失格です。"),
        t("game.solve() は、空きマスが{max}個以下のときだけ使えます（それより多いとエラーになります）。読み切りの範囲は、{max}以下で決めよう（広いほど遅くなるので、{lo}〜{hi}ぐらいが安全です）。", { max: solveMax, lo: solveMax - 2, hi: solveMax - 1 }),
      ],
      code: { label: t("先読み＋終盤の読み切りのコード"), text: codes.lookahead },
    },
    {
      id: "m5", no: 7, opponent: "AI5", pass: pass.m5, seed: 2615 + sh,
      title: t("チャレンジ：先読みの達人に挑む"),
      goal: t("{label} に勝ち越す", { label: sampleLabel("AI5") }),
      story: t("{name}は、4手先まで読んで、終盤は読み切ります。ミッション6の作戦では、互角が精一杯です。もっと深く読むには、調べても無駄な手を途中でやめる工夫（枝刈り）が必要です。時間がかかるミッションです（数十秒から1分ほどかかることがあります）。", { name: sampleName("AI5") }),
      hints: [
        t("同じ時間で、もっと深く読むには、「枝刈り」（アルファ・ベータ法）が効きます。調べても無駄な手を、途中でやめる工夫です。"),
        t("評価表の点数や、「打てる手の数」の大事さ、読みの深さを変えて、何度も試そう。ただし、1手は、3秒以内に決めないと、反則になります。"),
      ],
      code: { label: t("枝刈りつきの先読みのコード"), text: codes.pruning },
    },
  ];
  if (size !== 8) return list;
  // 8×8 のミッション4は、確定石のかわりに、「角を取らせない」（8×8 では、確定石を足しても、強さがほとんど変わらなかった）
  return list.map((m) => m.id !== "m7" ? m : {
    id: "m7", no: 4, opponent: "AI3", pass: pass.m7, seed: 2617 + sh,
    title: t("相手に、角を取らせない"),
    goal: t("{label} に、大きく勝ち越す", { label: sampleLabel("AI3") }),
    story: t("角を取られると、その石は、もう裏返せません。その手を打ったあとに、相手が打てる角の数を数えて、相手に角を取らせる手を、避けてみましょう。"),
    hints: [
      t("その手を打ったあとの、相手が打てる角の数は、move.theirCorners で分かります（0〜4）。"),
      t("move.score に、cornerRiskFactor * move.theirCorners を足してみよう。係数をマイナスにすると、相手に角をあげる手を避けます。角は大事なので、係数は、大きめ（10〜50ぐらい）から試そう。"),
      t("「相手の手の数」も、いっしょに使えます。係数の名前を cornerRiskFactor にしておくと、点数の内訳に、「相手が取れる角×係数」の欄が出ます。"),
    ],
    code: { label: t("相手に角を取らせないコード"), text: codes.corner },
  });
}
export const MISSIONS = missionsFor(6);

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
    { id: "me", name: t("自分のAI"), kind: "code", code },
    { id: "opp", name: sampleLabel(mission.opponent), kind: "sample", sampleName: mission.opponent },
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
export function createMissionStore(storage, key = MISSION_STORAGE_KEY, missions = MISSIONS) {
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
      for (const m of missions) {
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
