// 自動生成: node tools/lv6/fit.mjs （手で編集しない）
// 場所の種類（6×6 は6つ：A1（角）、B1、C1、B2（角のななめ）、C2、C3。8×8 は10個）。ほかの材料は、engine/samples.js の AI6 を見る。
export default {
 "meta": {
  "description": "evaluation weights of sample AI 6 (Meijin), least-squares fit to final disc difference of self-play games",
  "files": [
   "d1r.bin"
  ],
  "positions": 3572317,
  "commit": "7f04162"
 },
 "phases": [
  {
   "minEmpties": 41,
   "cells": [
    11,
    8.5,
    1.8,
    0.2,
    1.3,
    -0.3,
    0.4,
    0.9,
    0,
    -0.3
   ],
   "mobility": 0.8,
   "frontier": -1.6,
   "xsquare": -9.2,
   "csquare": -8.3,
   "edge": -0.3,
   "bias": -2.9
  },
  {
   "minEmpties": 27,
   "cells": [
    5.8,
    1.2,
    1.4,
    0.7,
    4,
    0,
    0.4,
    0.8,
    0,
    -0.3
   ],
   "mobility": 0.7,
   "frontier": -1.3,
   "xsquare": -10.8,
   "csquare": -1.4,
   "edge": 0.9,
   "bias": -2.1
  },
  {
   "minEmpties": 9,
   "cells": [
    2.8,
    0.4,
    0.3,
    0.5,
    2.2,
    0.1,
    0.5,
    0.5,
    0.3,
    0.1
   ],
   "mobility": 1.5,
   "frontier": -1,
   "xsquare": -7.4,
   "csquare": -0.9,
   "edge": 1.2,
   "bias": -1.3
  }
 ]
};
