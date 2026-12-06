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

`features.mjs` の材料の定義は、`engine/samples.js` の AI6 のコードと、同じにしてある（変えるときは、両方）。`tests/lv6-parity.test.mjs` が、AI6 のコードの評価と、評価の数字 × `features.mjs` の材料が、同じ値になることを確かめる。

## 8×8（試作）

環境変数 `LV6_SIZE=8` を付けると、同じ道具が 8×8 で動く（付けないときは 6×6）。段階の分け方・読む手数・読み切る範囲は、`assets/js/engine/lv6-config.js` に1か所だけ書いてあって、評価の数字を求める道具と、AI6 のコードが、同じ値を使う。

```
LV6_SIZE=8 node tools/lv6/datagen.mjs d1.bin 60000 20 native 1      # 約18分、357万局面（1局面 = 68バイト。リポジトリの外に置く）
LV6_SIZE=8 node tools/lv6/relabel.mjs d1.bin d1r.bin 14 20          # 空き14以下を、読み切った値に（約8分）
LV6_SIZE=8 node tools/lv6/fit.mjs d1r.bin                           # → assets/js/engine/lv6-weights-8.js（6×6 の lv6-weights.js は、上書きしない）
LV6_SIZE=8 node tools/ab.mjs AI6 AI5 100 18                         # 強さ：AI6 が AI5 に 0.995 ± 0.007（100局）。1手の時間は、平均 31ms、最悪 400ms
```

- 8×8 は、場所の種類が10個、段階が3つ（空き41以上、27〜40、26以下。26以下の段階は、空き9〜26の局面から求める）。
- 8×8 の1回目の評価は、手作りの評価表で3手読む打ち手（`native`）の対局だけから求めた。AI6 自身の対局で求め直す2回目は、していない（6×6 では、2回目以降で、強さがほとんど変わらなかった）。

## 8×8 の NN（機械学習）

8×8 の NN（`assets/models/nn-8-v1.js`。アプリでは「NN（機械学習・4手読み）」）は、AI6 の自己対戦の局面から学習した。6×6 の NN（`nn-v3.js`）は、そのまま。

```
LV6_SIZE=8 node tools/lv6/datagen.mjs d2.bin 24000 16 AI6 11            # 約40分、144万局面
LV6_SIZE=8 node tools/lv6/relabel.mjs d2.bin d2r.bin 14 8               # 空き14以下を、読み切った値に（約3分）
node tools/distill-nn.mjs d2r.bin v1.json --size 8 --epochs 12 --hidden 128 --hidden2 64   # 約8分
node tools/pack-nn.mjs v1.json "<データの説明>" --epochs 12 --size 8    # → assets/models/nn-8-v1.js
```

- 入力は 264 個（盤 128 ＋ 打てる場所 128 ＋ 空きの数の区切り 8。8×8 は、8つずつ区切る）。中間層は 128 → 64。読む手数は4手、空き12以下は読み切り（`ml-players.js` の `NN_EXACT_BY_SIZE`）。5手読みは強い（AI6 に 0.71）が、16スレッドで同時に動かしたとき、1手が平均 125ms・最悪 1.9 秒で、Lv.6 めいじん（平均 28ms・最悪 420ms）より、ずっと重い。6手読みは、さらに重い（ランダムなネットで、最悪 2.8 秒）。4手読みは、AI6 に 0.60 で、1手が平均 29ms・最悪 240ms（Lv.6 と同じ条件）なので、4手にした。
- 手作りの評価（`native`）の対局 328万局面で学習したもの（v0）は、AI6 とほぼ互角（0.52、200局）。AI6 の対局で学習したもの（v1）は、AI6 に 0.71、v0 に 0.70（どちらも 200局、先手・後手を入れ替え、最初の4手はランダム）。v1 を採用した。AI5 には 200局で全勝（5手読み）。
