/**
 * Aziza AI «Oltin Baza» Seed Script
 * 25 ta asosiy tibbiy qoidalar, UZI/tahlil tayyorgarligi, haftalik skrininglar,
 * triaj xavf darajalari (slang) va eng ko'p so'raladigan savollar (FAQ).
 */
import 'dotenv/config';
import { connectPg, unsafeQuery } from '../backend/db.js';

export const AZIZA_GOLDEN_KNOWLEDGE_BASE = [
  // ==========================================
  // 1. PREP_RULES: UZI va Tahlillarga Tayyorgarlik
  // ==========================================
  {
    category: 'prep_rules',
    title: '1-trimestr UZI (11–13 hafta skriningi) ga tayyorgarlik',
    keywords: ['uzi', 'tayyorgarlik', '1-skrining', 'birinchi skrining', '11 hafta', '12 hafta', '13 hafta', 'suv ichish', 'qovuq', 'qorin tosh', 'uzi tayyorgarlik'],
    content: "1-skrining UZI (11–13 haftada) odatda transabdominal (qorin ustidan) o'tkaziladi. Tekshiruvdan 40-50 daqiqa oldin 2-3 stakan gazsiz toza suv ichib, qovuqni o'rtacha to'ldirish tavsiya etiladi (homila va yoqa bo'shlig'i tiniqroq ko'rinishi uchun). Tekshiruv oldidan yengil nonushta qilish mumkin, mutlaqo och qolish shart emas.",
    triage_hint: 'green'
  },
  {
    category: 'prep_rules',
    title: '2- va 3-trimestr Anatomik Doppler UZI ga tayyorgarlik',
    keywords: ['uzi', 'tayyorgarlik', 'doppler', '2-skrining', '3-skrining', '20 hafta', '32 hafta', 'qon oqimi', 'uzi tayyorgarlik', 'anatomik uzi'],
    content: "2- va 3-skrining (18-21 va 30-34 hafta) UZI va Doppler tekshiruvida qovuqni to'ldirish talab etilmaydi, chunki homila yetarli miqdordagi homila oldi suvlari bilan o'ralgan. Qorin dam bo'lishini kamaytirish uchun tekshiruvdan 1 kun oldin gaz hosil qiluvchi mahsulotlar (dukkaklilar, xom karam, gazli ichimliklar)ni cheklash maqsadga muvofiq.",
    triage_hint: 'green'
  },
  {
    category: 'prep_rules',
    title: 'Umumiy va biokimyoviy qon tahlillariga tayyorgarlik',
    keywords: ['qon', 'tahlil', 'tayyorgarlik', 'qon tahlili', 'biokimyo', 'gemoglobin', 'och qoringa', 'analiz', 'qon topshirish', 'skrining qon'],
    content: "Umumiy va biokimyoviy qon tahlillari hamda skrining qon tekshiruvlari ertalab och qoringa topshiriladi (oxirgi ovqatlanishdan kamida 8 soat o'tgan bo'lishi kerak). Tahlildan oldin 1 stakan toza gazsiz suv ichish qon quyuqlashmasligi va tahlil aniq chiqishiga yordam beradi.",
    triage_hint: 'green'
  },
  {
    category: 'prep_rules',
    title: 'Umumiy siydik tahliliga tayyorgarlik',
    keywords: ['siydik', 'tahlil', 'tayyorgarlik', 'siydik tahlili', 'analiz', 'siydik topshirish', 'steril idish'],
    content: "Umumiy siydik tahlili uchun ertalabki birinchi siydikning o'rta porsiyasi maxsus steril idishga yig'iladi. Tahlil oldidan albatta gigiyenik tozalanish (iliq suv bilan yuvinish) shart, aks holda tahlilda leykotsit yoki bakteriya adashib yuqori chiqishi mumkin.",
    triage_hint: 'green'
  },
  {
    category: 'prep_rules',
    title: 'Glyukoza tolerantlik testi (GTT / Qand yuklamasi) qoidalari',
    keywords: ['qand', 'glyukoza', 'qand testi', 'gtt', 'saxar', 'diabet', 'shakar', '24 hafta', '28 hafta', 'glyukoza yuklama'],
    content: "Homiladorlik diabetini aniqlash uchun glyukoza tolerantlik testi (24–28 haftada) mutlaqo och qoringa (kamida 8-12 soat ochlik) o'tkaziladi. O'zingiz bilan 75 g quruq glyukoza kukuni, 250-300 ml toza suv va yarimta limon olib kelish tavsiya etiladi.",
    triage_hint: 'green'
  },

  // ==========================================
  // 2. PREGNANCY_WEEK: Skrining Qoidalari
  // ==========================================
  {
    category: 'pregnancy_week',
    title: '1-skrining (11 hafta 0 kun – 13 hafta 6 kun) qoidalari',
    keywords: ['1-skrining', '11 hafta', '12 hafta', '13 hafta', 'yoqa qalinligi', 'nt', 'burun suyagi', 'genetik xavf', 'skrining muddati', 'birinchi skrining', 'qachon qilinadi', 'uzi'],
    content: "1-skrining tekshiruvi homiladorlikning aniq 11 hafta 0 kunidan 13 hafta 6 kunigacha o'tkazilishi shart! Bu davrda homila yoqa bo'shlig'i qalinligi (NT), burun suyagi va genetik xromosoma xavflari tekshiriladi. Muddat o'tib ketsa, bu ko'rsatkichlarni aniqlash imkoni yo'qoladi.",
    triage_hint: 'yellow'
  },
  {
    category: 'pregnancy_week',
    title: '2-skrining (18–21 hafta) Anatomik UZI qoidalari',
    keywords: ['2-skrining', '18 hafta', '19 hafta', '20 hafta', '21 hafta', 'anatomik uzi', 'a\'zolar', 'yurak 4 kamerali', 'skrining', 'ikkinchi skrining', 'qachon qilinadi'],
    content: "2-skrining (18–21 hafta) homilaning barcha ichki a'zolari (yurak 4 kamerali ko'rinishi, miya tuzilishi, umurtqa pog'onasi, buyraklar, oyoq-qo'llar) hamda yo'ldoshning joylashuvini batafsil anatomik o'rganish uchun eng muhim davrdir. Oqtosh klinikasida yuqori aniqlikdagi UZI mutaxassisi ko'rigi tavsiya etiladi.",
    triage_hint: 'yellow'
  },
  {
    category: 'pregnancy_week',
    title: '3-skrining (30–34 hafta) Doppler va KTG qoidalari',
    keywords: ['3-skrining', '30 hafta', '32 hafta', '34 hafta', 'ktg', 'doppler', 'yo\'ldosh qarishi', 'suv miqdori', 'vazn', 'uchinchi skrining', 'qachon qilinadi', 'uzi'],
    content: "3-skrining (30–34 haftada) homilaning vazni, bachadondagi holati (bosh yoki dum bilan kelishi), yo'ldosh qon oqimi (Doppler) va suv miqdorini aniqlash uchun o'tkaziladi. Shuningdek, homila yurak urishi va kislorod yetarliligini bilish uchun KTG (kardiotokografiya) tavsiya etiladi.",
    triage_hint: 'yellow'
  },

  // ==========================================
  // 3. TRIAGE_SLANG: Xalqona Iboralar va Triaj
  // ==========================================
  {
    category: 'triage_slang',
    title: 'Qornim toshdek qotyapti / Bachadon tortishyapti',
    keywords: ['qornim toshdek qotyapti', 'toshdek qot', 'tosh qotyapti', 'bachadon tortishyapti', 'qornim qattiq', 'gipertonus', 'tonus', 'soxta to\'lg\'oq', 'qotib qolyapti'],
    content: "Qorin toshdek qotishi — bachadon mushaklarining qisqarishi (gipertonus yoki Brekston-Xiks soxta to'lg'oqlari) belgisi bo'lishi mumkin. Agar bu holat dam olganda (chap tomonga yotganda) o'tib ketsa, bu me'yoriy tayyorgarlik bo'lishi mumkin. Ammo tosh qotish muntazam, og'riqli va 1 soatda 4-5 martadan ko'p takrorlansa — zudlik bilan shifokor ko'rigi zarur.",
    triage_hint: 'yellow'
  },
  {
    category: 'triage_slang',
    title: 'Ko\'zim oldi qorong\'ilashyapti / Boshim qattiq og\'riyapti / Shish (Preeklampsiya)',
    keywords: ['ko\'zim oldi qorong\'ilashyapti', 'ko\'z oldim qorong\'i', 'pashshalar uchmoqda', 'boshim qattiq og\'riyapti', 'yuzim shishdi', 'preeklampsiya', 'davlennam 140', 'bosim oshdi', 'qorong\'ilashib'],
    content: "DIQQAT: Ko'z oldi qorong'ilashishi, pashshalar uchishi, chakka va boshdagi kuchli og'riq, qon bosimining 140/90 dan oshishi va to'satdan yuz/qo'l/oyoq shishishi — preeklampsiya (og'ir asorat) belgilaridir! Bu ona va bola uchun xavfli favqulodda holat. DARHOL 103/112 chaqiring yoki Oqtosh Roddomiga shoshilinch yetib boring!",
    triage_hint: 'red'
  },
  {
    category: 'triage_slang',
    title: 'Qonli ajralma / Qon ketishi / Mazok',
    keywords: ['qonli ajralma', 'qon ketdi', 'qizil qon', 'jigarrang ajralma', 'mazok qon', 'qon oqdi', 'krovotechenie', 'gematoma', 'tushish xavfi'],
    content: "XAVF: Homiladorlikning har qanday muddatida qonli yoki jigarrang ajralma kelishi — yo'ldosh ko'chishi, gematoma yoki homila tushish xavfini bildiruvchi qizil bayroqdir! Harakatsiz yoting, oyoqlar ostiga yostiq qo'ying va zudlik bilan 103 chaqiring yoki klinika shifoxonasiga boring.",
    triage_hint: 'red'
  },
  {
    category: 'triage_slang',
    title: 'Suv ketishi / Suv oqib ketdi / Homila pardasi yorilishi',
    keywords: ['suv ketdi', 'suvim ketdi', 'suv oqdi', 'suv ketishi', 'vodi otoshli', 'suv oqib ketdi'],
    content: "FAVQULODDA: To'satdan ko'p miqdorda yoki uzluksiz shaffof suyuqlik kelishi — homila oldi pardasining yorilishi va suv ketishidir. Bu holatda infeksiya tushishi va kindik tushishi xavfi mavjud. Harakatsiz gorizontal yoting va darhol Roddomga yetib boring!",
    triage_hint: 'red'
  },
  {
    category: 'triage_slang',
    title: 'Bola qimirlamayapti / Harakat keskin kamayishi',
    keywords: ['bola qimirlamayapti', 'qimirlamay qoldi', 'harakat yo\'q', 'harakat sezilmayapti', 'kechadan beri qimirlamadi', 'bola jim'],
    content: "28-haftadan keyin homila harakati kuniga kamida 10 marta sezilishi kerak. Agar bola 12-24 soatdan beri umuman qimirlamasa yoki harakat to'satdan keskin kamayib ketgan bo'lsa, bu homila gipoksiyasi (kislorod yetishmasligi) bo'lishi mumkin. Darhol shirin choy ichib, chap yonga yoting va 1 soat kuzating; harakat bo'lmasa zudlik bilan UZI Doppler/KTG ko'rigiga boring!",
    triage_hint: 'red'
  },
  {
    category: 'triage_slang',
    title: 'Harorat 38°C dan oshishi / Qaltirash',
    keywords: ['isitma', 'temperatura', 'harorat 38', '38 gradus', 'qaltirash', 'gripp', 'shamollash', 'harorat oshdi'],
    content: "Homiladorlikda tana haroratining 38°C dan yuqori ko'tarilishi homila uchun xavfli bo'lishi mumkin. O'zboshimchalik bilan dori ichmang. Ko'p iliq suyuqlik (mors, limonli iliq choy) iching va zudlik bilan shifokor ko'rigiga boring yoki terapevt chaqiring.",
    triage_hint: 'red'
  },

  // ==========================================
  // 4. FAQ: Ko'p Beriladigan Savollar
  // ==========================================
  {
    category: 'faq',
    title: 'Homiladorlikda qaysi yonboshda uxlash kerak?',
    keywords: ['uxlash', 'yonbosh', 'yotish', 'qanday yotish kerak', 'chap tomonga yotish', 'chalqancha', 'uyqu pozitsiyasi', 'uyqu holati'],
    content: "2- va 3-trimestrda chap yonboshda uxlash eng xavfsiz hisoblanadi. Chunki chalqancha yotganda bachadon pastki kovak venani qisib qo'yishi mumkin, bu esa homilaga qon va kislorod borishini kamaytiradi. Oyoqlar orasiga va qorin ostiga maxsus yostiq qo'yib yotish qulaylik yaratadi.",
    triage_hint: 'green'
  },
  {
    category: 'faq',
    title: 'Erta toksikozda ko\'ngil aynishini qanday yengillatish mumkin?',
    keywords: ['toksikoz', 'ko\'ngil aynishi', 'qusish', 'ertalabki ko\'ngil aynish', 'ishtaha yo\'q', 'ko\'ngil behuzur'],
    content: "Erta toksikozda ertalab o'rindan turmasdan oldin ozgina quruq non (suxarik) yoki yong'oq yeb olish yaxshi samara beradi. Kun davomida kam-kamdan, tez-tez (kuniga 5-6 marta) iliq ovqatlaning. Achchiq, qovurilgan va o'tkir hidli taomlardan saqlaning. Agar kuniga 4-5 martadan ortiq tinimsiz qusish kuzatilsa, shifokorga murojaat qiling.",
    triage_hint: 'green'
  },
  {
    category: 'faq',
    title: 'Homiladorlikda qancha suv ichish kerak?',
    keywords: ['suv ichish', 'qancha suv', 'suv miqdori', 'chanqoq', 'shish', 'suv me\'yori', 'suyuqlik'],
    content: "Homiladorlikda organizm suvsizlanmasligi uchun kuniga o'rtacha 1.5–2 litr toza gazsiz suv ichish tavsiya etiladi. Suvni birvarakayiga emas, kun bo'yi qultumlab ichish maqsadga muvofiq. Agar buyrakda muammo yoki shishlar bo'lsa, aniq suv miqdorini davolovchi shifokoringiz bilan kelishing.",
    triage_hint: 'green'
  },
  {
    category: 'faq',
    title: 'Homiladorlikda jismoniy mashqlar va sayr qilish mumkinmi?',
    keywords: ['sayr', 'yurish', 'jismoniy mashq', 'sport', 'fitnes', 'harakat', 'piyoda'],
    content: "Agar shifokor tomonidan tushish xavfi bo'lmasa, har kuni toza havoda 30–40 daqiqa piyoda sokin sayr qilish, homiladorlar gimnastikasi va suzish juda foydalidir. Bu qon aylanishini yaxshilaydi va tug'ruqqa mushaklarni tayyorlaydi. Og'ir ko'tarish va keskin harakatlar mutlaqo taqiqlanadi.",
    triage_hint: 'green'
  },
  {
    category: 'faq',
    title: 'Qachon tug\'ruqxona (Roddom) sumkasini tayyorlash kerak?',
    keywords: ['roddom sumkasi', 'tug\'ruqxona', 'sumka', 'nimalar olish kerak', 'olib borish', '36 hafta', 'tayyorgarlik'],
    content: "Homiladorlikning 34–36 haftasidan boshlab barcha kerakli hujjatlar (pasport, almashuv varaqasi/obmennaya karta), o'zingiz va chaqaloq uchun kiyim-kechaklar solingan Roddom sumkasini shaylab qo'yish tavsiya etiladi. Oqtosh Klinikasi Roddomida barcha qulayliklar mavjud.",
    triage_hint: 'green'
  },
  {
    category: 'faq',
    title: 'Homilaning birinchi qimirlashi qachon seziladi?',
    keywords: ['qimirlash', 'birinchi harakat', 'harakat', 'shevelenie', 'qachon qimirlaydi', 'bolaning harakati'],
    content: "Birinchi homiladorlikda chaqaloq harakati odatda 18–20 haftalarda, qayta homiladorlikda esa 16–18 haftalarda seziladi. Dastlabki harakatlar juda nozik, kapalak qanot qoqishidek mayin tuyuladi. 28-haftadan keyin esa harakatlar aniq va muntazam bo'lib boradi.",
    triage_hint: 'green'
  },
  {
    category: 'faq',
    title: 'Homiladorlikda tish davolatish yoki rentgen qilish mumkinmi?',
    keywords: ['tish', 'stomatolog', 'tish og\'rig\'i', 'rentgen', 'anesteziya', 'tish davolash'],
    content: "Tish davolash uchun eng qulay va xavfsiz davr 2-trimestr (14–26 hafta) hisoblanadi. Stomatologga albatta homiladorlik haqida ogohlantirish kerak — ular homiladorlar uchun ruxsat etilgan xavfsiz anesteziya qo'llashadi. Rentgen esa qat'iy ko'rsatmaga binoan va qorin sohasini qo'rg'oshin fartuk bilan to'liq himoyalagan holda o'tkaziladi.",
    triage_hint: 'green'
  },
  {
    category: 'faq',
    title: 'Homiladorlikda qabziyat (ich qotishi) bo\'lsa nima qilish kerak?',
    keywords: ['qabziyat', 'ich qotishi', 'zapor', 'ovqat hazm qilish', 'ich kelmasligi'],
    content: "Ich qotishining oldini olish uchun kletchatkaga boy mahsulotlar (qizilcha, turshak, qora olxo'ri, kepakli non), qaynatilgan sabzavotlar va kuniga yetarli miqdorda (1.5-2 l) suv ichish kerak. Qatiq va kefir ichish ham ichak mikroflorasini yaxshilaydi. Kuchanib o'tirish bachadon tonusini oshirishi mumkin, shuning uchun shifokoringiz bilan parhezni muvofiqlashtiring.",
    triage_hint: 'green'
  },
  {
    category: 'faq',
    title: 'Homiladorlikda bel va dumg\'aza og\'rig\'i me\'yormi?',
    keywords: ['bel og\'rig\'i', 'dumg\'aza', 'pochka', 'belim og\'riyapti', 'simfizit', 'buyrak'],
    content: "Homiladorlik kattalashgani sari og'irlik markazi o'zgaradi va relaksin gormoni bo'g'imlarni bo'shashtiradi, shuning uchun yengil bel og'riqlari me'yorda kuzatiladi. Ammo agar bel og'rig'i buyrak sohasida bo'lsa, qizib og'risa, tana harorati ko'tarilsa yoki siyganda achishish bo'lsa — bu buyrak shamollashi (pielonefrit) belgisi bo'lishi mumkin va darhol siydik tahlili hamda shifokor ko'rigi zarur.",
    triage_hint: 'yellow'
  },
  {
    category: 'faq',
    title: 'Tug\'ruq darakchilari (soxta to\'lg\'oqlar) va haqiqiy to\'lg\'oqlar farqi nima?',
    keywords: ['soxta to\'lg\'oq', 'haqiqiy to\'lg\'oq', 'brekston', 'shvatki', 'to\'lg\'oq boshlandi', 'og\'riqlar', 'darakchilar'],
    content: "Soxta to'lg'oqlar (Brekston-Xiks) — noaniq oraliqda bo'ladi, dam olganda yoki pozitsiyani o'zgartirganda o'tib ketadi. Haqiqiy to'lg'oqlar esa aniq vaqt oralig'ida (masalan har 10, keyin 7, keyin 5 daqiqada) kuchayib boradi, oraliq qisqaradi va dam olganda ham to'xtamaydi. Haqiqiy to'lg'oq boshlanganda darhol Oqtosh Roddomiga yo'l oling!",
    triage_hint: 'yellow'
  },
  {
    category: 'faq',
    title: 'Homiladorlikda yurak tez urishi (taxikardiya) va havo yetishmasligi',
    keywords: ['yurak tez urishi', 'taxikardiya', 'havo yetishmayapti', 'puls', 'nafas qisishi', 'yurak'],
    content: "Homiladorlikda aylanayotgan qon hajmi 40-50% ga oshadi, shu sababli puls 10-15 taga tezlashishi me'yoriydir. Ammo yurak urishi tinch holatda ham 100 dan oshsa, holsizlik, bosh aylanishi yoki nafas qisishi kuzatilsa, gemoglobin miqdorini tekshirish (anemiya ehtimoli) va terapevt/kardiolog ko'rigidan o'tish tavsiya qilinadi.",
    triage_hint: 'yellow'
  }
];

/**
 * Yangi yozuvlar NOFAOL kiritiladi: Aziza faqat shifokor tasdiqlagan
 * matnni aytadi. Tasdiqdan keyin: --tasdiqlangan
 * Bazadagi mavjud yozuv matni o'zgartirilmaydi (klinika tahrirlagan bo'lishi mumkin).
 */
export async function seedAzizaKnowledgeBase(clinicId = 'oqtosh', approved = false) {
  await connectPg(process.env.DATABASE_URL);
  const { q } = unsafeQuery;
  let added = 0;
  for (const item of AZIZA_GOLDEN_KNOWLEDGE_BASE) {
    const exists = await q('SELECT id FROM aziza_knowledge_base WHERE clinic_id = $1 AND title = $2', [clinicId, item.title]);
    if (exists.length) {
      if (approved) await q('UPDATE aziza_knowledge_base SET is_active = true, updated_at = NOW() WHERE id = $1', [exists[0].id]);
      continue;
    }
    await q(
      `INSERT INTO aziza_knowledge_base (clinic_id, category, title, keywords, content, triage_hint, is_active)
       VALUES ($1, $2, $3, $4::TEXT[], $5, $6, $7)`,
      [clinicId, item.category, item.title, item.keywords, item.content, item.triage_hint || null, approved]
    );
    added += 1;
  }
  console.log(`[SEED] ${added} ta yozuv qo'shildi, holati: ${approved ? 'tasdiqlangan' : 'tasdiq kutilmoqda'}`);
}

if (process.argv[1]?.endsWith('seed_aziza_knowledge_base.js')) {
  seedAzizaKnowledgeBase('oqtosh', process.argv.includes('--tasdiqlangan'))
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[SEED ERROR]:', err);
      process.exit(1);
    });
}
