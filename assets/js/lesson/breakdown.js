// 解析の「点数の内訳」。
// AIが返した評価値を、「盤面の点」「返す石の数×係数」「開放度×係数」と、おまけの部品（相手の手の数・確定石・相手が取れる角・奇数の空き・外側の石）の「×係数」に分けて見せる。
// AIのコードは変えない。評価表と係数は、コード（または、サンプルAIの仕組み）から読み取って、
// 計算し直した合計が、AIの返した評価値と合うときだけ内訳を出す（合わないときは、理由を返して出さない）。
//
// 評価表や係数が、コードの中で何度も書かれているとき（if で切り替える書き方）は、書かれている数字の
// 組み合わせを順に試して、いま返ってきた評価値を再現できる組み合わせを使う。
import { engine } from "../game.js";
import { createGame } from "../engine/student-api.js";
import { findEvalBoard, findAllEvalBoards, findNumberVar, findAllNumberVars } from "./code-parse.js";
import { t } from "../i18n.js";

// 点数には、乱数は足されていない（同点のときだけ、bestMove がランダムに選ぶ）。計算のわずかな誤差だけ許す
const NOISE_MAX = 0;
const EPS = 1e-6;
const MAX_COMBINATIONS = 64;

const TERM_KINDS = {
  flipFactor: { key: "flips", label: t("返す石の数×係数") },
  opennessFactor: { key: "openness", label: t("開放度×係数") },
  mobilityFactor: { key: "theirMoves", label: t("相手の手の数×係数") }, // move.theirMoves（その手を打ったあと、相手が打てる手の数）
  stableFactor: { key: "stable", label: t("確定石×係数") }, // move.stable（その手を打ったあとの、自分の確定石の数）
  cornerRiskFactor: { key: "theirCorners", label: t("相手が取れる角×係数") }, // move.theirCorners（その手を打ったあと、相手が打てる角の数）
  parityFactor: { key: "oddRegion", label: t("奇数の空き×係数") }, // move.oddRegion（打つ場所の空きのかたまりが、奇数なら 1）
  frontierFactor: { key: "frontier", label: t("外側の石×係数") }, // move.frontier（その手を打ったあとの、自分の外側の石の数）
};

const REASONS = {
  none: t("評価表（boardScore）が見つからないので、内訳は出せません。"),
  multiple: t("評価表や係数が、コードの中で何度も書き換えられていて、どの組み合わせか決められないので、内訳は出せません。"),
  shape: t("評価表が、盤と同じ大きさ（6×6 か 8×8）の数字の並びになっていないので、内訳は出せません。"),
  fullwidth: t("評価表に全角の数字や記号が入っているので、内訳は出せません。"),
  unexpected: t("評価表や係数に、数字以外（式など）が入っているので、内訳は出せません。"),
  unterminated: t("評価表のかっこが閉じていないので、内訳は出せません。"),
  mismatch: t("このAIの点数は「盤面の点＋係数×返す石の数＋係数×開放度（＋相手の手の数・確定石・角・奇数の空き・外側の石）」の形になっていない（先読みや、終盤の読み切りなど）ので、内訳は出せません。"),
  noeval: t("このAIは、手に score をつけていないので、内訳は出せません。"),
};
const fail = (reason) => ({ ok: false, reason, message: REASONS[reason] || REASONS.mismatch });

// 試してみる「モデル」（評価表と係数の組み合わせ）のリスト。{ ok: true, models: [...] } か { ok: false, ... }
function modelsFor(source, board) {
  const code = source.code;
  // 評価表：1つなら、それ。複数あれば、すべて候補にする。
  let tables;
  const one = findEvalBoard(code, engine.size);
  if (one.ok) tables = [one.matrix];
  else if (one.reason === "multiple") {
    const all = findAllEvalBoards(code, engine.size);
    if (!all.ok) return fail(all.reason);
    tables = all.tables;
  } else return fail(one.reason);
  // 係数：それぞれ、1つなら、それ。複数あれば、すべて候補にする。
  const factorSets = [];
  for (const [name, def] of Object.entries(TERM_KINDS)) {
    const v = findNumberVar(code, name);
    if (v.ok) factorSets.push({ kind: def.key, label: def.label, values: [v.value] });
    else if (v.reason === "multiple") {
      const all = findAllNumberVars(code, name);
      if (!all.ok) return fail(all.reason);
      factorSets.push({ kind: def.key, label: def.label, values: [...new Set(all.values)] });
    } else if (v.reason !== "none") return fail(v.reason);
  }
  // 組み合わせ
  let combos = tables.map((t) => ({ table: t, terms: [] }));
  for (const fs of factorSets) {
    const next = [];
    for (const c of combos) for (const value of fs.values) next.push({ table: c.table, terms: [...c.terms, { kind: fs.kind, label: fs.label, factor: value }] });
    combos = next;
  }
  if (combos.length > MAX_COMBINATIONS) return fail("multiple");
  return { ok: true, models: combos };
}

function tryModel(model, moves, evals, extra) {
  const rows = [];
  for (let i = 0; i < moves.length; i++) {
    const [idx, flips, open] = moves[i];
    const x2 = extra.get(idx);
    const valueOf = { flips, openness: open, theirMoves: x2.theirMoves, stable: x2.stable, theirCorners: x2.theirCorners, oddRegion: x2.oddRegion, frontier: x2.frontier };
    const x = Math.floor(idx / engine.size);
    const y = idx % engine.size;
    const parts = [{ key: "board", label: t("盤面の点"), value: model.table[x][y] }];
    for (const t of model.terms) parts.push({ key: t.kind, label: t.label, value: t.factor * valueOf[t.kind] });
    const sum = parts.reduce((a, p) => a + p.value, 0);
    const noise = evals[i] - sum;
    if (!(noise >= -EPS && noise <= NOISE_MAX + EPS)) return null;
    rows.push({ idx, total: evals[i], parts });
  }
  return rows;
}

// 手ごとの違いが、どの項目から来ているか：項目ごとの「平均からのずれの平均」（外れた1手に引きずられにくい）
function spreadOf(rows) {
  const spread = {};
  for (const key of rows[0] ? rows[0].parts.map((p) => p.key) : []) {
    const vs = rows.map((r) => r.parts.find((p) => p.key === key).value);
    const mean = vs.reduce((a, b) => a + b, 0) / vs.length;
    spread[key] = vs.reduce((a, v) => a + Math.abs(v - mean), 0) / vs.length;
  }
  return spread;
}

// board（1次元）の turn の番で、評価値 evals（engine.moveList と同じ並び）を内訳に分ける。
// 戻り値: { ok: true, rows: [{ idx, total, parts: [{ key, label, value }] }], spread } か { ok: false, reason, message }
export function deriveBreakdown({ board, turn, evals, source }) {
  if (!Array.isArray(evals)) return fail("noeval");
  const moves = engine.moveList(board, turn);
  if (moves.length !== evals.length) return fail("mismatch");
  const ms = modelsFor(source, board);
  if (!ms.ok) return ms;
  // 手ごとの、おまけの部品の値（AIのコードの move.theirMoves、move.stable、move.theirCorners、move.oddRegion、move.frontier と同じ値）
  const extra = new Map();
  for (const m of createGame(board, turn).moves) {
    extra.set(m.row * engine.size + m.col, { theirMoves: m.theirMoves, stable: m.stable, theirCorners: m.theirCorners, oddRegion: m.oddRegion, frontier: m.frontier });
  }
  for (const model of ms.models) {
    const rows = tryModel(model, moves, evals, extra);
    if (rows) return { ok: true, rows, spread: spreadOf(rows) };
  }
  // 複数の候補を試して、どれも合わなかった
  return fail(ms.models.length > 1 ? "multiple" : "mismatch");
}

// 手ごとの点数の違いの、大半がひとつの項目から来ているときの、ひとこと（なければ null）。
// 「その項目で手が決まる」とは言わず、測った割合だけを言う。
export function dominantHint(result) {
  if (!result.ok || result.rows.length < 2) return null;
  const entries = Object.entries(result.spread);
  const total = entries.reduce((a, [, v]) => a + v, 0);
  if (total === 0) return null;
  const [key, v] = entries.sort((a, b) => b[1] - a[1])[0];
  if (v / total < 0.7) return null;
  const label = result.rows[0].parts.find((p) => p.key === key).label;
  return t("候補の手ごとの点数の違いの、約{pct}%は「{label}」から来ています。ほかの項目は、手の違いにあまり関わっていません。", { pct: Math.round((v / total) * 100), label });
}
