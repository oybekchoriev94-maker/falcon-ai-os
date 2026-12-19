"""phrases-uz.txt dagi N-qatordan <papka>/NN.txt (to'g'ri matn) yaratadi.
Ishlatish: python scripts/stt-compare/make_refs.py audio/uz
Avval audioni 01.mp3, 02.mp3 ... nomlar bilan shu papkaga yozing (har biri shu tartibdagi gapni o'qisin)."""
import sys, pathlib
d = pathlib.Path(sys.argv[1]); d.mkdir(parents=True, exist_ok=True)
lines = [l.strip() for l in (pathlib.Path(__file__).parent / "phrases-uz.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
for i, l in enumerate(lines, 1):
    (d / f"{i:02d}.txt").write_text(l, encoding="utf-8")
print(f"{len(lines)} ta .txt yaratildi: {d}")
