// ============================================================
// STT tushirib qoldirgan apostroflarni tibbiy so'zlarda tiklash.
//
// NEGA: jonli sinovda (2026-12) STT "o'" va "g'" dagi apostrofni yozmadi: "tugruq", "ogriq", "Boyi 165",
// "ozi keldi". Model shundan "tugriq" degan tashxis yozdi — bu 003-formaga va chop etilgan kartaga tushadi.
//
// XAVFSIZLIK: erkin taxmin yo'q — faqat quyidagi ro'yxat. Boshqa ma'nosi bor so'zlar ("ot", "ong", "on")
// ATAYLAB kiritilmagan. Apostrofi bor so'zga tegilmaydi, shuning uchun qayta qo'llash natijani o'zgartirmaydi.
// ============================================================

// So'z BOSHI bo'yicha (qo'shimchalar saqlanadi: "ogriqlar" -> "og'riqlar")
const STEMS = [
  ['tugruq', "tug'ruq"], ['tugriq', "tug'ruq"], ['tugil', "tug'il"], ['tolgoq', "to'lg'oq"],
  ['ogri', "og'ri"], ['ogir', "og'ir"], ['togri', "to'g'ri"], ['kokrak', "ko'krak"], ['kozgu', "ko'zgu"],
  ['korik', "ko'rik"], ['korildi', "ko'rildi"], ['korsat', "ko'rsat"], ['kotaril', "ko'taril"],
  ['yotal', "yo'tal"], ['yoqot', "yo'qot"], ['yollanma', "yo'llanma"], ['opka', "o'pka"],
  ['kongil', "ko'ngil"], ['bogim', "bo'g'im"], ['boyin', "bo'yin"], ['boglam', "bog'lam"],
  ['songgi', "so'nggi"], ['ozgar', "o'zgar"], ['ozbek', "o'zbek"], ['qoshimcha', "qo'shimcha"],
  ['qoyildi', "qo'yildi"], ['olcham', "o'lcham"], ['olchov', "o'lchov"], ['soglom', "sog'lom"],
];

// Faqat AYNAN shu so'z
const EXACT = {
  ozi: "o'zi", yoq: "yo'q", kop: "ko'p", orta: "o'rta", ortacha: "o'rtacha", togonoq: "to'g'onoq",
};

const withCase = (orig, fixed) =>
  (orig[0] === orig[0].toUpperCase() ? fixed[0].toUpperCase() + fixed.slice(1) : fixed);

/** "Bemorda ogriq, boyi 165" -> "Bemorda og'riq, bo'yi 165". Kirill matn va noma'lum so'zlar o'zgarmaydi. */
export function restoreUzbekApostrophes(text) {
  return String(text ?? '')
    // "boyi" faqat o'lchov sifatida (yonida raqam) — boshqa ma'nosi ham bor
    .replace(/(?<![\p{L}'’ʻʼ‘`])([Bb])oyi(?=\s*[:,-]?\s*\d)/gu, "$1o'yi")
    .replace(/(?<![\p{L}'’ʻʼ‘`])[A-Za-z]{3,}(?![\p{L}'’ʻʼ‘`])/gu, (w) => {
      const low = w.toLowerCase();
      if (Object.hasOwn(EXACT, low)) return withCase(w, EXACT[low]);
      const hit = STEMS.find(([bad]) => low.startsWith(bad));
      return hit ? withCase(w, hit[1]) + w.slice(hit[0].length) : w;
    })
    // Ikkinchi g' alohida tushib qoladi: "og'rigi" -> "og'rig'i" ("og'riq" ga tegmaydi)
    .replace(/([Oo]g'ri)g(?=[ia])/g, "$1g'");
}
