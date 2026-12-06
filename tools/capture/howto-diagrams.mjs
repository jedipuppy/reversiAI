// 「使い方」の図（SVG）を作る：開放度・先読み・終盤の読み切り。assets/img/howto/ に書く。
//   使い方: node tools/capture/howto-diagrams.mjs [出力先=assets/img/howto]
//   開放度の図は、エンジン（engine/engine.js）で、実際の局面から数えた値で描く（図と、アプリの値がずれないように）。
import { writeFileSync, mkdirSync } from "node:fs";
import { engineFor } from "../../assets/js/engine/engine.js";
import { mulberry32 } from "../../assets/js/engine/prng.js";

// 英語版：HOWTO_LANG=en node tools/capture/howto-diagrams.mjs assets/img/howto/en
const EN = process.env.HOWTO_LANG === "en";
const T = (ja, en) => (EN ? en : ja);
const OUT = process.argv[2] || (EN ? "assets/img/howto/en" : "assets/img/howto");
mkdirSync(OUT, { recursive: true });
const E = engineFor(6);
const FONT = `font-family="'Noto Sans JP','Yu Gothic','Meiryo','Hiragino Sans',sans-serif"`;
const INK = "#2A2730", ROSE = "#B4546F", ROSE2 = "#D77A95", BUTTER = "#F2C95C", SAGE = "#6E9A7C", GREEN = "#8AAE96", PAPER = "#FFFDF7", SHADE = "#D8CFB6", CREAM = "#F2EBD9";

// ---------------- 開放度 ----------------
// 同じ局面で、「返す石が少なくて、開放度が小さい手」と「返す石が多くて、開放度が大きい手」が、どちらも打てる局面を探す（毎回、同じ種）
function neighbors(i) {
  const r = Math.floor(i / 6), c = i % 6, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < 6 && cc >= 0 && cc < 6) out.push(rr * 6 + cc);
  }
  return out;
}
function flippedOf(board, idx, color) {
  const c = board.slice();
  E.applyMove(c, idx, color);
  const f = [];
  for (let i = 0; i < 36; i++) if (board[i] === -color && c[i] === color) f.push(i);
  return f;
}
function findPosition() {
  const rng = mulberry32(2026);
  for (let g = 0; g < 4000; g++) {
    const b = E.initialBoard();
    let turn = 1;
    const plies = 8 + Math.floor(rng() * 8);
    let ok = true;
    for (let p = 0; p < plies; p++) {
      let mv = E.legalMoves(b, turn);
      if (!mv.length) { turn = -turn; mv = E.legalMoves(b, turn); if (!mv.length) { ok = false; break; } }
      E.applyMove(b, mv[Math.floor(rng() * mv.length)], turn);
      turn = -turn;
    }
    if (!ok || turn !== 1) continue;
    const ms = E.moveList ? null : null;
    const cands = E.legalMoves(b, 1).map((m) => {
      const [flips, open] = E.flipsAndOpenness(b, m, 1);
      return { m, flips, open };
    });
    const small = cands.filter((x) => x.flips === 1 && x.open <= 4);
    const big = cands.filter((x) => x.flips >= 3 && x.open >= 14);
    if (small.length && big.length) return { board: b, a: small[0], b: big[0] };
  }
  throw new Error("局面が見つからない");
}

const CELL = 46;
function boardSvg(board, move, color, x0, y0) {
  const flipped = flippedOf(board, move, color);
  const counts = new Map();
  const tint = new Set();
  for (const f of flipped) {
    let n = 0;
    for (const nb of neighbors(f)) if (board[nb] === 0) { n++; tint.add(nb); }
    counts.set(f, n);
  }
  let s = `<g transform="translate(${x0},${y0})">`;
  s += `<rect x="-6" y="-6" width="${CELL * 6 + 12}" height="${CELL * 6 + 12}" rx="10" fill="${GREEN}" stroke="${SHADE}" stroke-width="2"/>`;
  for (let i = 0; i < 36; i++) {
    const r = Math.floor(i / 6), c = i % 6, x = c * CELL, y = r * CELL;
    s += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" fill="${tint.has(i) ? BUTTER : "none"}" fill-opacity="${tint.has(i) ? 0.85 : 1}" stroke="#4F6B58" stroke-opacity="0.45" stroke-width="1"/>`;
  }
  for (let i = 0; i < 36; i++) {
    const r = Math.floor(i / 6), c = i % 6, cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
    if (board[i] !== 0) {
      const white = board[i] === -color; // 打つ側が黒
      s += `<circle cx="${cx}" cy="${cy}" r="${CELL * 0.38}" fill="${white ? "#FFFDF7" : "#26232A"}" stroke="${white ? "#2A2730" : "#000"}" stroke-width="1.5"/>`;
      if (counts.has(i)) {
        s += `<circle cx="${cx}" cy="${cy}" r="${CELL * 0.38 + 3}" fill="none" stroke="${SAGE}" stroke-width="4"/>`;
        s += `<text x="${cx}" y="${cy + 7}" text-anchor="middle" ${FONT} font-weight="700" font-size="20" fill="${INK}">${counts.get(i)}</text>`;
      }
    }
  }
  const mr = Math.floor(move / 6), mc = move % 6;
  const mx = mc * CELL + CELL / 2, my = mr * CELL + CELL / 2;
  s += `<circle cx="${mx}" cy="${my}" r="${CELL * 0.38}" fill="#26232A" fill-opacity="0.35" stroke="${ROSE}" stroke-width="4" stroke-dasharray="6 4"/>`;
  s += `<text x="${mx}" y="${my + 6}" text-anchor="middle" ${FONT} font-weight="700" font-size="16" fill="#fff">${T("打つ", "Play")}</text>`;
  s += `</g>`;
  const sum = [...counts.values()].reduce((a, b) => a + b, 0);
  return { svg: s, flips: flipped.length, sum, parts: [...counts.values()] };
}

{
  const { board, a, b } = findPosition();
  const W = 940, H = 440;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">`;
  svg += `<title id="t">${T("開放度：返す石のまわりの空きマスの数", "Openness: the number of empty squares around the flipped discs")}</title><desc id="d">${T("同じ局面で、返す石が1個の手は開放度が小さく、返す石が3個以上の手は開放度が大きい。", "In the same position, a move that flips 1 disc has low openness, and a move that flips 3 or more discs has high openness.")}</desc>`;
  svg += `<rect width="${W}" height="${H}" rx="16" fill="${PAPER}"/>`;
  const A = boardSvg(board, a.m, 1, 40, 56);
  const B = boardSvg(board, b.m, 1, 520, 56);
  if (A.sum !== a.open || B.sum !== b.open) throw new Error(`開放度が合わない ${A.sum}/${a.open} ${B.sum}/${b.open}`);
  svg += A.svg + B.svg;
  const label = (x, title, o, color) => `<text x="${x}" y="34" ${FONT} font-weight="700" font-size="22" fill="${color}">${title}</text>`;
  svg += label(40, T("手A：返す石が少ない", "Move A: flips few discs"), a, INK) + label(520, T("手B：返す石が多い", "Move B: flips many discs"), b, INK);
  const foot = (x, r) => `<text x="${x}" y="${H - 70}" ${FONT} font-size="19" fill="${INK}">${T("返す石", "Flips")} <tspan font-weight="700">${r.flips}${T("個", "")}</tspan>${T("　", "   ")}${T("開放度", "Openness")} <tspan font-weight="700" fill="${ROSE}">${r.parts.join(" ＋ ")} ＝ ${r.sum}</tspan></text>`;
  svg += foot(40, A) + foot(520, B);
  svg += `<text x="40" y="${H - 38}" ${FONT} font-size="16" fill="#4F4956">${T("緑のわくの石が、返る石。石の中の数字は、その石のまわり（8方向）の空きマスの数。黄色は、その空きマス。", "Discs with a green ring are flipped. The number is the count of empty squares around that disc (8 directions).")}</text>`;
  svg += `<text x="40" y="${H - 14}" ${FONT} font-size="16" fill="#4F4956">${T("開放度が大きいほど、相手に「打つ場所」をあげてしまいます。", "Yellow squares are those empty squares. The higher the openness, the more places you give the opponent.")}</text>`;
  svg += `</svg>`;
  writeFileSync(`${OUT}/openness.svg`, svg);
  console.log("openness.svg", { A: [a.m, A.flips, A.sum], B: [b.m, B.flips, B.sum] });
}

// ---------------- 先読み ----------------
{
  const W = 940, H = 430;
  const node = (x, y, text, fill, tcolor = INK, w = 150) => `<g><rect x="${x - w / 2}" y="${y - 22}" width="${w}" height="44" rx="12" fill="${fill}" stroke="${SHADE}" stroke-width="2"/><text x="${x}" y="${y + 7}" text-anchor="middle" ${FONT} font-weight="700" font-size="19" fill="${tcolor}">${text}</text></g>`;
  const line = (x1, y1, x2, y2, c = "#A39CA8", w = 2.5) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}"/>`;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d"><title id="t">${T("先読み：2手先まで読む例", "Lookahead: an example looking 2 plies ahead")}</title><desc id="d">${T("自分の手が2つ。それぞれに相手の返しが2つ。相手は自分に不利な手を選ぶと考えて、点数の高いほうの手を選ぶ。", "I have two moves. For each, the opponent has two replies. Assuming the opponent picks the reply that is worst for me, I choose the move with the higher score.")}</desc>`;
  s += `<rect width="${W}" height="${H}" rx="16" fill="${PAPER}"/>`;
  const colLabel = (y, t) => `<text x="24" y="${y + 6}" ${FONT} font-weight="700" font-size="17" fill="#6E6776">${t}</text>`;
  s += colLabel(46, T("いま", "Now")) + colLabel(148, T("自分が打つ", "I play")) + colLabel(262, T("相手が打つ", "Opponent plays"));
  const ax = 330, bx = 760;
  s += line(545, 68, ax, 126) + line(545, 68, bx, 126);
  s += node(545, 46, T("いまの局面", "Current position"), CREAM);
  s += node(ax, 148, T("手A", "Move A"), CREAM) + node(bx, 148, T("手B", "Move B"), CREAM);
  const leaf = (x, v, win) => `<g><rect x="${x - 52}" y="240" width="104" height="44" rx="12" fill="${win ? "#FBE8EE" : PAPER}" stroke="${win ? ROSE : SHADE}" stroke-width="2.5"/><text x="${x}" y="269" text-anchor="middle" ${FONT} font-weight="700" font-size="20" fill="${INK}">${v}${T(" 点", " pts")}</text></g>`;
  s += line(ax, 170, ax - 100, 240) + line(ax, 170, ax + 100, 240);
  s += line(bx, 170, bx - 100, 240) + line(bx, 170, bx + 100, 240);
  s += leaf(ax - 100, 30, false) + leaf(ax + 100, -10, true) + leaf(bx - 100, 20, false) + leaf(bx + 100, 15, true);
  s += `<text x="${ax}" y="316" text-anchor="middle" ${FONT} font-size="17" fill="#4F4956">${T("相手は、こちらに不利な −10 点を選ぶはず", "The opponent picks the worst for me: −10")}</text>`;
  s += `<text x="${bx}" y="316" text-anchor="middle" ${FONT} font-size="17" fill="#4F4956">${T("相手は、こちらに不利な 15 点を選ぶはず", "The opponent picks the worst for me: 15")}</text>`;
  s += `<text x="${ax}" y="348" text-anchor="middle" ${FONT} font-weight="700" font-size="21" fill="${INK}">${T("手Aは、結局 −10 点", "Move A: −10")}</text>`;
  s += `<text x="${bx}" y="348" text-anchor="middle" ${FONT} font-weight="700" font-size="21" fill="${ROSE}">${T("手Bは、結局 15 点 → 手Bを打つ", "Move B: 15 → play B")}</text>`;
  s += `<text x="24" y="${H - 38}" ${FONT} font-size="15" fill="#6E6776">${T("（数字は、説明のための例です）", "(The numbers are just an example.)")}</text>`;
  s += `<text x="24" y="${H - 14}" ${FONT} font-size="15" fill="#6E6776">${T("手Aは、1手先だけ見ると 30 点で良く見えますが、2手先まで読むと、相手に −10 点にされてしまいます。", "Move A looks good at 30 if you look only 1 ply ahead, but looking 2 plies ahead shows the opponent can make it −10.")}</text>`;
  s += `</svg>`;
  writeFileSync(`${OUT}/lookahead.svg`, s);
  console.log("lookahead.svg");
}

// ---------------- 終盤の読み切り ----------------
{
  const W = 940, H = 250;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d"><title id="t">${T("ゲームの進みと、AIの考え方", "How the game goes, and how the AI thinks")}</title><desc id="d">${T("序盤・中盤は評価値と先読みで選ぶ。空きマスが少ない終盤は、最後まで全部ためして、最終的な石の差で選ぶ。", "In the opening and midgame, choose by score and lookahead. In the endgame, when few squares are empty, try everything to the end and choose by the final disc difference.")}</desc>`;
  s += `<rect width="${W}" height="${H}" rx="16" fill="${PAPER}"/>`;
  const x0 = 40, x1 = 900, y = 90, h = 54;
  const total = 32; // 空き 32 → 0（最初の4マスは置いてある）
  const px = (empties) => x0 + ((total - empties) / total) * (x1 - x0);
  s += `<rect x="${x0}" y="${y}" width="${px(11) - x0}" height="${h}" rx="10" fill="#FBE8EE" stroke="${ROSE2}" stroke-width="2"/>`;
  s += `<rect x="${px(11)}" y="${y}" width="${x1 - px(11)}" height="${h}" rx="10" fill="#E5EFE7" stroke="${SAGE}" stroke-width="2"/>`;
  s += `<text x="${(x0 + px(11)) / 2}" y="${y + 24}" text-anchor="middle" ${FONT} font-weight="700" font-size="20" fill="${INK}">${T("序盤・中盤", "Opening and midgame")}</text>`;
  s += `<text x="${(x0 + px(11)) / 2}" y="${y + 46}" text-anchor="middle" ${FONT} font-size="16" fill="#4F4956">${T("評価値（と、先読み）で選ぶ", "Choose by score (and lookahead)")}</text>`;
  s += `<text x="${(px(11) + x1) / 2}" y="${y + 24}" text-anchor="middle" ${FONT} font-weight="700" font-size="20" fill="${INK}">${T("終盤", "Endgame")}</text>`;
  s += `<text x="${(px(11) + x1) / 2}" y="${y + 46}" text-anchor="middle" ${FONT} font-size="15" fill="#4F4956">${T("最後まで全部ためす", "Try everything to the end")}</text>`;
  s += `<text x="${x0}" y="${y - 20}" ${FONT} font-size="16" fill="#6E6776">${T("対局のはじめ（空き 32）", "Start of the game (32 empty)")}</text>`;
  s += `<text x="${x1}" y="${y - 20}" text-anchor="end" ${FONT} font-size="16" fill="#6E6776">${T("おわり（空き 0）", "End (0 empty)")}</text>`;
  s += `<line x1="${px(11)}" y1="${y - 14}" x2="${px(11)}" y2="${y + h + 22}" stroke="${INK}" stroke-width="2" stroke-dasharray="5 4"/>`;
  s += `<text x="${px(11)}" y="${y + h + 46}" text-anchor="middle" ${FONT} font-weight="700" font-size="18" fill="${INK}">${T("空きマスが 11 以下（Lv.4 ラストスパートの場合）", "11 or fewer empty squares (for Lv.4 Last Spurt)")}</text>`;
  s += `<text x="${W / 2}" y="${H - 14}" text-anchor="middle" ${FONT} font-size="15" fill="#6E6776">${T("空きマスが少ないほど、手の組み合わせが少ないので、最後まで調べ切れます。", "The fewer the empty squares, the fewer the move combinations, so everything can be checked to the end.")}</text>`;
  s += `</svg>`;
  writeFileSync(`${OUT}/endgame.svg`, s);
  console.log("endgame.svg");
}

// ---------------- 盤を描く道具（相手の手の数・確定石の図） ----------------
// marks: Map(マス番号 → "opp"（相手が打てる場所）| "stable"（確定石）| "move"（いま打った場所））
function drawBoard(board, marks, x0, y0) {
  let s = `<g transform="translate(${x0},${y0})">`;
  s += `<rect x="-6" y="-6" width="${CELL * 6 + 12}" height="${CELL * 6 + 12}" rx="10" fill="${GREEN}" stroke="${SHADE}" stroke-width="2"/>`;
  for (let i = 0; i < 36; i++) {
    const r = Math.floor(i / 6), c = i % 6;
    s += `<rect x="${c * CELL}" y="${r * CELL}" width="${CELL}" height="${CELL}" fill="none" stroke="#4F6B58" stroke-opacity="0.45" stroke-width="1"/>`;
  }
  for (let i = 0; i < 36; i++) {
    const r = Math.floor(i / 6), c = i % 6, cx = c * CELL + CELL / 2, cy = r * CELL + CELL / 2;
    const m = marks.get(i);
    if (board[i] !== 0) {
      const white = board[i] === -1;
      s += `<circle cx="${cx}" cy="${cy}" r="${CELL * 0.38}" fill="${white ? "#FFFDF7" : "#26232A"}" stroke="${white ? "#2A2730" : "#000"}" stroke-width="1.5"/>`;
      if (m === "stable") s += `<circle cx="${cx}" cy="${cy}" r="${CELL * 0.38 + 3}" fill="none" stroke="#A58CC4" stroke-width="5"/>`;
      if (m === "move") s += `<circle cx="${cx}" cy="${cy}" r="${CELL * 0.38 + 3}" fill="none" stroke="${ROSE}" stroke-width="4" stroke-dasharray="6 4"/>`;
    } else if (m === "opp") {
      s += `<circle cx="${cx}" cy="${cy}" r="${CELL * 0.3}" fill="#7C9CC8" fill-opacity="0.9" stroke="#fff" stroke-width="2"/>`;
    }
  }
  return s + `</g>`;
}
const ownersOf = (board, color) => board.map((v) => (v === color ? 1 : 0));

// ---------------- 相手の手の数 ----------------
{
  const rng = mulberry32(7);
  let found = null;
  for (let g = 0; g < 6000 && !found; g++) {
    const b = E.initialBoard();
    let turn = 1;
    const plies = 9 + Math.floor(rng() * 10);
    let ok = true;
    for (let p = 0; p < plies; p++) {
      let mv = E.legalMoves(b, turn);
      if (!mv.length) { turn = -turn; mv = E.legalMoves(b, turn); if (!mv.length) { ok = false; break; } }
      E.applyMove(b, mv[Math.floor(rng() * mv.length)], turn);
      turn = -turn;
    }
    if (!ok || turn !== 1) continue;
    const cands = E.legalMoves(b, 1).map((m) => { const nb = b.slice(); E.applyMove(nb, m, 1); return { m, nb, their: E.legalMoves(nb, -1) }; });
    const lo = cands.filter((c) => c.their.length <= 2), hi = cands.filter((c) => c.their.length >= 6);
    if (lo.length && hi.length) found = { a: lo[0], b: hi[0] };
  }
  if (!found) throw new Error("相手の手の数の図：局面が見つからない");
  const W = 940, H = 424;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d"><title id="t">${T("相手の手の数：その手を打ったあとに、相手が打てる場所", "Opponent's mobility: the squares the opponent can play after your move")}</title><desc id="d">${T("同じ局面で、手Aのあとは相手が打てる場所が少なく、手Bのあとは多い。", "In the same position, the opponent has few places to play after Move A and many after Move B.")}</desc>`;
  s += `<rect width="${W}" height="${H}" rx="16" fill="${PAPER}"/>`;
  const label = (x, t) => `<text x="${x}" y="34" ${FONT} font-weight="700" font-size="22" fill="${INK}">${t}</text>`;
  s += label(40, T("手A：打ったあと", "After Move A")) + label(520, T("手B：打ったあと", "After Move B"));
  const mk = (c) => { const mk = new Map(c.their.map((i) => [i, "opp"])); mk.set(c.m, "move"); return mk; };
  s += drawBoard(found.a.nb, mk(found.a), 40, 56) + drawBoard(found.b.nb, mk(found.b), 520, 56);
  const foot = (x, c) => `<text x="${x}" y="${H - 44}" ${FONT} font-size="19" fill="${INK}">${T("相手が打てる場所", "Places the opponent can play")} <tspan font-weight="700" fill="#4E73A8">${c.their.length}${T("か所", "")}</tspan></text>`;
  s += foot(40, found.a) + foot(520, found.b);
  s += `<text x="40" y="${H - 14}" ${FONT} font-size="16" fill="#4F4956">${T("青い丸が、相手（白）の打てる場所。少ないほど、相手は選べる手が少なく、困ります。", "Blue circles are the squares the opponent (White) can play. The fewer there are, the fewer choices the opponent has.")}</text>`;
  s += `</svg>`;
  writeFileSync(`${OUT}/mobility.svg`, s);
  // 図の数字は、AIのコードの move.theirMoves と同じ（student-api.js）
  console.log("mobility.svg", { A: [found.a.m, found.a.their.length], B: [found.b.m, found.b.their.length] });
}

// ---------------- 確定石 ----------------
{
  const rng = mulberry32(11);
  let found = null;
  const corners = [0, 5, 30, 35];
  for (let g = 0; g < 20000 && !found; g++) {
    const b = E.initialBoard();
    let turn = 1;
    const plies = 14 + Math.floor(rng() * 12);
    let ok = true;
    for (let p = 0; p < plies; p++) {
      let mv = E.legalMoves(b, turn);
      if (!mv.length) { turn = -turn; mv = E.legalMoves(b, turn); if (!mv.length) { ok = false; break; } }
      E.applyMove(b, mv[Math.floor(rng() * mv.length)], turn);
      turn = -turn;
    }
    if (!ok || turn !== 1) continue;
    for (const m of E.legalMoves(b, 1)) {
      if (!corners.includes(m)) continue;
      const nb = b.slice(); E.applyMove(nb, m, 1);
      const before = E.stableCounts(b)[0], after = E.stableCounts(nb)[0];
      if (before === 0 && after >= 4 && after <= 6) { found = { b, nb, m, before, after }; break; }
    }
  }
  if (!found) throw new Error("確定石の図：局面が見つからない");
  const W = 940, H = 424;
  const st = (board) => { const cells = E.stableCells(board); const mk = new Map(); cells.forEach((v, i) => { if (v && board[i] === 1) mk.set(i, "stable"); }); return mk; };
  const mkB = st(found.nb);
  mkB.set(found.m, mkB.get(found.m) ? "stable" : "move");
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d"><title id="t">${T("確定石：もう裏返されない石", "Stable discs: discs that can never be flipped")}</title><desc id="d">${T("角を取る前は、黒の確定石はない。角を取ると、角から続く石が確定石になる。", "Before taking the corner, Black has no stable discs. After taking it, the discs running out from the corner become stable.")}</desc>`;
  s += `<rect width="${W}" height="${H}" rx="16" fill="${PAPER}"/>`;
  const label = (x, t) => `<text x="${x}" y="34" ${FONT} font-weight="700" font-size="22" fill="${INK}">${t}</text>`;
  s += label(40, T("角を取る前", "Before taking the corner")) + label(520, T("角を取ったあと", "After taking the corner"));
  const markA = new Map([[found.m, "opp"]]);
  s += drawBoard(found.b, markA, 40, 56) + drawBoard(found.nb, mkB, 520, 56);
  s += `<text x="40" y="${H - 44}" ${FONT} font-size="19" fill="${INK}">${T("黒の確定石", "Black's stable discs")} <tspan font-weight="700" fill="#7A5FA3">${found.before}${T("個", "")}</tspan>${T("（青い丸：これから打つ角）", " (blue circle: the corner to play)")}</text>`;
  s += `<text x="520" y="${H - 44}" ${FONT} font-size="19" fill="${INK}">${T("黒の確定石", "Black's stable discs")} <tspan font-weight="700" fill="#7A5FA3">${found.after}${T("個", "")}</tspan></text>`;
  s += `<text x="40" y="${H - 14}" ${FONT} font-size="16" fill="#4F4956">${T("紫のわくの石が、確定石（もう裏返されない石）。角から同じ色が続く辺や、まわりが埋まった石です。", "Purple ring = stable (can never be flipped): runs of one colour from a corner, and fully surrounded discs.")}</text>`;
  s += `</svg>`;
  // 図の数字を、エンジンの数え方と照らす
  if (mkB.size < found.after) throw new Error("確定石の数が合わない");
  writeFileSync(`${OUT}/stable.svg`, s);
  console.log("stable.svg", { move: found.m, before: found.before, after: found.after });
}
