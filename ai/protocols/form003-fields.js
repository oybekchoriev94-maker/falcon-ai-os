// ============================================================
// 003-forma: ovozli bo'limlar maydonlari va diktantni taqsimlash QOIDASI.
//
// Model ishlatilmaydi: shifokor sarlavhani aytadi ("anamnez morbi ..."), undan keyingi gap SO'ZMA-SO'Z
// shu maydonga tushadi. Sarlavhasiz qolgan gap "unassigned" bo'lib shifokorga ko'rsatiladi.
// Epid-anamnez savoli aytilmagan bo'lsa javob null ("so'ralmagan") — hech qachon o'zi "yo'q" bo'lmaydi.
// ============================================================

import { restoreUzbekApostrophes } from '../core/uz-medical-orthography.js';
import { normalizeUzbekOrthography } from '../core/uz-orthography.js';
import { FORM096_FIELDS } from './form096-fields.js';

// head — sarlavha (faqat gap/bo'lak boshida); keep — sarlavha so'zi qiymatning o'zida qoladi
const t = (key, label, head, extra = {}) => ({ key, label, type: 'text', head, ...extra });
const yn = (key, label, topic, detail) => ({ key, label, type: 'yesno', topic, detail });

// Shifokorning haqiqiy iboralari: maydon nomini aytmaydi, ko'rsatkichning o'zini aytadi.
// keep — ibora qiymatda qoladi.
const VITALS = "arterial (?:qon )?(?:davleniya|bosim)(?:si|i)?|qon bosimi|tomir urishi|temperatura(?:si)?|(?:tana )?harorati|(?:bemorning )?(?:og'irligi|vazni)|артериальное давление";
const HISTORY = "oxirgi hayzi?|(?:\\p{L}+chi )?homiladorligi|homila(?=[^.]{0,30}qimirla)";
const ALLERGY = "dorilarga allergiya(?:si)?|allergiya(?:si)?|allergik anamnez(?:i)?";
const OBSTETRIC = "homila(?:ning)? joylashuvi|homilaning (?:oldinda|oldin) kelgan qismi|положение плода|status obstetricus|акушерский статус";
const said = (key, label, head) => t(key, label, head, { keep: true, alias: true });
// Ma'muriy gaplar (manzil, telefon, ish joyi ...) tibbiy maydonga tushmasin — "maydonga tushmagan"ga boradi
const ADMIN = said('unassigned', '', "kim tomonidan (?:jo'natilgan|yuborilgan)|adresi|manzili|telefon (?:nomeri|raqami)|lavozimi|ish joyi|erining|(?:doimiy )?poliklinikaga|shifokor|qabul qilingan vaqti|pasport");

export const SECTION_FIELDS = {
  birth: FORM096_FIELDS,
  intake: [
    ADMIN,
    said('status_praesens', 'Status praesens', VITALS),
    said('anamnesis_morbi', 'Anamnez morbi', HISTORY),
    said('anamnesis_vitae', 'Anamnez vitae', ALLERGY),
    said('status_localis', 'Status localis', OBSTETRIC),
    {
      key: 'brought_by', label: 'Keltirilishi', type: 'choice',
      options: [
        { value: 'ozi_kelgan', label: "O'zi kelgan", match: /o'zi (?:yurib )?kel|mustaqil kel|самостоятельно|сам[а]? (?:приш|обрат)/ },
        { value: 'ttyo', label: 'Tez tibbiy yordam', match: /tez (?:tibbiy )?yordam|\bttyo\b|скор(?:ой|ая) помощ/ },
        { value: 'boshqa_dpm', label: 'Boshqa muassasadan', match: /boshqa (?:dpm|shifoxona|kasalxona|muassasa)|из друг(?:ой|ого)/ },
      ],
    },
    t('complaint_pain', 'Shikoyati', "shikoyat(?:i|lari)?|жалоб[ыа](?: на)?"),
    t('complaint_pain_location', "Og'riq joylashuvi", "og'riq(?:ning)? (?:joylashuvi|joyi)|joylashuvi|локализация"),
    t('complaint_pain_character', "Og'riq xususiyati", "og'riq(?:ning)? xususiyati|xususiyati|характер боли"),
    t('complaint_pain_onset', 'Xuruj boshlanishi', "(?:og'riqli )?(?:xuruj|og'riq)(?:ning)? boshlanishi|начало (?:боли|приступа)"),
    // "другие жалобы не предъявляет" — sarlavha emas, gapning o'zi
    t('complaint_other', 'Boshqa shikoyatlar', "boshqa shikoyat(?:i|lari)?|другие жалобы(?!\\s+(?:не |нет|отсутств))"),
    t('anamnesis_morbi', 'Anamnez morbi', "anamnez(?:i)? morbi|kasallik (?:tarixi|anamnezi)|анамнез (?:заболевания|морби)"),
    t('anamnesis_vitae', 'Anamnez vitae', "anamnez(?:i)? vitae|hayot (?:anamnezi|tarixi)|анамнез жизни"),
    t('status_praesens', 'Status praesens', "status (?:praesens|presens|prezens)|статус презенс|объективно"),
    t('status_praesens', 'Status praesens', "umumiy (?:ahvoli|holati)|общее состояние", { keep: true, alias: true }),
    t('status_localis', 'Status localis', "status (?:lokalis|localis)|mahalliy holat|локальный статус"),
    t('preliminary_diagnosis', 'Taxminiy tashxis', "(?:taxminiy|dastlabki|oxirgi vaqtdagi) tashxisi?|предварительный диагноз|tashxisi?|диагноз"),
  ],
  epi: [
    yn('infection_contact', 'Infeksion bemor bilan kontakt', /kontakt|muloqot|контакт/, 'infection_contact_details'),
    yn('travel_last_month', "So'nggi oyda safar", /sayohat|safar|chet el|выезж|поездк/, 'travel_details'),
    yn('had_hospitalization', 'Kasalxonada davolangan', /kasalxona|shifoxona|statsionar|стационар|госпитал/, 'hospitalization_details'),
    yn('had_transfusion', "Qon quyilgan", /qon quy|gemotransfuz|переливан/, 'hospitalization_details'),
    yn('had_surgery_6mo', "6 oyda operatsiya", /operatsiya|jarrohlik|операци/, 'hospitalization_details'),
    yn('parenteral_procedures', 'Parenteral muolaja (ukol, tomchi, tish)', /parenteral|ukol|in[ey]ektsiya|tomchi dori|tish davola|инъекц|парентерал|стоматолог/, 'parenteral_details'),
    yn('cosmetic_services', 'Manikyur, pirsing, tatuaj', /manikyur|pedikyur|pirsing|tatu|sartarosh|маникюр|педикюр|пирсинг|тату/, 'cosmetic_details'),
    t('past_infections', "O'tkazgan yuqumli kasalliklar", "o't(?:ka|ki)(?:z|r)gan (?:yuqumli |infeksion )?kasalliklar(?:i)?|перенесенные (?:инфекции|заболевания)"),
    t('epi_diagnosis', 'Epid xulosa', "epid(?:emiologik)? (?:xulosa|tashxis)|эпид(?:емиологическ\\S+)? (?:заключение|диагноз)"),
    t('management_plan', 'Olib borish tartibi', "olib borish (?:tartibi|rejasi)|план ведения"),
  ],
  doctor_exam: [
    ADMIN,
    said('objective_status', "Ob'ektiv ko'rik", `${VITALS}|${OBSTETRIC}`),
    said('anamnesis', 'Anamnez', `${HISTORY}|${ALLERGY}`),
    t('complaints', 'Shikoyati', "shikoyat(?:i|lari)?|жалоб[ыа](?: на)?"),
    t('anamnesis', 'Anamnez', "anamnez(?:i)?(?: morbi| vitae)?|анамнез(?: заболевания| жизни)?"),
    t('objective_status', "Ob'ektiv ko'rik", "ob'?ektiv (?:ko'rik|holat)|status (?:praesens|presens|prezens)|объективно"),
    t('objective_status', "Ob'ektiv ko'rik", "umumiy (?:ahvoli|holati)|общее состояние", { keep: true, alias: true }),
    t('status_genitalis', 'Status genitalis', "status genitalis|tashqi jinsiy a'zolar|наружные половые органы"),
    t('speculum', "Ko'zguda ko'rik", "ko'zgu(?:da|lar yordamida)?(?: ko'rik| ko'rilganda)?|в зеркалах"),
    t('vaginal_exam', 'Qin orqali ko\'rik (PV)', "qin orqali(?: ko'rik)?|bimanual(?: ko'rik)?|pe ?ve\\b|влагалищное исследование|вагинальн(?:ый|ое) (?:статус|исследование)|бимануально"),
    t('clinical_diagnosis', 'Klinik tashxis', "(?:(?:klinik|oxirgi vaqtdagi) )?tashxisi?(?! asos)|(?:клинический )?диагноз"),
    t('diagnosis_basis', 'Tashxis asosi', "tashxis(?:i)? asos(?:i|lash)|обоснование диагноза"),
    t('preop_epicrisis', 'Operatsiya oldi epikrizi', "operatsiya ?oldi epikriz(?:i)?|предоперационный эпикриз"),
    t('planned_operation', 'Rejalashtirilgan operatsiya', "rejalashtirilgan operatsiya|планируемая операция"),
    t('anesthesia_plan', 'Anesteziya rejasi', "an[ea]steziya rejasi|план анестезии"),
  ],
  head_review: [
    t('treatment_plan', 'Davolash rejasi', "davolash rejasi|reja(?:si)?|план лечения", { fallback: true }),
  ],
};

/** Ekran uchun (regex'larsiz, takrorsiz) */
export function publicFields(section) {
  return (SECTION_FIELDS[section] || []).filter((f) => !f.alias).map((f) => ({
    key: f.key, label: f.label, type: f.type,
    ...(f.group ? { group: f.group } : {}),
    ...(f.options ? { options: f.options.map((o) => ({ value: o.value, label: o.label })) } : {}),
  }));
}

const clean = (text) => restoreUzbekApostrophes(normalizeUzbekOrthography(String(text ?? ''))).trim();
const BOUNDARY = "(?<=^|[.;:!?\\n,]\\s{0,3})";

function splitByHeadings(text, fields) {
  const marks = [];
  for (const f of fields.filter((x) => x.head)) {
    const re = new RegExp(`${BOUNDARY}(?:${f.head})(?![\\p{L}'])`, 'giu');
    for (const m of text.matchAll(re)) marks.push({ at: m.index, len: m[0].length, f });
  }
  // Bir joydan boshlansa uzunrog'i ("tashxis asosi" > "tashxis"); uzun sarlavha ichidagisi tashlanadi
  marks.sort((a, b) => a.at - b.at || b.len - a.len);
  const picked = marks.filter((m, i) => !marks.slice(0, i).some((p) => m.at < p.at + p.len));
  const values = {};
  picked.forEach((m, i) => {
    const from = m.f.keep ? m.at : m.at + m.len;
    const value = text.slice(from, picked[i + 1]?.at ?? text.length)
      .replace(/^[\s:,.;—-]+|[\s,.;:—-]+$/g, '');
    if (value) values[m.f.key] = [values[m.f.key], value].filter(Boolean).join(' ');
  });
  const lead = text.slice(0, picked[0]?.at ?? text.length).replace(/[\s,;:—-]+$/, '');
  const { unassigned: admin, ...rest } = values;
  return { values: rest, unassigned: [lead, admin].filter(Boolean).join(' ') };
}

const NO = /yo'q|\bemas\b|rad et|inkor|\p{L}+(?:magan|maydi|magani)(?!\p{L})|(?<!\p{L})(?:не|нет)(?!\p{L})|отрица/u;
const YES = /(?<!\p{L})bor(?!\p{L})|\p{L}+(?:gan|kan|qan)(?!\p{L})|(?<!\p{L})(?:был[аи]?|есть|да)(?!\p{L})/u;

function answerQuestions(text, fields) {
  const answers = {};
  const details = {};
  const clauses = text.split(/[.;!?]+(?!\d)|,(?!\s*\d)|\s+(?:va|lekin|ammo)\s+/i).map((c) => c.trim()).filter(Boolean);
  for (const f of fields.filter((x) => x.type === 'yesno')) {
    const found = new Set();
    for (const c of clauses) {
      const low = c.toLowerCase();
      if (!f.topic.test(low)) continue;
      // Mavzu so'zining o'zi ("qon quyilgan") emas, gap butunligicha baholanadi
      const answer = NO.test(low) ? false : YES.test(low) ? true : null;
      if (answer === null) continue;
      found.add(answer);
      if (answer) details[f.detail] = [details[f.detail], c].filter(Boolean).join('; ');
    }
    // Ikki xil aytilgan bo'lsa — javobsiz, shifokor o'zi belgilaydi
    answers[f.key] = found.size === 1 ? [...found][0] : null;
  }
  return { answers, details };
}

/** Diktant -> bo'lim qoralamasi */
export function parseSection(section, transcript) {
  const fields = SECTION_FIELDS[section];
  const text = clean(transcript);
  const { values, unassigned } = splitByHeadings(text, fields);
  const data = { ...values };

  for (const f of fields.filter((x) => x.type === 'choice')) {
    const hits = f.options.filter((o) => o.match.test(text.toLowerCase()));
    if (hits.length === 1) data[f.key] = hits[0].value;
  }
  if (section === 'epi') {
    const { answers, details } = answerQuestions(text, fields);
    Object.assign(data, details, answers);
    return sanitizeSection(section, data);
  }
  const fallback = fields.find((f) => f.fallback);
  if (fallback && !data[fallback.key] && text) data[fallback.key] = text;
  else if (unassigned) data.unassigned = unassigned;
  return sanitizeSection(section, data);
}

const DETAIL_KEYS = (fields) => [...new Set(fields.filter((f) => f.detail).map((f) => f.detail))];

/** Faqat shu bo'lim maydonlari va ruxsat etilgan qiymatlar qoladi */
export function sanitizeSection(section, input) {
  const fields = SECTION_FIELDS[section];
  const text = (v) => String(v ?? '').slice(0, 4000).trim();
  const out = {};
  for (const f of fields.filter((x) => !x.alias)) {
    const v = input?.[f.key];
    if (f.type === 'yesno') out[f.key] = v === true || v === false ? v : null;
    else if (f.type === 'choice') out[f.key] = f.options.some((o) => o.value === v) ? v : '';
    else out[f.key] = text(v);
  }
  for (const k of [...DETAIL_KEYS(fields), 'unassigned']) if (input?.[k]) out[k] = text(input[k]);
  return out;
}

/** Tasdiqlashga xalaqit beradigan sabab yoki null */
export function confirmError(section, data) {
  const fields = SECTION_FIELDS[section].filter((f) => !f.alias);
  const open = fields.filter((f) => f.type === 'yesno' && data[f.key] === null);
  if (open.length) return `Javobsiz savollar: ${open.map((f) => f.label).join(', ')}`;
  const filled = fields.some((f) => f.type === 'yesno' || data[f.key]);
  return filled ? null : "Qoralama bo'sh — tasdiqlanadigan ma'lumot yo'q";
}
