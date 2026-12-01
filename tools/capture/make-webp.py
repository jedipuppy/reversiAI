# コマ撮りの jpg と、撮った png から、サイト用の WebP を作る。
#   使い方: python tools/capture/make-webp.py 入力先 出力先
import glob, os, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)

def animate(d, out, width, dur, q):
    fs = sorted(glob.glob(f"{src}/{d}/f*.jpg"))
    ims = []
    for f in fs:
        im = Image.open(f).convert("RGB")
        ims.append(im.resize((width, round(im.height * width / im.width)), Image.LANCZOS))
    ims[0].save(f"{dst}/{out}", save_all=True, append_images=ims[1:], duration=dur, loop=0, quality=q, method=6)

def still(name, width):
    im = Image.open(f"{src}/{name}.png").convert("RGB")
    im.resize((width, round(im.height * width / im.width)), Image.LANCZOS).save(f"{dst}/{name}.webp", quality=86, method=6)

animate("lab", "app-lab-evolve.webp", 980, 240, 72)
animate("mission", "app-mission-run.webp", 940, 170, 82)
for name, w in {"app-main": 1500, "app-breakdown": 1500, "app-missions": 900, "app-samples": 900, "app-lab": 1200, "app-lab-nn": 1200, "app-lab-edge": 1200, "app-tournament": 1200, "app-worksheet": 900}.items():
    if os.path.exists(f"{src}/{name}.png"):
        still(name, w)
