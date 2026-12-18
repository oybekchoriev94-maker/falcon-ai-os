// ============================================================
// FALCON AI OS — "visit-scribe" agenti
//
// ROL: shifokor qabulida aytilgan erkin diktantni ko'rik kartasining
// maydonlariga ajratadi (shikoyat, tashxis, muolaja, dori, tavsiya).
//
// NEGA ALOHIDA AGENT, `medical-scribe` YETARLI EMASMI:
// `medical-scribe` mustaqil hisobot yozadi va o'z yozuvini bazaga
// tushiradi. Qabul oqimida esa yozuvni /visit/:id/complete yozadi —
// ikkalasi ishlasa BITTA tashrifga IKKITA karta yoziladi. Shuning uchun
// bu agent faqat MATNNI TUZADI, bazaga hech narsa yozmaydi. Yozuvni
// shifokor tasdiqlagandan keyin bitta joy yozadi.
//
// AI QAROR QILMAYDI: natija shifokorga TAKLIF sifatida ko'rsatiladi,
// u tahrirlab tasdiqlaydi. Hech qanday maydon avtomatik saqlanmaydi.
// ============================================================

import { z } from 'zod';
import { llmJson } from '../core/tools.js';
import { applyExact, groundNumbers, stripExampleValues, toText, groundMedicines, decideNextStep, extractDosedDrugs, scrubUngrounded, anchoredDiagnosis } from '../core/clinical-extract.js';
import { normalizeUzbekNumbers } from '../core/uz-numbers.js';
import { MEDICAL_SKILLS, resolveSpecialization } from '../protocols/medical-skills.js';

// Whisper sonlarni so'z bilan chiqaradi ("qirq besh") — bosim, harorat,
// doza raqamda bo'lishi shart, aks holda kartada "o'ttiz yetti nuqta besh"
// deb qoladi va keyin hech qanday tahlil qila olmaymiz.
// Shablondagi misol qiymatlar modelga ko'chib o'tardi ("52x38x45 mm", "28 kun", "G1 P0") — endi bo'shatilgan,
// va qoidalar aniq aytiladi.
const GROUNDING_RULES =
  "SHABLON FAQAT TUZILMA: JSON ichidagi qiymatlarni FAQAT diktantdan oling. Diktantda yo'q o'lcham, sana, " +
  "sikl, G/P, gormon, tosh o'lchamini hech qachon yozmang — bo'sh \"\" qoldiring.\n" +
  "DORILAR: diktantdagi HAR BIR dori (stimulyator, vitamin, antibiotik, og'riq qoldiruvchi) nomi va dozasi bilan " +
  "`medicines` kalitiga yoziladi (MATN sifatida: nomi, dozasi, davomiyligi). Tahlil, UZI, tekshiruv, parhez — medicines EMAS (recommendations ga).\n" +
  "O'lchov va gormon qiymatlarini diktantda aytilgan BIRLIGI bilan yozing (mm, sm3, ng/ml va h.k.), birlikni o'zingiz qo'shmang.\n" +
  "next_step: FAQAT shifokor aniq aytsa — yotqizish -> admission, tahlil/tekshiruv topshirish -> labs, " +
  "boshqa mutaxassisga -> referral, uyga/nazorat -> home. Aytilmasa bo'sh qoldiring.\n";

const MED_PROMPT =
  "Diktantdan FAQAT buyurilgan dori preparatlarini ajrating (tabletka, inyeksiya, surtma, vitamin, gormon, antibiotik). " +
  "Tahlil, UZI, tekshiruv, parhez, operatsiya, muolaja — dori EMAS. FAQAT JSON qaytaring:\n" +
  '{"medicines":[{"name":"dori nomi","dose":"doza","duration":"qancha, qachon"}]}\n' +
  "Dori aytilmagan bo'lsa bo'sh ro'yxat []. Nom va dozani diktantdagidek yozing, O'YLAB TOPMANG.";

const NUMBER_RULE =
  "\nMUHIM: barcha sonlarni RAQAMLARDA yozing, so'z bilan emas. " +
  "\"qirq besh\" -> 45, \"o'ttiz yetti nuqta besh\" -> 37.5, \"yuz yigirma\" -> 120.";

const BASE_PROMPT =
  "Siz tajribali shifokorning yordamchisisiz. Sizga shifokor qabul vaqtida " +
  "aytgan erkin diktant beriladi (o'zbek yoki rus tilida — ikkalasini ham tushunasiz). " +
  "Uni ko'rik kartasi maydonlariga ajrating va FAQAT JSON qaytaring:\n" +
  '{"complaints":"bemor shikoyatlari","anamnesis":"kasallik tarixi",' +
  '"objective":"ob\'ektiv ko\'rik","diagnosis":"tashxis",' +
  '"procedure":"bajarilgan yoki buyurilgan muolaja","medicines":"buyurilgan dorilar, dozasi bilan",' +
  '"recommendations":"tavsiyalar","next_step":"home|labs|admission|referral"}\n' +
  "QAT'IY QOIDA: diktantda aytilmagan narsani O'YLAB TOPMANG. Ma'lumot bo'lmasa " +
  "maydonni bo'sh satr (\"\") qoldiring. Bu tibbiy hujjat — to'qilgan ma'lumot zarar keltiradi.";

export const name = 'visit-scribe';
export const description =
  "Shifokor qabulidagi ovozli diktantni ko'rik kartasi maydonlariga ajratadi (taklif sifatida).";
export const version = '1.0.0';
export const category = 'clinical';
// Lokal modelda karta to'ldirish 30 s dan oshishi mumkin (tools.js ichki muddatni ham ko'paytiradi).
export const timeoutMs = Number(process.env.SCRIBE_TIMEOUT_MS) || 120000;

export const schema = z.object({
  text: z.string().min(3, "Diktant matni juda qisqa").max(20000),
  // Shifokor yo'nalishi — mavjud bo'lsa o'sha yo'nalish shabloni qo'llanadi
  specialty: z.string().max(50).nullable().optional(),
  patient_name: z.string().max(200).nullable().optional(),
});

// Qabul kartasining umumiy maydonlari — yo'nalishdan qat'i nazar kerak
const COMMON_KEYS = ['complaints', 'anamnesis', 'objective', 'diagnosis',
                     'procedure', 'medicines', 'recommendations'];

export async function handler(input) {
  const spec = resolveSpecialization(input.specialty);
  const skill = spec ? MEDICAL_SKILLS[spec] : null;

  // Yo'nalish shabloni bo'lsa — uning TO'LIQ promptidan foydalanamiz.
  //
  // Ilgari bu yerda faqat shablon NOMI ("👶 Reproduktolog") ko'rsatma
  // sifatida qo'shilardi. Natijada yo'nalishga xos o'lchovlar
  // (follikulometriya, endometriy, AMH/FSH, sikl kuni) alohida
  // ajratilmay, hammasi umumiy "Tashxis/Izoh" ga tushib ketardi —
  // ya'ni shablonlar mavjud bo'lsa-da, ovozli ko'rikda ishlatilmasdi.
  //
  // BITTA chaqiruv: shablon prompti + umumiy kalitlar talabi. Ikkinchi
  // chaqiruv qo'shilsa javob vaqti ikki barobar oshardi.
  const prompt = skill
    ? stripExampleValues(skill.systemPrompt) +
      "\n\n" + GROUNDING_RULES + "\nQO'SHIMCHA: yuqoridagi kalitlar bilan BIRGA quyidagilarni ham " +
      "qaytaring (yo'q bo'lsa bo'sh satr): " + COMMON_KEYS.join(', ') + ", next_step. " +
      "next_step qiymati: home | labs | admission | referral.\n" +
      "Diktant o'zbek yoki rus tilida bo'lishi mumkin — JSON kalitlarini " +
      "O'ZGARTIRMANG.\n" +
      "QAT'IY QOIDA: diktantda aytilmagan narsani O'YLAB TOPMANG — bo'sh " +
      "qoldiring. Bu tibbiy hujjat."
    : BASE_PROMPT;

  // Sonlarni modelga yetmasdan raqamga aylantiramiz (lokal model "yigirma oktyabr" ni adashtiradi).
  const modelText = normalizeUzbekNumbers(input.text);

  const result = await llmJson(
    prompt + NUMBER_RULE,
    input.patient_name ? `Bemor: ${input.patient_name}\n\nDiktant:\n${modelText}` : modelText,
    { timeoutMs: 25000 }
  );

  if (!result || typeof result !== 'object') {
    // LLM ishlamasa ham diktant YO'QOLMASLIGI kerak — shifokor xom matnni
    // ko'radi va o'zi to'ldiradi. Bu xato emas, chegaralangan natija.
    return {
      fields: {}, raw_text: input.text, structured: false,
      note: "AI matnni ajrata olmadi — diktant xom holicha saqlandi, maydonlarni qo'lda to'ldiring.",
    };
  }

  // Model dorini ba'zan obyekt/massiv qaytaradi — String() "[object Object]" berardi.
  const pick = (k) => toText(result[k]);
  // next_step ni model emas, diktantdagi aniq so'zlar belgilaydi (yotqiz -> admission, tahlil -> labs, uyga -> home).
  const nextStep = decideNextStep(modelText);

  const fields = {};
  for (const k of COMMON_KEYS) fields[k] = pick(k);

  // Dorilar xavfsizlik tekshiruvi (allergiya/o'zaro ta'sir) FAQAT `medicines` ga qaraydi. Asosiy chaqiruvda
  // dori ba'zan `plan` ichida qolib ketadi — shunda alohida, faqat dorilarga mo'ljallangan chaqiruv qilamiz.
  // Nomi diktantda bo'lmagan dori tashlanadi (to'qima dori kartaga tushmasin).
  if (!fields.medicines) {
    try {
      const m = await llmJson(MED_PROMPT, modelText, { timeoutMs: 20000 });
      const ok = groundMedicines(m?.medicines, modelText);
      if (ok.length) fields.medicines = toText(ok);
    } catch { /* dorilar bo'sh qoladi — shifokor to'ldiradi */ }
    // Model hech narsa topmasa — doza bilan aniq aytilgan dorilar qoida bilan
    if (!fields.medicines) fields.medicines = extractDosedDrugs(modelText).join('; ');
  }

  // Yo'nalishga xos maydonlar alohida qaytadi — interfeys ularni
  // shablon tartibida chizadi. Obyekt tipidagilar (masalan urologda
  // `kidneys`, reproduktologda `hormones`) matnga aylantirilmaydi:
  // ular tuzilgan holida saqlanadi.
  const specialty_fields = {};
  if (skill?.fields?.length) {
    for (const f of skill.fields) {
      const v = result[f.key];
      if (v === undefined || v === null || v === '') continue;
      // Umumiy maydon shablonda ham bo'lsa (masalan `diagnosis`) —
      // ikki marta ko'rsatmaymiz, u yuqorida allaqachon bor.
      if (COMMON_KEYS.includes(f.key)) continue;
      specialty_fields[f.key] = typeof v === 'object' ? v : String(v).trim();
    }
  }

  // Tashxis: diktantda "tashxis ..." deyilgan bo'lsa, model o'zga narsa yozgan bo'lsa (masalan "Endometriy 18 millimetr")
  // diktantdagi iboraga almashtiriladi.
  const anchored = anchoredDiagnosis(modelText, extractDosedDrugs(modelText));
  if (anchored) {
    const first = (fields.diagnosis.match(/[A-Za-zА-Яа-яЁё'’ʻ-]{4,}/) || [''])[0].toLowerCase().replace(/[’ʻ`]/g, "'");
    if (!fields.diagnosis || (first && !anchored.toLowerCase().replace(/[’ʻ`]/g, "'").includes(first.slice(0, 5)))) {
      fields.diagnosis = anchored;
    }
  }
  // Dori matnidagi diktantda yo'q so'z/raqamlar olib tashlanadi.
  if (fields.medicines) fields.medicines = scrubUngrounded(fields.medicines, modelText);

  // Diktantda yo'q raqamli qiymatlar (shablon misolidan ko'chirilgan) tozalanadi.
  const grounding_cleared = [];
  for (const [k, v] of Object.entries(specialty_fields)) {
    const g = groundNumbers(v, modelText, k, grounding_cleared);
    if (JSON.stringify(g.value) !== JSON.stringify(v)) specialty_fields[k] = g.value;
  }

  // Bosim, hayz sanasi, homiladorlik haftasini model emas, QOIDA aniqlaydi:
  // lokal model "160 ga 100" ni 195/85 deb yozgan. Topilmasa — maydon bo'sh, shifokor to'ldiradi.
  const exactKeys = ['bp', 'blood_pressure', 'lmp', 'pregnancy_weeks'].filter((k) => skill?.fields?.some((f) => f.key === k));
  let exact = { verified: [], cleared: [] };
  if (exactKeys.length) {
    const keyed = Object.fromEntries(exactKeys.map((k) => [k, specialty_fields[k] ?? '']));
    exact = applyExact(keyed, modelText);
    for (const k of exactKeys) {
      if (exact.fields[k]) specialty_fields[k] = exact.fields[k];
      else delete specialty_fields[k];
    }
  }

  return {
    fields,
    specialty_fields,
    exact_verified: exact.verified,
    exact_cleared: exact.cleared,
    grounding_cleared,
    // Interfeys maydonlarni shablon tartibi va yorliqlari bilan chizishi uchun
    specialty_schema: skill?.fields?.filter((f) => !COMMON_KEYS.includes(f.key)) || [],
    next_step: nextStep,
    raw_text: input.text,
    structured: true,
    specialty: spec || null,
    specialty_label: skill?.label || null,
  };
}
