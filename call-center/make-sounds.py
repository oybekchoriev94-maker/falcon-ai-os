"""Call-markaz ovozlarini yasaydi (narx yoki matn o'zgarsa qayta yuriting).

    pip install gapiring "tokenizers<0.23"     # Python 3.10-3.12, ffmpeg kerak
    python call-center/make-sounds.py            # hammasi
    python call-center/make-sounds.py narxlar    # bittasi

Sonlarni SO'Z bilan yozing. "EKG" kabi qisqartmalarni to'liq yozing: telefonda
harflab o'qilgani noto'g'ri eshitiladi.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from gapiring import Gapiring

MATN = {
    'salom': "Assalomu alaykum! Oqtosh klinikasiga qo'ng'iroq qilganingiz uchun rahmat.",
    'menyu': "Shifokor qabuliga yozilish uchun birni bosing. Xizmatlar narxi uchun ikkini bosing. Manzil va ish vaqti uchun uchni bosing. Xodim bilan gaplashish uchun kutib turing.",
    'ulayapmiz': "Hozir sizni xodimimizga ulaymiz. Iltimos, kutib turing.",
    'band': "Kechirasiz, xodimlarimiz hozir band. Iltimos, biroz kutib turing.",
    'notogri': "Kechirasiz, bunday bo'lim yo'q.",
    'javobsiz': "Kechirasiz, hozir xodimlarimiz band. Raqamingizni saqlab qoldik, o'zimiz sizga qo'ng'iroq qilamiz. Agar ahvol og'ir bo'lsa, darhol bir yuz uchga qo'ng'iroq qiling.",
    'javobsiz-yashirin': "Kechirasiz, hozir xodimlarimiz band. Raqamingiz yashirin bo'lgani uchun o'zimiz qo'ng'iroq qila olmaymiz. Iltimos, birozdan keyin qayta qo'ng'iroq qiling. Agar ahvol og'ir bo'lsa, darhol bir yuz uchga qo'ng'iroq qiling.",
    'manzil': "Klinikamiz Surxondaryo viloyati, Termiz tumani, Quyoshli yurt mahallasida joylashgan. Kecha-yu kunduz, dam olish kunlarisiz ishlaymiz.",
    'narxlar': "Reproduktolog qabuli ikki yuz ming so'm. Urolog va xirurg qabuli sakson ming so'm. Homiladorlik ultratovush tekshiruvi sakson ming so'm. Umumiy qon tahlili oltmish besh ming so'm. Elektrokardiogramma ellik besh ming so'm. Rentgen to'qson ming so'm. Boshqa xizmatlar narxini xodimimizdan so'rang.",
}

OUT = Path(__file__).parent / 'sounds'
FILTER = 'highpass=f=200,lowpass=f=3600,loudnorm=I=-19:TP=-3,apad=pad_dur=0.3'

tts = Gapiring()
for name in sys.argv[1:] or MATN:
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / 'raw.wav'
        tts.save(str(raw), MATN[name], voice='f1', role='assistant_formal', manner='warm')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(raw), '-af', FILTER, '-ar', '8000', '-ac', '1',
                        '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', str(OUT / f'{name}.wav')],
                       check=True)
    print(name, flush=True)
