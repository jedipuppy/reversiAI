// 解析の「点数の内訳」。
// AIが返した評価値を、「盤面の点」「返す石の数×係数」「開放度×係数」に分けて見せる。
// AIのコードは変えない。評価表と係数は、コード（または、サンプルAIの仕組み）から読み取って、
// 計算し直した合計が、AIの返した評価値と合うときだけ内訳を出す（合わないときは、理由を返して出さない）。
import { engine } from "../game.js";
import { findEvalBoard, findNumberVar } from "./code-parse.js";
import { SAMPLE_MODELS } from "../engine/samples.js";

// AIの評価値には、0以上0.1未満の乱数が足されている（同点のときにランダムに選ぶため）
const NOISE_MAX = 0.1;
const EPS = 1e-6;

const TERM_KINDS = {
  Factor_NumOfDiscs: { key: "flips", label: "返す石の数×係数" },
  Factor_NumOfOpeness: { key: "openness", label: "開放度×係数" },
};
const KIND_LABELS = { flips: "返す石の数×係数", openness: "開放度×係数" };

const REASONS = {
  none: "評価表（eval_board）が見つからないので、内訳は出せません。",
  multiple: "評価表や係数が、コードの中で何度も書き換えられているので、内訳は出せません。",
  shape: "評価表が 6×6 の数字の並びになっていないので、内訳は出せません。",
  fullwidth: "評価表に全角の数字や記号が入っているので、内訳は出せません。",
  unexpected: "評価表に、数字以外のものが入っているので、内訳は出せません。",
  unterminated: "評価表のかっこが閉じていないので、内訳は出せません。",
  mismatch: "このAIの評価値は「盤面の点＋係数×返す石の数」の形になっていない（または、終盤の完全読みなど）ので、内訳は出せません。",
  noeval: "このAIは、評価値のリストを返していないので、内訳は出せません。",
};
const fail = (reason) => ({ ok: false, reason, message: REASONS[reason] || REASONS.mismatch });

// source = { type: "code", code } か { type: "sample", name }
function modelFor(source, board) {
  if (source.type === "sample") {
    const m = SAMPLE_MODELS[source.name];
    if (!m) return fail("mismatch");
    if (m.exactAtEmpties && engine.count(board)[2] <= m.exactAtEmpties()) return fail("mismatch");
    return {
      ok: true,
      table: m.table,
      terms: m.terms.map((t) => ({ kind: t.kind, label: KIND_LABELS[t.kind], factor: t.factor() })),
    };
  }
  const tb = findEvalBoard(source.code);
  if (!tb.ok) return fail(tb.reason);
  const terms = [];
  for (const [name, def] of Object.entries(TERM_KINDS)) {
    const v = findNumberVar(source.code, name);
    if (v.ok) terms.push({ kind: def.key, label: def.label, factor: v.value });
    else if (v.reason !== "none") return fail(v.reason);
  }
  return { ok: true, table: tb.matrix, terms };
}

// board（1次元）の turn の番で、評価値 evals（engine.moveList と同じ並び）を内訳に分ける。
// 戻り値: { ok: true, rows: [{ idx, total, parts: [{ key, label, value }] }], spread } か { ok: false, reason, message }
export function deriveBreakdown({ board, turn, evals, source }) {
  if (!Array.isArray(evals)) return fail("noeval");
  const moves = engine.moveList(board, turn);
  if (moves.length !== evals.length) return fail("mismatch");
  const model = modelFor(source, board);
  if (!model.ok) return model;
  const rows = [];
  for (let i = 0; i < moves.length; i++) {
    const [idx, flips, open] = moves[i];
    const x = Math.floor(idx / engine.size);
    const y = idx % engine.size;
    const parts = [{ key: "board", label: "盤面の点", value: model.table[x][y] }];
    for (const t of model.terms) parts.push({ key: t.kind, label: t.label, value: t.factor * (t.kind === "flips" ? flips : open) });
    const sum = parts.reduce((a, p) => a + p.value, 0);
    const noise = evals[i] - sum;
    if (!(noise >= -EPS && noise <= NOISE_MAX + EPS)) return fail("mismatch");
    rows.push({ idx, total: evals[i], parts });
  }
  // どの項目が、手の選び方を決めているか：手ごとの値の幅（最大−最小）が、項目の中で一番大きいもの
  const spread = {};
  for (const key of rows[0] ? rows[0].parts.map((p) => p.key) : []) {
    const vs = rows.map((r) => r.parts.find((p) => p.key === key).value);
    spread[key] = Math.max(...vs) - Math.min(...vs);
  }
  return { ok: true, rows, spread };
}

// 「ほぼこの項目だけで手を選んでいる」ときの、ひとこと（なければ null）
export function dominantHint(result) {
  if (!result.ok || result.rows.length < 2) return null;
  const entries = Object.entries(result.spread);
  const total = entries.reduce((a, [, v]) => a + v, 0);
  if (total === 0) return null;
  const [key, v] = entries.sort((a, b) => b[1] - a[1])[0];
  if (v / total < 0.8) return null;
  const label = result.rows[0].parts.find((p) => p.key === key).label;
  return `いまの設定では、「${label}」の違いで、ほとんどの手が決まっています（手ごとの差の ${Math.round((v / total) * 100)}%）。ほかの項目は、ほとんど効いていません。`;
}
