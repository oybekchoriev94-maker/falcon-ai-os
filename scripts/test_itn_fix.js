function testNormalizeNumbersInText(text) {
  const UZ_NUMS = {
    'nol': 0, 'bir': 1, 'ikki': 2, 'uch': 3, 'to\'rt': 4, 'tort': 4,
    'besh': 5, 'olti': 6, 'yetti': 7, 'sakkiz': 8, 'to\'qqiz': 9, 'toqqiz': 9,
    'o\'n': 10, 'on': 10, 'yigirma': 20, 'o\'ttiz': 30, 'ottiz': 30, 'qirq': 40,
    'ellik': 50, 'oltmish': 60, 'yetmish': 70, 'sakson': 80, 'to\'qson': 90, 'toqson': 90,
    'yuz': 100, 'ming': 1000
  };
  function cleanWord(w) { return String(w || '').toLowerCase().replace(/[,.:;!?()]/g, ''); }
  function isNumWord(w) { return UZ_NUMS[cleanWord(w)] !== undefined; }
  function getNumVal(w) { return UZ_NUMS[cleanWord(w)] ?? null; }

  const words = text.split(/\s+/);
  const resultWords = [];
  let i = 0;

  while (i < words.length) {
    const w = words[i];

    if (isNumWord(w)) {
      let currentTotal = 0;
      let temp = 0;
      let hadTens = false;
      let hadUnit = false;
      let trailingPunct = w.match(/[,.:;!?]+$/)?.[0] || '';
      let j = i;

      while (j < words.length && isNumWord(words[j])) {
        const val = getNumVal(words[j]);
        trailingPunct = words[j].match(/[,.:;!?]+$/)?.[0] || '';

        // O'nlikdan keyin birlik kelgan bo'lsa (masalan 93) va keyingi so'z ming bo'lmasa — bu yangi son
        if (hadUnit && val !== 1000) break;
        // O'nlikdan keyin yuzlik kelsa (masalan 90 dan keyin 100) — yangi son
        if (hadTens && val === 100) break;

        if (val === 1000) {
          temp = (temp === 0 ? 1 : temp) * 1000;
          currentTotal += temp;
          temp = 0;
          hadTens = false;
          hadUnit = false;
        } else if (val === 100) {
          if (temp > 0 && temp < 10) temp = temp * 100;
          else temp = 100;
          currentTotal += temp;
          temp = 0;
          hadTens = false;
          hadUnit = false;
        } else if (val >= 10 && val <= 90) {
          if (hadTens) break;
          temp += val;
          hadTens = true;
        } else {
          // Birlik (0-9)
          if (temp > 0 && !hadTens && temp < 10) {
            // Ikkita birlik ketma-ket (masalan "nol to'qqiz")
            break;
          }
          temp += val;
          if (hadTens) hadUnit = true;
        }
        j++;
      }
      currentTotal += temp;
      resultWords.push(String(currentTotal) + trailingPunct);
      i = j;
    } else {
      resultWords.push(w);
      i++;
    }
  }
  return resultWords.join(' ');
}

console.log("TEST 1:", testNormalizeNumbersInText("Telefonim to'qson uch besh yuz ellik besh yigirma bir nol to'qqiz"));
console.log("TEST 2:", testNormalizeNumbersInText("Bemor qon bosimi bir yuz yigirma ga sakson, harorati o'ttiz yetti"));
console.log("TEST 3:", testNormalizeNumbersInText("Nomer to'qson yetti bir yuz yigirma uch qirq besh oltmish yetti"));
