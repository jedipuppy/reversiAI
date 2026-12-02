# Lv.6（めいじん）の評価の作り方

Lv.6 の評価の数字（`assets/js/engine/lv6-weights.js`）は、自己対戦の記録から、最小2乗法で求めている。

1. **データを作る**（`datagen.mjs`）：打つ人どうしで対戦して、各局面と「その対局の最後の石数差」をためる。
   - 1回目は、手作りの評価表で3手読む打ち手（`native`）。
   - 2回目以降は、そのとき作った Lv.6 自身（`AI6`）。「いまの最善のAIで打った対局」の結果から、次の評価を求める（2回目と3回目で、強さは、ほとんど変わらなかった）。
   ```
   node tools/lv6/datagen.mjs data1.bin 100000 22 native 1
   node tools/lv6/fit.mjs data1.bin                      # → lv6-weights.js（これで AI6 が動く）
   node tools/lv6/datagen.mjs data2.bin 60000 22 AI6 7
   node tools/lv6/fit.mjs data2.bin,data1.bin
   ```
2. **評価の数字を求める**（`fit.mjs`）：場所の種類ごとの点数、打てる手の数の差、空きマスに面した石、角のそばの危ない場所（2種類）、辺で角からつながった石。序盤（空き22以上）と中盤（空き13〜21）で、別々に求める。
3. **強さを確かめる**（`../ab.mjs`）：`node tools/ab.mjs AI6 古いAI.js 800 20`。標準誤差は、800局で約0.018。

`features.mjs` の材料の定義は、`engine/samples.js` の AI6 のコードと、同じにしてある（変えるときは、両方）。
