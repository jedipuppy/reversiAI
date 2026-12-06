# 「使い方」の写真（PNG）を、サイト用の WebP にする。幅は 1200px まで（それより大きい写真だけ縮める）。
#   使い方: python tools/capture/make-howto-webp.py <PNGのフォルダ> <出力先=assets/img/howto>
#   出力のあとに、各ファイルの大きさ（幅×高さ）を表示する（HTML の width / height に書く）。
import glob, os, sys
from PIL import Image

src = sys.argv[1]
dst = sys.argv[2] if len(sys.argv) > 2 else "assets/img/howto"
os.makedirs(dst, exist_ok=True)
for f in sorted(glob.glob(f"{src}/*.png")):
    name = os.path.splitext(os.path.basename(f))[0]
    im = Image.open(f).convert("RGB")
    if im.width > 1200:
        im = im.resize((1200, round(im.height * 1200 / im.width)), Image.LANCZOS)
    out = f"{dst}/{name}.webp"
    im.save(out, quality=84, method=6)
    print(f"{name}.webp  {im.width}x{im.height}  {os.path.getsize(out) // 1024}KB")
