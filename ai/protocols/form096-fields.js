// ============================================================
// 096 — Tug'ruq tibbiy kartasi: maydonlar klinika ishlatib kelgan blank tartibida.
// Ekran, ovozdan taqsimlash va chop etish shu ro'yxatdan oladi.
// Ovozda shifokor maydon nomini aytadi, keyingi gap so'zma-so'z shu maydonga tushadi.
// ============================================================

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** [kalit, nom, qo'shimcha aytilish shakli] */
export const FORM096_GROUPS = [
  ['Umumiy ma\'lumot', [
    ['nationality', 'Millati'], ['blood_group', 'Qon guruhi'], ['rhesus', 'Rezus mansubligi', 'rezus'],
    ['hemoglobin', 'Gemoglobini', 'gemoglobin'], ['antibodies', 'Antitelolar'], ['allergy', 'Allergik ta\'sirchanligi', 'allergiya'],
    ['rw', 'RW'], ['suzuki_test', "Suzuk bo'yicha tekshiruv"], ['ward_room', 'Xona'], ['bed_days', 'Yotgan kunlar soni'],
    ['discharge_time', "Tug'ruqxonadan chiqish vaqti"], ['marital_status', 'Oilaviy ahvoli'],
    ['occupation', 'Ish joyi, kasbi, lavozimi', 'ish joyi'],
    ['supervised', "Homiladorlikda shifokor (doya) nazoratida bo'lganmi", "nazoratida"], ['supervised_times', 'Necha marta'],
    ['gyn_visits', "Akusher-ginekolog ko'rigi soni"],
  ]],
  ['Tashxis', [
    ['clinical_diagnosis', 'Klinik tashxis'], ['final_diagnosis', 'Yakuniy tashxis'],
    ['complications', "Tug'ish va tug'ruqdan keyingi asoratlar", 'asoratlar'],
    ['surgery_name', "O'tkazilgan jarrohlik amaliyoti", 'amaliyot nomi'],
  ]],
  ['Anamnez', [
    ['general_illness', 'Umumiy xastaliklar', 'umumiy xastalik'], ['husband_health', 'Erining salomatligi'],
    ['menses', "Hayz ko'rishi"], ['menses_from', 'Hayz necha yoshdan boshlangan', 'hayz boshlangan yoshi'],
    ['married_at', 'Turmushga chiqqan yoshi', 'turmushga chiqqan'], ['gyn_diseases', 'Ginekologik kasalliklar'],
    ['previous_pregnancies', 'Avvalgi homiladorliklari'], ['living_children', 'Hayot bolalari soni'],
    ['stillbirths', "O'lik tug'ilganlari"], ['deaths', "Nobud bo'lganlari"],
    ['current_pregnancy', 'Ushbu homiladorlikning kechishi va asoratlari', 'homiladorlik kechishi'],
  ]],
  ["Qabuldagi ko'rik", [
    ['admission_state', "Tug'ruqxonaga kelgandagi holati"], ['exam_results', "Ko'zdan kechirish natijalari"],
    ['heart', 'Yuragi'], ['pulse', 'Tomir urishi'], ['bp_right', "O'ng qo'ldagi bosim"], ['bp_left', "Chap qo'ldagi bosim"],
    ['respiratory', "Nafas olish a'zolari"], ['digestive', "Hazm qilish a'zolari"], ['urogenital', "Siydik-tanosil a'zolari"],
    ['urine_test', 'Peshob tahlili'], ['height', "Bo'yi"], ['weight', 'Vazni'], ['temperature', 'Harorati'],
    ['exam_doctor', "Ko'rikni o'tkazgan shifokor"],
  ]],
  ["Akusherlik ko'rigi", [
    ['gravida', 'Nechanchi homiladorligi'], ['para', "Nechanchi tug'ishi"], ['first_movement', 'Homilaning birinchi qimirlashi'],
    ['d_sp', 'D. Sp', 'distantsia spinarum'], ['d_cr', 'D. Cr', 'distantsia kristarum'],
    ['d_tr', 'D. Tr', 'distantsia troxanterika'], ['t_vera', 'C. vera', 'konyugata vera'],
    ['abdomen_girth', 'Qorin aylanasi, sm', 'qorin aylanasi'], ['fundal_height', 'Bachadon tubi balandligi, sm', 'bachadon tubi balandligi'],
    ['fetal_position', 'Homila joylashuvi, holati va turi', 'homila joylashuvi'],
    ['fetal_heart', 'Homila yurak urishi'], ['presenting_part', 'Homilaning oldinda kelgan qismi', 'oldinda kelgan qismi'],
    ['presenting_level', 'Oldinda kelgan qism joylashgan joyi', 'joylashgan joyi'], ['labor_activity', "Tug'ish faoliyati"],
    ['fetal_weight', 'Homilaning taxminiy vazni'],
  ]],
  ["Tug'ruqning borishi", [
    ['contractions_start', "To'lg'oq boshlandi"], ['waters_broke', 'Suv kela boshladi'],
    ['waters', 'Suvning hajmi va sifati'], ['full_dilation', "Bachadon to'la ochildi"], ['pushing_start', 'Kuchanish boshlandi'],
    ['labor_total', "Tug'ruqning umumiy davomiyligi"], ['stage_1', 'Birinchi davr'], ['stage_2', 'Ikkinchi davr'], ['stage_3', 'Uchinchi davr'],
    ['labor_notes', "Tug'ruqning davom etishi"],
    ['pain_relief', "Ruhiy tayyorgarlik va og'riqsizlantirish", "og'riqsizlantirish"],
    ['blood_loss', 'Yo\'qotilgan qon, ml', 'yo\'qotilgan qon'],
  ]],
  ['Chaqaloq', [
    ['baby1_time', "Birinchi bola tug'ilgan vaqt"], ['baby1_sex', 'Birinchi bolaning jinsi'],
    ['baby1_weight', 'Birinchi bolaning vazni'], ['baby1_height', "Birinchi bolaning bo'yi"],
    ['baby1_head', 'Birinchi bolaning bosh aylanasi'], ['baby1_chest', "Birinchi bolaning ko'krak aylanasi"],
    ['baby2_time', "Ikkinchi bola tug'ilgan vaqt"], ['baby2_sex', 'Ikkinchi bolaning jinsi'],
    ['baby2_weight', 'Ikkinchi bolaning vazni'], ['baby2_height', "Ikkinchi bolaning bo'yi"],
    ['baby2_head', 'Ikkinchi bolaning bosh aylanasi'], ['baby2_chest', "Ikkinchi bolaning ko'krak aylanasi"],
    ['gonoblennorrhea', 'Gonoblennoreyaga qarshi muhofaza'], ['apgar', "Apgar bahosi"],
    ['placenta', "Bola yo'ldoshi", "yo'ldosh"], ['membranes', "Qog'onoq"], ['cord_length', 'Kindik uzunligi'],
    ['cord_around', "Kindikning o'ralishi"], ['cord_features', 'Kindik xususiyati'],
  ]],
  ['Mas\'ul xodimlar', [
    ['delivered_by', 'Bolani qabul qilgan'], ['placenta_checked_by', "Yo'ldoshni tekshirgan"],
    ['duty_doctor', 'Navbatchi vrach'], ['doctor', 'Davolovchi shifokor'], ['midwife', 'Doya'],
  ]],
];

export const FORM096_FIELDS = FORM096_GROUPS.flatMap(([group, items]) => items.map(([key, label, spoken]) => ({
  key, label, group, type: 'text',
  head: [...new Set([label.toLowerCase(), spoken].filter(Boolean))].map(escape).join('|'),
})));
