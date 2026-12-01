// 機械が評価表を調整する：「山登り法」（(1+λ)進化戦略）。
//   いまの数字（親）に、ランダムな変化を加えた子を λ 人つくって、同じ相手・同じ開局で戦わせる。
//   親より強い子がいたら、いちばん強い子を、新しい親にする。これを何世代も繰り返す。
//
// 選ぶのに使う相手（訓練の相手）と、強さを確かめるだけの相手（確認の相手）は、別にする。
//   「訓練の相手にだけ強くなって、ほかの相手には強くない」（過学習）を、グラフで見られるように。
import { mulberry32 } from "../engine/prng.js";
import { hash32, makeOpening } from "../tournament/schedule.js";
import { playGame } from "../tournament/referee.js";
import { roundParams, NUM_PARAMS } from "./table-ai.js";

// 正規分布の乱数（Box-Muller）
function gauss(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

// 得点の割合（勝ち1、引き分け0.5）。player は table-ai を包んだもの、opponents は [{ id, make() => player }]
//   games: 相手1人あたりの対局数（先手・後手を半分ずつ。同じ開局を、先後入れ替えて使う）。
export async function scoreAgainst({ makePlayer, theta, opponents, games, genSeed, openingPlies = 4 }) {
  let points = 0;
  let total = 0;
  const me = makePlayer(theta);
  for (let oi = 0; oi < opponents.length; oi++) {
    const opp = opponents[oi].make();
    for (let g = 0; g < games; g += 2) {
      const opening = makeOpening(hash32(genSeed, oi, g), openingPlies);
      for (const meBlack of [true, false]) {
        const res = await playGame({
          black: meBlack ? me : opp,
          white: meBlack ? opp : me,
          opening,
          gameSeed: hash32(genSeed, oi, g, meBlack ? 1 : 2),
        });
        const myDiff = meBlack ? res.diff : -res.diff;
        points += myDiff > 0 ? 1 : myDiff === 0 ? 0.5 : 0;
        total++;
      }
    }
  }
  return total ? points / total : 0;
}

// 進化の本体。
//   init: 最初の数字（7つ）、makePlayer(theta)、train / heldOut: 相手の一覧
//   戻り値: { theta（最後の親）、history: [{ gen, theta, train, heldOut, sigma }] }
//   onGen(entry) は、世代ごとに呼ばれる（画面の更新用）。await で、途中で止められる。
export async function evolve({
  seed = 1, generations = 40, lambda = 8, sigma0 = 8, init, makePlayer, train, heldOut = [], heldOutEvery = 5,
  games = 16, heldOutGames = 20, onGen = () => {}, isCancelled = () => false,
}) {
  const rng = mulberry32(hash32(seed, 4242));
  let parent = roundParams(init);
  const history = [];
  for (let gen = 0; gen <= generations; gen++) {
    if (isCancelled()) break;
    const sigma = sigma0 * (1 - 0.8 * (gen / Math.max(1, generations)));
    const genSeed = hash32(seed, gen, 11);
    // 親と子を、同じ対局（同じ相手・同じ開局）で、戦わせる
    const parentScore = await scoreAgainst({ makePlayer, theta: parent, opponents: train, games, genSeed });
    let best = { theta: parent, score: parentScore };
    if (gen < generations) {
      for (let k = 0; k < lambda; k++) {
        const child = parent.slice();
        for (let i = 0; i < NUM_PARAMS; i++) child[i] += gauss(rng) * (i === 6 ? sigma * 0.1 : sigma);
        const c = roundParams(child);
        const s = await scoreAgainst({ makePlayer, theta: c, opponents: train, games, genSeed });
        if (s > best.score) best = { theta: c, score: s };
      }
    }
    const entry = { gen, theta: parent, train: parentScore, sigma };
    if (heldOut.length && (gen % heldOutEvery === 0 || gen === generations)) {
      entry.heldOut = await scoreAgainst({ makePlayer, theta: parent, opponents: heldOut, games: heldOutGames, genSeed: hash32(seed, gen, 77) });
    }
    history.push(entry);
    await onGen(entry);
    parent = best.theta;
  }
  return { theta: parent, history };
}
