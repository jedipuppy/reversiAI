// 大会の集計（画面に依存しない部分）：成績、勝率の表、順位、レーティング、相性の目立つ組。
//
// 順位は「得点」（勝ち1、引き分け0.5、負け0）で決める（子どもが手で数えて確かめられるように）。
// レーティングは、おまけの列：全部の対局をまとめて当てはめる方式（対局の順番に関係しない）。

// 1局の結果 r = { black, white, diff, forfeit, fails, walkover? } から、各側の結果を返す。
//   forfeit: 失敗で負けにした側（1=黒、-1=白）、walkover: 不戦（失格などで、実際には打たなかった）
export function outcomeOf(r) {
  if (r.forfeit) return r.forfeit === 1 ? { black: 0, white: 1 } : { black: 1, white: 0 };
  if (r.diff > 0) return { black: 1, white: 0 };
  if (r.diff < 0) return { black: 0, white: 1 };
  return { black: 0.5, white: 0.5 };
}

// results: 対局の結果の並び、ids: 参加者の識別子の並び
// 戻り値: { stats: { id: {...} }, cells: { a: { b: { w, d, l } } }（a から見た、b との成績） }
export function summarize(results, ids) {
  const stats = {};
  const cells = {};
  for (const id of ids) {
    stats[id] = { id, games: 0, w: 0, d: 0, l: 0, points: 0, marginSum: 0, marginGames: 0, timeout: 0, error: 0, illegal: 0, forfeits: 0, walkovers: 0 };
    cells[id] = {};
    for (const other of ids) if (other !== id) cells[id][other] = { w: 0, d: 0, l: 0 };
  }
  const add = (id, opp, score, margin, fails, r, side) => {
    const s = stats[id];
    s.games++;
    s.points += score;
    if (score === 1) s.w++;
    else if (score === 0) s.l++;
    else s.d++;
    const c = cells[id][opp];
    if (score === 1) c.w++;
    else if (score === 0) c.l++;
    else c.d++;
    if (margin !== null) {
      s.marginSum += margin;
      s.marginGames++;
    }
    if (fails) {
      s.timeout += fails.timeout;
      s.error += fails.error;
      s.illegal += fails.illegal;
    }
    if (r.forfeit === side) s.forfeits++;
    if (r.walkover) s.walkovers++;
  };
  for (const r of results) {
    if (!stats[r.black] || !stats[r.white]) continue;
    const o = outcomeOf(r);
    const played = !r.forfeit && !r.walkover;
    add(r.black, r.white, o.black, played ? r.diff : null, r.fails && r.fails[1], r, 1);
    add(r.white, r.black, o.white, played ? -r.diff : null, r.fails && r.fails[-1], r, -1);
  }
  return { stats, cells };
}

// 順位：得点 → レーティング → 名前
export function rank(stats, ratings = {}) {
  return Object.values(stats).sort((a, b) => b.points - a.points || (ratings[b.id] || 0) - (ratings[a.id] || 0) || String(a.id).localeCompare(String(b.id)));
}

// 全部の対局をまとめて当てはめるレーティング（Bradley–Terry。引き分けは0.5勝）。
//   全勝・全敗の参加者でも、値が発散しないように、「強さ1の仮の相手」との引き分けを prior 局ぶん足す。
//   戻り値: { id: レーティング }。強さ1 ＝ 1000。400点差で、10倍の強さ。
export function fitRatings(cells, ids, { prior = 2, iterations = 500 } = {}) {
  const gamma = {};
  for (const id of ids) gamma[id] = 1;
  const n = {}; // n[i][j] = i と j の対局数
  const wins = {};
  for (const i of ids) {
    n[i] = {};
    let w = 0.5 * prior;
    for (const j of ids) {
      if (i === j) continue;
      const c = cells[i][j];
      n[i][j] = c.w + c.d + c.l;
      w += c.w + 0.5 * c.d;
    }
    wins[i] = w;
  }
  for (let it = 0; it < iterations; it++) {
    let delta = 0;
    for (const i of ids) {
      let denom = prior / (gamma[i] + 1);
      for (const j of ids) if (i !== j && n[i][j] > 0) denom += n[i][j] / (gamma[i] + gamma[j]);
      const next = denom > 0 ? wins[i] / denom : 1;
      delta = Math.max(delta, Math.abs(next - gamma[i]));
      gamma[i] = next;
    }
    if (delta < 1e-12) break;
  }
  const out = {};
  for (const id of ids) out[id] = 1000 + 400 * Math.log10(gamma[id]);
  return out;
}

// 順位が下の人が、順位が上の人に、はっきり勝ち越している組（相性が目立つ）。
//   「対局数が minGames 以上」かつ「得点の割合が minShare 以上」かつ「偶然とは言いにくい（z が minZ 以上）」のときだけ。
//   戻り値: [{ winner, loser, w, d, l, n, share }]
export function findUpsets(cells, ordered, { minGames = 20, minShare = 0.6, minZ = 2 } = {}) {
  const out = [];
  for (let hi = 0; hi < ordered.length; hi++) {
    for (let lo = hi + 1; lo < ordered.length; lo++) {
      const x = ordered[lo];
      const y = ordered[hi];
      const c = cells[x] && cells[x][y];
      if (!c) continue;
      const n = c.w + c.d + c.l;
      if (n < minGames) continue;
      const share = (c.w + 0.5 * c.d) / n;
      const z = (share - 0.5) / (0.5 / Math.sqrt(n));
      if (share >= minShare && z >= minZ) out.push({ winner: x, loser: y, w: c.w, d: c.d, l: c.l, n, share });
    }
  }
  return out.sort((a, b) => b.share - a.share || b.n - a.n);
}
