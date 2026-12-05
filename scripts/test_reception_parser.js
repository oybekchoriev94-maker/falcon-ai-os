// Test Voice Intake Parser: Name, Phone, Doctor, District
function parseVoiceReceptionInput(text, doctorsList, districtsList) {
  if (!text) return { patient_name: '', phone: '', doctor: null, district: '' };

  const norm = (s) => String(s || '').toLowerCase().replace(/[’‘`ʻʼ´]/g, "'").trim();
  const lower = norm(text);

  // 1. Surxondaryo tumanlari
  let matchedDistrict = '';
  for (const d of districtsList) {
    const dNorm = norm(d).replace(' tumani', '').replace(' shahri', '');
    if (lower.includes(dNorm)) {
      matchedDistrict = d;
      break;
    }
  }

  // 2. Telefon raqami
  let matchedPhone = '';
  // a) Avval to'g'ridan-to'g'ri raqamlardan
  const directDigits = lower.replace(/\D/g, '');
  if (directDigits.length >= 9) {
    const tail = directDigits.slice(-9);
    if (/^[0-9]{9}$/.test(tail)) matchedPhone = `+998${tail}`;
  }

  // b) So'zlardan
  if (!matchedPhone) {
    const UZ_NUMS = {
      'nol': 0, 'zero': 0, 'bir': 1, 'ikki': 2, 'uch': 3, 'to\'rt': 4, 'tort': 4,
      'besh': 5, 'olti': 6, 'yetti': 7, 'sakkiz': 8, 'to\'qqiz': 9, 'toqqiz': 9,
      'o\'n': 10, 'on': 10, 'yigirma': 20, 'o\'ttiz': 30, 'ottiz': 30, 'qirq': 40,
      'ellik': 50, 'oltmish': 60, 'yetmish': 70, 'sakson': 80, 'to\'qson': 90, 'toqson': 90
    };
    const words = lower.split(/[^a-z0-9']+/).filter(Boolean);
    let digitStr = '';
    let i = 0;
    while (i < words.length) {
      const w = words[i];
      if (/^\d+$/.test(w)) { digitStr += w; i++; continue; }
      if (UZ_NUMS[w] !== undefined && words[i + 1] === 'yuz') {
        let h = UZ_NUMS[w] * 100;
        i += 2;
        if (i < words.length && UZ_NUMS[words[i]] >= 10) { h += UZ_NUMS[words[i]]; i++; }
        if (i < words.length && UZ_NUMS[words[i]] < 10) { h += UZ_NUMS[words[i]]; i++; }
        digitStr += String(h);
        continue;
      }
      if (w === 'yuz') {
        let h = 100;
        i++;
        if (i < words.length && UZ_NUMS[words[i]] >= 10) { h += UZ_NUMS[words[i]]; i++; }
        if (i < words.length && UZ_NUMS[words[i]] < 10) { h += UZ_NUMS[words[i]]; i++; }
        digitStr += String(h);
        continue;
      }
      if (UZ_NUMS[w] !== undefined && UZ_NUMS[w] >= 10) {
        let t = UZ_NUMS[w];
        i++;
        if (i < words.length && UZ_NUMS[words[i]] < 10) { t += UZ_NUMS[words[i]]; i++; }
        digitStr += String(t);
        continue;
      }
      if (UZ_NUMS[w] !== undefined && UZ_NUMS[w] < 10) {
        digitStr += String(UZ_NUMS[w]);
        i++;
        continue;
      }
      if (digitStr.length >= 9) break;
      if (!/^(9[0-9]|88|77|33)/.test(digitStr)) digitStr = '';
      i++;
    }
    const m = digitStr.match(/(9[0-9]{8}|88[0-9]{7}|77[0-9]{7}|33[0-9]{7})/);
    if (m) matchedPhone = `+998${m[0]}`;
    else if (digitStr.length >= 9) matchedPhone = `+998${digitStr.slice(-9)}`;
  }

  // 3. Shifokor tanlash (Ism, familiya, mutaxassislik yoki yo'nalish bo'yicha)
  let matchedDoctor = null;
  // Suffix strip: "Barnoga" -> "barno", "Musayevaga" -> "musayeva", "Jamshidga" -> "jamshid"
  const cleanTokens = lower.split(/[^a-z']+/).map(t => t.replace(/(ga|ka|qa|ni|ning|dan|da|xon|opa|aka|doctor|shifokor|vrach)$/, ''));

  for (const doc of doctorsList) {
    const names = norm(doc.name).split(/\s+/);
    const firstName = names[0]?.replace(/[’‘`ʻʼ´]/g, "'");
    const lastName = names[1]?.replace(/[’‘`ʻʼ´]/g, "'");

    // Ism yoki familiya qatnashgan bo'lsa
    const matchName = cleanTokens.some(t => 
      (firstName && t.length >= 4 && firstName.startsWith(t)) ||
      (lastName && t.length >= 4 && lastName.startsWith(t)) ||
      (firstName && lower.includes(firstName)) ||
      (lastName && lower.includes(lastName))
    );

    if (matchName) {
      matchedDoctor = doc;
      break;
    }
  }

  // Agar shifokor nomi bilan topilmasa, mutaxassislik / yo'nalish bo'yicha qidiramiz
  if (!matchedDoctor) {
    if (lower.includes('uzi') || lower.includes('ultratovush') || lower.includes('ekoskopiya')) {
      matchedDoctor = doctorsList.find(d => d.category === 'uzi' || (d.specialties && d.specialties.some(s => /uzi/i.test(s))));
    } else if (lower.includes('ginekolog') || lower.includes('akusher') || lower.includes('reproduktolog')) {
      matchedDoctor = doctorsList.find(d => d.category === 'reproduktolog' || (d.specialties && d.specialties.some(s => /reproduktolog|ginekolog/i.test(s))));
    } else if (lower.includes('urolog') || lower.includes('androlog')) {
      matchedDoctor = doctorsList.find(d => (d.specialties && d.specialties.some(s => /urolog|androlog/i.test(s))));
    } else if (lower.includes('xirurg') || lower.includes('jarroh')) {
      matchedDoctor = doctorsList.find(d => d.category === 'urolog_xirurg' || (d.specialties && d.specialties.some(s => /xirurg/i.test(s))));
    } else if (lower.includes('laboratoriya') || lower.includes('tahlil') || lower.includes('qon tahlili')) {
      matchedDoctor = doctorsList.find(d => d.category === 'laborant');
    }
  }

  // 4. Bemor ism-familiyasi
  // O'zbekcha nutqda:
  // "Bemor Berdiyev Alisher", "ismim Alisher Berdiyev", "Mening ismim Nazokat Aliyeva", "Bemorimiz Shohista Qurbonova"
  let matchedName = '';
  const namePatterns = [
    /(?:bemor(?:imiz)?|ism(?:im)?|fuqaro)\s+([A-Z'ʼa-z]+(?:\s+[A-Z'ʼa-z]+)?)/i,
    /(?:keldi|yozing|qabulga)\s+([A-Z'ʼa-z]+\s+[A-Z'ʼa-z]+)/i,
    /^([A-Z'ʼa-z]+\s+[A-Z'ʼa-z]+)(?:\s+(?:telefon|nomer|tuman|\d|\+))/i
  ];

  for (const pat of namePatterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      const candidate = m[1].trim();
      // Filtrlash: "to'qson", "nomer", "telefon", "doktor" so'zlari ism bo'lmasin
      if (!/^(telefon|nomer|raqam|doktor|shifokor|bugun|ertaga|tuman|surxondaryo)/i.test(candidate)) {
        matchedName = candidate;
        break;
      }
    }
  }

  // Agar aniq pattern topilmasa: matn boshidagi 2 ta so'zni tekshiramiz agar ular shifokor yoki tuman bo'lmasa
  if (!matchedName) {
    const words = text.trim().split(/\s+/);
    if (words.length >= 2) {
      const firstTwo = `${words[0]} ${words[1]}`;
      const f1 = words[0].toLowerCase();
      const f2 = words[1].toLowerCase();
      const stopWords = ['bemor', 'telefon', 'nomer', 'mening', 'ismim', 'bugun', 'ertaga', 'salom', 'iltimos', 'uzi', 'doktor'];
      if (!stopWords.includes(f1) && !stopWords.includes(f2) && !/^\d+$/.test(f1)) {
        matchedName = firstTwo;
      }
    }
  }

  // Capitalize title
  if (matchedName) {
    matchedName = matchedName
      .replace(/[’‘`ʻʼ´]/g, "'")
      .split(/\s+/)
      .map(w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '')
      .join(' ');
  }

  return {
    patient_name: matchedName,
    phone: matchedPhone,
    doctor: matchedDoctor,
    district: matchedDistrict
  };
}

const DOCTORS = [
  { id: "doc-chorieva", name: "Chorieva Dilshoda", specialties: ["Reproduktolog", "Ginekolog"], category: "reproduktolog" },
  { id: "doc-qurbonov", name: "Qurbonov Xoltoji", specialties: ["Reproduktolog", "Androlog"], category: "reproduktolog" },
  { id: "doc-musayeva", name: "Musayeva Barno", specialties: ["UZI mutaxassisi", "Diagnostika"], category: "uzi" },
  { id: "doc-mirzayev", name: "Mirzayev Akmal", specialties: ["Xirurg", "Urolog"], category: "urolog_xirurg" },
  { id: "doc-jamshid", name: "Tursunpo'latov Jamshid", specialties: ["Urolog", "Xirurg", "UZI"], category: "urolog_xirurg" },
  { id: "doc-mengiqulov", name: "Mengiqulov Mansur", specialties: ["Laboratoriya boshlig'i"], category: "laborant" }
];

const DISTRICTS = ["Denov tumani", "Termiz shahri", "Jarqo'rg'on tumani", "Sho'rchi tumani"];

const testPhrases = [
  "Bemor Berdiyev Alisher, telefon to'qson uch besh yuz ellik besh yigirma bir nol to'qqiz, Barno Musayeva qabuliga",
  "Shohista Qurbonova Denov tumanidan nomeri 97 123 45 67 ginekologga yozing",
  "Mening ismim Jasur Karimov telefon to'qson to'rt uch yuz o'n ikki o'ttiz to'rt ellik olti Jamshid do'xtirga",
  "Bemor Valiyev Bobur UZI ko'rigiga Barnoga telefon 935552109",
  "Alisher Navoiy Termiz shahri qon tahliliga laboratoriyaga nomer 90 123 45 67"
];

for (const p of testPhrases) {
  console.log(`\nPHRASE: "${p}"`);
  console.log("RESULT:", parseVoiceReceptionInput(p, DOCTORS, DISTRICTS));
}
