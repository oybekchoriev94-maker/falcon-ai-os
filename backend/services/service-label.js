// ============================================================
// Katalogdagi ruscha-lotincha nom → bemorga tushunarli o'zbekcha nom.
//
// Katalogdagi nom O'ZGARMAYDI (chek va hisobotlar DIGIMED bilan mos
// qolishi kerak) — bu faqat bemorga ko'rsatiladigan yozuv. Ro'yxatda
// yo'q nom o'z holicha chiqadi.
// ============================================================

const EXACT = {
  // UZI
  '1 organ': "Bitta a'zo UZI",
  beremennost: 'Homiladorlik UZI',
  'beremennost (dvoynya)': 'Homiladorlik UZI (egizak)',
  'beremennost (troynya)': 'Homiladorlik UZI (uch egizak)',
  'beremenost + dopler': 'Homiladorlik UZI + Doppler',
  'bryushnaya polost': "Qorin bo'shlig'i UZI",
  follikulometriya: 'Follikulometriya (tuxumdon UZI)',
  'maliy taz': 'Kichik chanoq UZI (bachadon va tuxumdonlar)',
  'molochnaya jeleza': "Ko'krak bezi UZI",
  prostata: 'Prostata UZI',
  'shitovidnaya jeleza': 'Qalqonsimon bez UZI',
  // Laboratoriya
  'qonning umumiy taxlili': 'Qonning umumiy tahlili',
  'siydikning umumiy taxlili': 'Siydikning umumiy tahlili',
  'qon guruxi rezus – faktor': 'Qon guruhi va rezus-faktor',
  'follikulostimuliruyushiy garmon(fsh)': 'Gormon: FSG',
  'lyuteiniziriuyushiygarmon (lh)': 'Gormon: LG',
};

const PARTS = {
  saxar: 'qand (glyukoza)', temir: 'temir', kaliy: 'kaliy', calsiy: 'kalsiy', kaltsiy: 'kalsiy',
  mochevina: 'mochevina', kreatinin: 'kreatinin', xolesterin: 'xolesterin', alat: 'ALT', asat: 'AST',
  'obshiy belok': 'umumiy oqsil', 'obshiy bilirubin': 'umumiy bilirubin',
  'pryamoy bilirubin': "bog'langan bilirubin", 'nepryamoy bilirubin': "bog'lanmagan bilirubin",
  'follikulostimuliruyushego (fsh)': 'FSG', 'lyuteiniziruyushiy (lh)': 'LG',
  'ganadotropin (hcg- xr)': 'xorionik gonadotropin (XGCH)', 'prolaktin (prl)': 'prolaktin',
  'testosteron (testosteron)': 'testosteron', 'estradiol (e2)': 'estradiol',
  'tiroksin obshiy (t3)': 'T3 (qalqonsimon bez)', 'tiroksin obshiy (t4)': 'T4 (qalqonsimon bez)',
  't 3': 'T3 (qalqonsimon bez)', 't 4': 'T4 (qalqonsimon bez)',
  'gepatit c anti- hcv (ekspress test)': 'gepatit C (ekspress test)',
  'gepatit v hbsag (ekspress test)': 'gepatit B (ekspress test)',
  'oiv (vich) (ekspess test)': 'OIV (ekspress test)', 'rw (ekspess test)': 'zaxm, RW (ekspress test)',
};

const PREFIX = {
  'bioximicheskie analizi krovi': 'Biokimyo', garmon: 'Gormon', 'gormonalnie issledovaniya': 'Gormon',
  'immunofermentnoe issledovanie': 'Infeksiya', torcn: 'TORCH infeksiya', koagulogramma: 'Qon ivishi',
  revmaproba: 'Revmoproba', onkomarker: 'Onkomarker',
};

export function serviceLabel(name) {
  const raw = String(name || '').trim();
  const key = raw.toLowerCase();
  if (EXACT[key]) return EXACT[key];
  const i = key.indexOf(':');
  const prefix = i > 0 && PREFIX[key.slice(0, i).trim()];
  if (!prefix) return raw;
  return `${prefix}: ${PARTS[key.slice(i + 1).trim()] || raw.slice(i + 1).trim()}`;
}
