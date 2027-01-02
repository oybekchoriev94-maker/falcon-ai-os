// ============================================================
// Tekshiruvlar (UZI, rentgen, tahlil, EKG, fizioterapiya): bemor o'zbekcha
// aytadi, katalogda esa nom ko'pincha ruscha. Shu jadval ikkalasini bog'laydi.
// Qidiruv fold() dan o'tgan matnda: q → k, x → h, apostrofsiz, qo'sh harf bitta.
// ============================================================
import { fold } from './voice-booking.js';

export const DEPTS = {
  uzi: { cat: 'uzi', specialty: 'uzi', label: 'UZI', re: /\b(uzi|uze|uz i|uzays)|ultra ?tovush|\boziga yozdir/,
    ask: "Qaysi UZI kerak: homiladorlik, qorin bo'shlig'i, kichik chanoq, qalqonsimon bez yoki boshqasimi?" },
  rentgen: { cat: 'rentgen', specialty: 'rentgen', label: 'rentgen', re: /r[ei]nt?gen|ren?gt?en|\br[aei]n(g|j|ch)(in|ni|en)|urografi|fistulografi|salpingografi/,
    ask: "Qaysi a'zoning rentgeni kerak? Masalan: ko'krak qafasi, tizza yoki bel." },
  lab: { cat: 'laboratoriya', specialty: 'laborant', label: 'tahlil', re: /tahlil|analiz|laborator|laborant/,
    ask: "Qaysi tahlil kerak? Masalan: qonning umumiy tahlili, siydik tahlili yoki qand." },
  ekg: { cat: 'ekg', specialty: 'ekg', label: 'EKG', re: /\bekg|\be ka ge\b|kardiogram/ },
  fizio: { cat: 'fizioterapiya', specialty: 'fizioterapevt', label: 'fizioterapiya', re: /fizio|elektroforez|magnit|parafin|zari?b tolkin|udarno/ },
};

// [bo'lim, katalogdagi nom, aytiladigan nom (null = serviceLabel), bemor so'zlari]
// `alone` — bo'lim nomi aytilmasa ham shu so'zning o'zi yetadi
const T = (dept, name, say, re, alone = false) => ({ dept, name, say, re, alone });
export const EXAMS = [
  T('uzi', /^1 organ$/, "bitta a'zo UZIsi", /bit+a azo|buyrak/),
  T('uzi', /^beremennost$/, 'homiladorlik UZIsi', /homila|beremen|skrining/),
  T('uzi', /dvoynya/, 'egizak homiladorlik UZIsi', /egizak|dvoyn/),
  T('uzi', /troynya/, 'uch egizak homiladorlik UZIsi', /uch egizak|uchta bola|troyn/),
  T('uzi', /dopler/, 'homiladorlik UZIsi doppler bilan', /do?pler/),
  T('uzi', /^bryushnaya/, "qorin bo'shlig'i UZIsi", /korin|jigar|oshkozon|ot pufa|taloh/),
  T('uzi', /^follikulometr/, 'follikulometriya', /folikul|folikulo|ovulya/, true),
  T('uzi', /^maliy taz/, 'kichik chanoq UZIsi', /chanok|bachadon|tuhumdon|ginekolog|malyy? taz|malen\w* taz/),
  T('uzi', /^molochnaya/, "ko'krak bezi UZIsi", /kokrak|sut bez|mamar/),
  T('uzi', /^prostata/, 'prostata UZIsi', /prostat/),
  T('uzi', /^shitovid/, 'qalqonsimon bez UZIsi', /kalkon|bukok|shitovid|shchitovid/),

  T('rentgen', /^bel umurtqasi/, 'bel umurtqasi rentgeni', /\bbel(im|ing|i)?(ni|ga)?\b|poyasnic/),
  T('rentgen', /^bo'yin/, "bo'yin umurtqasi rentgeni", /boyin/),
  T('rentgen', /^boldir/, 'boldir suyagi rentgeni', /^(?!.*oshik).*boldir/),
  T('rentgen', /^bosh /, 'bosh rentgeni', /\bbosh(im|ing|i)?(ni|ga)?\b|kalla/),
  T('rentgen', /^burun/, "burun bo'shlig'i rentgeni", /burun|gaymor/),
  T('rentgen', /^elka/, "yelka bo'g'imi rentgeni", /\by?elka/),
  T('rentgen', /^kaft/, 'qo\'l kafti rentgeni', /^(?!.*oyok).*(kaft|barmok|kol panja|bilak)/),
  T('rentgen', /^ko'krak/, "ko'krak qafasi rentgeni", /kokrak|opka|kovurga|flyuro|flyuoro/),
  T('rentgen', /^o'mrov/, "o'mrov suyagi rentgeni", /[ou]mrov/),
  T('rentgen', /^oshiq/, "oshiq-boldir bo'g'imi rentgeni", /oshik|topik/),
  T('rentgen', /^oyoq/, 'oyoq kafti rentgeni', /oyok (kaft|panja|barmo)|tovon/),
  T('rentgen', /^qorin/, "qorin bo'shlig'i rentgeni", /korin|oshkozon/),
  T('rentgen', /^son chanoq/, "son-chanoq bo'g'imi rentgeni", /chanok|\bson(im|ing|i)?(ni|ga)?\b/),
  T('rentgen', /^tirsak/, 'tirsak rentgeni', /tirsak/),
  T('rentgen', /^tizza/, "tizza bo'g'imi rentgeni", /\btiz(a\w*)?\b/),
  T('rentgen', /^antigrat/, 'antegrad rentgenografiya', /ant[ie]grad|antigrat/, true),
  T('rentgen', /^fistulo/, 'fistulografiya', /fistulo/, true),
  T('rentgen', /^gistro/, 'gisterosalpingografiya', /salpingo|giste?ro|bachadon nay|nay otkazuvch/, true),
  T('rentgen', /^kontrastli urografiya/, 'kontrastli urografiya', /urografi|kontrast/, true),
  T('rentgen', /^miksion/, 'miksion urografiya', /miksion|miks n?urograf/, true),

  T('lab', /^qonning umumiy/i, 'qonning umumiy tahlili', /kon\w* umumiy|umumiy kon|kon (tahlil|analiz|topshir)/, true),
  T('lab', /^siydik/i, 'siydik tahlili', /siydik|peshob|mocha/, true),
  T('lab', /^qon gurux/i, 'qon guruhi va rezus faktor', /kon guruh|gruh?a kro|rezus/, true),
  T('lab', /: saxar$/i, 'qondagi qand', /\bkand(i|ni)?\b|shakar|glyukoz|sahar/, true),
  T('lab', /xolesterin/i, 'xolesterin', /holester/, true),
  T('lab', /: obshiy bilirubin/i, 'umumiy bilirubin', /bilirubin/, true),
  T('lab', /: pryamoy bilirubin/i, "bog'langan bilirubin", /boglangan bilirubin|pryamo\w* bilirubin/, true),
  T('lab', /nepryamoy bilirubin/i, "bog'lanmagan bilirubin", /boglanmagan bilirubin|neprya\w* bilirubin/, true),
  T('lab', /: alat$/i, 'A L T', /\balat\b|\balt(i)?\b|a el te/, true),
  T('lab', /: asat$/i, 'A S T', /\basat\b|\bast(a)?\b|a es te/, true),
  T('lab', /: temir/i, 'qondagi temir', /\btemir/, true),
  T('lab', /: kaliy/i, 'kaliy', /\bkaliy/, true),
  T('lab', /: (kaltsiy|calsiy)/i, 'kalsiy', /kalsiy|kaltsiy|kalciy/, true),
  T('lab', /mochevina/i, 'mochevina', /mochevin/, true),
  T('lab', /kreatinin/i, 'kreatinin', /kreatin|kreditin/, true),
  T('lab', /obshiy belok/i, 'umumiy oqsil', /oksil|\bbelok/, true),
  T('lab', /prolaktin/i, 'prolaktin gormoni', /prolaktin/, true),
  T('lab', /testosteron/i, 'testosteron gormoni', /testosteron/, true),
  T('lab', /estradiol/i, 'estradiol gormoni', /estradiol/, true),
  T('lab', /progesteron/i, 'progesteron gormoni', /progesteron/, true),
  T('lab', /\(fsh\)/i, 'F S G gormoni', /\bfsg\b|\bfsh\b|\bfg gormon|ef es ge|folikulostimul/, true),
  T('lab', /\(lh\)/i, 'L G gormoni', /\blg\b|\blh\b|el ge\b|lyutein/, true),
  T('lab', /ganadotropin/i, 'xorionik gonadotropin', /gonadotrop|ganadotrop|\bhgch\b|\bhcg\b|homiladorlik testi/, true),
  T('lab', /(: t 3|\(t3\))/i, 'T uch gormoni', /\bt ?3\b|\bte uch\b/, true),
  T('lab', /(: t 4|\(t4\))/i, "T to'rt gormoni", /\bt ?4\b|\bte tort\b|tiroksin/, true),
  T('lab', /gepatit c/i, 'gepatit S tahlili', /gepatit (c|s|se|si)\b|\bhcv\b/, true),
  T('lab', /gepatit v/i, 'gepatit B tahlili', /gepatit (b|be|v|ve)\b|hbsag/, true),
  T('lab', /\boiv\b/i, 'OIV tahlili', /\boiv\b|\boy va\b|\bvich\b|\bspid\b/, true),
  T('lab', /\brw\b/i, 'zaxm tahlili', /\bzahm|sifilis|\brw\b|er ve\b/, true),
  T('lab', /gerpes/i, 'gerpes tahlili', /gerpes/, true),
  T('lab', /rubella/i, 'qizilcha tahlili', /rubel|kizilcha|krasnuh/, true),
  T('lab', /toksoplazma/i, 'toksoplazma tahlili', /toksoplaz/, true),
  T('lab', /tsitomegalo/i, 'sitomegalovirus tahlili', /sitomegal|tsitomegal/, true),
  T('lab', /ureaplazma/i, 'ureaplazma tahlili', /ureaplaz/, true),
  T('lab', /xlamidiya/i, 'xlamidiya tahlili', /hlamidi/, true),
  T('lab', /\(achtv\)/i, 'qon ivishi, A Ch T V', /achtv|a che te ve|tromboplastin/, true),
  T('lab', /fibrinogen/i, 'fibrinogen', /fibrinogen/, true),
  T('lab', /\(mno\)/i, 'qon ivishi, M N O', /\bmno\b|em en o/, true),
  T('lab', /protrombinoviy/i, 'protrombin indeksi', /protrombin/, true),
  T('lab', /protrombinovoe/i, 'protrombin vaqti', /protrombin vakt/, true),
  T('lab', /\(tt\)/i, 'trombin vaqti', /\btrombin/, true),
  T('lab', /\(vsk\)/i, "qon ivish vaqti", /ivish|koagulogram/, true),
  T('lab', /antistreptolizin/i, 'antistreptolizin', /streptoliz|\baslo\b/, true),
  T('lab', /revmatoidniy/i, 'revmatoid faktor', /revmato|revmoprob/, true),
  T('lab', /\bhe4\b/i, 'HE to\'rt onkomarkeri', /\bhe ?4\b|he tort/, true),
  T('lab', /\bpsa\b/i, 'PSA onkomarkeri', /\bpsa\b|pe es a|\bpesa\b/, true),
  T('lab', /\bscc\b/i, 'SCC onkomarkeri', /\bsc\b|es se se|bachadon boyni/, true),
  T('lab', /\(sea\)/i, 'rak-embrion antigeni', /e?mbrion|bryon|\bsea\b|\brea\b/, true),
  T('lab', /^sa 15-3/i, "sut bezi onkomarkeri", /15 3|on besh uch|sut bez/, true),
  T('lab', /sa 125/i, 'tuxumdon onkomarkeri', /125|yuz yigirma besh|tuhumdon onko/, true),

  T('ekg', /^ekg$/i, 'EKG', /./),
  T('fizio', /^elektroforez/i, 'elektroforez', /elektroforez/, true),
  T('fizio', /^magnito/i, 'magnit bilan davolash', /magnit/, true),
  T('fizio', /^parafina/i, 'parafin bilan davolash', /parafin/, true),
  T('fizio', /^udarno/i, "zarb to'lqinli davolash", /zari?b tolkin|udarno/, true),
  T('fizio', /^uzd terapiya/i, 'ultratovush bilan davolash', /uzd|ultra ?tovush bilan davo/, true),
];

const sameName = (e, name) => new RegExp(e.name.source, 'i').test(name);
// Telefonda uzun atamalar buzilib eshitiladi ("fillinogen", "protromin") —
// aniq mos kelmasa, shu so'zlarga yaqinligi tekshiriladi
const LONG = {
  follikulometriya: 'folikulometriya', fistulografiya: 'fistulografiya', gisterosalpingografiya: 'gisterosalpingografiya',
  'kontrastli urografiya': 'kontrast', 'miksion urografiya': 'miksion', 'prostata UZIsi': 'prostata',
  xolesterin: 'holesterin', 'umumiy bilirubin': 'bilirubin', mochevina: 'mochevina', kreatinin: 'kreatinin',
  'prolaktin gormoni': 'prolaktin', 'testosteron gormoni': 'testosteron', 'estradiol gormoni': 'estradiol',
  'progesteron gormoni': 'progesteron', 'xorionik gonadotropin': 'gonadotropin', 'toksoplazma tahlili': 'toksoplazma',
  'sitomegalovirus tahlili': 'sitomegalovirus', 'ureaplazma tahlili': 'ureaplazma', 'xlamidiya tahlili': 'hlamidiya',
  fibrinogen: 'fibrinogen', 'protrombin vaqti': 'protrombin', 'trombin vaqti': 'trombin', antistreptolizin: 'antistreptolizin',
  'revmatoid faktor': 'revmatoid', 'rak-embrion antigeni': 'embrion', elektroforez: 'elektroforez',
  'magnit bilan davolash': 'magnitoterapiya', 'parafin bilan davolash': 'parafinoterapiya',
};

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(next[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = next;
  }
  return prev[b.length];
}

/** Gapdagi so'z (yoki yonma-yon ikki so'z) atamaga yetarlicha yaqinmi */
function sounds(text, word) {
  const key = fold(word);
  const limit = Math.floor(key.length / 5);
  const w = text.split(' ');
  return [...w, ...w.slice(1).map((x, i) => w[i] + x)].some((x) => x.length >= key.length - limit
    && [key.length - 1, key.length, key.length + 1].some((n) => distance(x.slice(0, n), key) <= limit));
}

const row = (service) => EXAMS.find((e) => sameName(e, service.name));

/** Xizmatning aytiladigan o'zbekcha nomi (tekshiruv bo'lmasa — null) */
export const examName = (name) => row({ name })?.say ?? null;

/**
 * Gapdan tekshiruvni topadi. `within` — Aziza hozirgina "qaysi rentgen?" deb
 * so'ragan bo'lim. Natija: null yoki { dept, list: [katalog xizmatlari] }
 */
export function findExam(text, services, within = null) {
  const t = fold(text);
  const catalogRow = (e) => services.find((s) => !s.is_consultation && sameName(e, s.name));
  let dept = Object.keys(DEPTS).find((k) => DEPTS[k].re.test(t));
  // "ultratovush bilan davolash" — UZI emas, fizioterapiya
  if (/bilan davo/.test(t)) dept = 'fizio';
  const scope = dept || within;
  let rows = EXAMS.filter((e) => (scope ? e.dept === scope : e.alone) && e.re.test(t));
  if (!rows.length && within && dept === undefined) rows = EXAMS.filter((e) => e.alone && e.re.test(t));
  if (!rows.length && dept && !['ekg', 'fizio'].includes(dept)) rows = EXAMS.filter((e) => e.alone && e.re.test(t));
  if (!rows.length) rows = EXAMS.filter((e) => LONG[e.say] && (!scope || e.dept === scope) && sounds(t, LONG[e.say]));
  if (!rows.length && /gepatit/.test(t)) rows = EXAMS.filter((e) => /gepatit/.test(e.say));
  // Aniqrog'i ustun: "uch egizak" > "egizak" > "homiladorlik"
  const has = (re) => rows.some((e) => re.test(e.say));
  if (has(/^uch egizak/)) rows = rows.filter((e) => /^uch egizak/.test(e.say));
  else if (has(/^egizak|doppler/)) rows = rows.filter((e) => /^egizak|doppler/.test(e.say));
  if (has(/^miksion/)) rows = rows.filter((e) => /^miksion/.test(e.say));
  if (has(/bog'lan|protrombin vaqti/)) rows = rows.filter((e) => /bog'lan|protrombin vaqti/.test(e.say));
  if (has(/tuxumdon onko|sut bezi onko/)) rows = rows.filter((e) => /onko/.test(e.say));
  if (has(/A Ch T V|M N O/)) rows = rows.filter((e) => /A Ch T V|M N O/.test(e.say));
  const list = [...new Set(rows.map(catalogRow).filter(Boolean))];
  const found = dept || rows[0]?.dept;
  return found ? { dept: found, list } : null;
}
