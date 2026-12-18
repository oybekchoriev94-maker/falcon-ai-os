"""tinyasr o'zbek modeli Turkcha-lotin harflar bilan yozadi (ş, ç, ö, ğ). Tizimimiz esa
standart o'zbek lotinini kutadi: sh, ch, o', g'. Bu modul shuni tenglashtiradi."""

_APOS = "ʻʼ‘’`´′"

_MAP = {
    "ş": "sh", "Ş": "Sh",
    "ç": "ch", "Ç": "Ch",
    "ö": "o'", "Ö": "O'",
    "ğ": "g'", "Ğ": "G'",
}


def normalize_orthography(text: str) -> str:
    out = []
    for ch in text:
        if ch in _MAP:
            out.append(_MAP[ch])
        elif ch in _APOS:
            out.append("'")
        else:
            out.append(ch)
    return "".join(out)
