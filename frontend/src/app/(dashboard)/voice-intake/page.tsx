"use client";

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  Mic,
  MicOff,
  Search,
  User,
  Phone,
  DoorOpen,
  CheckCircle2,
  Scan,
  FlaskConical,
  Stethoscope,
  FileText,
  Zap,
  Activity,
  CreditCard,
  Banknote,
  Sparkles,
  ChevronRight,
  Printer,
  Calendar,
  X,
  Plus,
  Clock,
  MapPin,
  Check,
  ChevronDown,
  Building2,
} from "lucide-react";

interface Doctor {
  id: string;
  name: string;
  specialties: string[];
  category: "reproduktolog" | "urolog_xirurg" | "uzi" | "laborant";
  room: string;
  queueCount: number;
  avatarUrl: string;
  shift: string;
}

interface ServiceItem {
  id: string;
  title: string;
  price: number;
  category: string;
  durationMin?: number;
}

// ============================================================
// OQTOSH KLINIKASI — BAZADAGI HAQIQIY SHIFOKORLAR REESTRI
// ============================================================
const DOCTORS: Doctor[] = [
  {
    id: "doc-chorieva",
    name: "Chorieva Dilshoda",
    specialties: ["Reproduktolog", "Ginekolog"],
    category: "reproduktolog",
    room: "108-xona",
    queueCount: 4,
    avatarUrl: "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-qurbonov",
    name: "Qurbonov Xoltoji",
    specialties: ["Reproduktolog", "Androlog"],
    category: "reproduktolog",
    room: "208-xona",
    queueCount: 1,
    avatarUrl: "https://images.unsplash.com/photo-1582750433449-648ed127bb54?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-musayeva",
    name: "Musayeva Barno",
    specialties: ["UZI mutaxassisi", "Diagnostika"],
    category: "uzi",
    room: "104-xona",
    queueCount: 3,
    avatarUrl: "https://images.unsplash.com/photo-1594824476967-48c8b964273f?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-mirzayev",
    name: "Mirzayev Akmal",
    specialties: ["Xirurg", "Urolog"],
    category: "urolog_xirurg",
    room: "201-xona",
    queueCount: 2,
    avatarUrl: "https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-jamshid",
    name: "Tursunpo'latov Jamshid",
    specialties: ["Urolog", "Xirurg", "UZI"],
    category: "urolog_xirurg",
    room: "203-xona",
    queueCount: 1,
    avatarUrl: "https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-behruz",
    name: "Tursunpulatov Behruz",
    specialties: ["Urolog", "Xirurg"],
    category: "urolog_xirurg",
    room: "205-xona",
    queueCount: 0,
    avatarUrl: "https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-jurayeva",
    name: "Jo'rayeva Dildora",
    specialties: ["Reproduktolog"],
    category: "reproduktolog",
    room: "110-xona",
    queueCount: 2,
    avatarUrl: "https://images.unsplash.com/photo-1651008376811-b90baee60c1f?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-aramova",
    name: "Aramova Faroxat",
    specialties: ["Reproduktolog"],
    category: "reproduktolog",
    room: "112-xona",
    queueCount: 3,
    avatarUrl: "https://images.unsplash.com/photo-1527613426441-4da17471b66d?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-bobokulova",
    name: "Bobokulova Zamira",
    specialties: ["Reproduktolog"],
    category: "reproduktolog",
    room: "109-xona",
    queueCount: 2,
    avatarUrl: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-islom",
    name: "Tursunpulatov Islom",
    specialties: ["Reproduktolog"],
    category: "reproduktolog",
    room: "206-xona",
    queueCount: 1,
    avatarUrl: "https://images.unsplash.com/photo-1622902046580-2b47f47f5471?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-eshboriyeva",
    name: "Eshboriyeva Nargiza",
    specialties: ["Reproduktolog"],
    category: "reproduktolog",
    room: "111-xona",
    queueCount: 0,
    avatarUrl: "https://images.unsplash.com/photo-1594824813681-79e0a02cb858?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
  {
    id: "doc-mengiqulov",
    name: "Mengiqulov Mansur",
    specialties: ["Laboratoriya boshlig'i", "Klinik biokimyo"],
    category: "laborant",
    room: "102-xona",
    queueCount: 5,
    avatarUrl: "https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?auto=format&fit=crop&w=250&q=80",
    shift: "08:00 - 17:00",
  },
];

// Surxondaryo viloyati tumanlari
const DISTRICTS = [
  "Denov tumani",
  "Termiz shahri",
  "Angor tumani",
  "Bandixon tumani",
  "Boysun tumani",
  "Jarqo'rg'on tumani",
  "Muzrabot tumani",
  "Oltinsoy tumani",
  "Qiziriq tumani",
  "Qumqo'rg'on tumani",
  "Sariosiyo tumani",
  "Sherobod tumani",
  "Sho'rchi tumani",
  "Termiz tumani",
  "Uzun tumani",
];

// ============================================================
// OQTOSH KLINIKASI BAZASIDAGI HAQIQIY NARXLAR VA XIZMATLAR
// ============================================================
const SERVICES_MAP: Record<string, ServiceItem[]> = {
  reproduktolog: [
    { id: "srv-rep-1", title: "Reproduktolog — 1-qabul", price: 200000, category: "Shifokor qabuli", durationMin: 30 },
    { id: "srv-rep-2", title: "Reproduktolog — qayta qabul", price: 100000, category: "Shifokor qabuli", durationMin: 20 },
    { id: "srv-rep-3", title: "Shifokor ko'rigi", price: 80000, category: "Shifokor qabuli", durationMin: 20 },
    { id: "srv-rep-4", title: "UZI: follikulometriya", price: 80000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-rep-5", title: "UZI: kichik chanoq", price: 80000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-rep-6", title: "Gonadotropin (hCG gormon)", price: 70000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-rep-7", title: "LG / LH (lyuteinlovchi gormon)", price: 70000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-rep-8", title: "Prolaktin (PRL)", price: 70000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-rep-9", title: "Progesteron", price: 70000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-rep-10", title: "HE4 tuxumdon saratoni markeri", price: 185000, category: "Onkomarker", durationMin: 15 },
  ],
  urolog_xirurg: [
    { id: "srv-uro-1", title: "Urolog qabuli", price: 80000, category: "Shifokor qabuli", durationMin: 20 },
    { id: "srv-uro-2", title: "Xirurg qabuli", price: 80000, category: "Shifokor qabuli", durationMin: 20 },
    { id: "srv-uro-3", title: "UZI: prostata", price: 80000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uro-4", title: "UZI: qorin bo'shlig'i (jigar, taloq, o't)", price: 100000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uro-5", title: "Umumiy PSA (prostata onkomarkeri)", price: 85000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-uro-6", title: "Qonning umumiy tahlili (UQT)", price: 65000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-uro-7", title: "Siydikning umumiy tahlili", price: 35000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-uro-8", title: "Kontrastli urografiya", price: 315000, category: "Rentgen", durationMin: 30 },
  ],
  uzi: [
    { id: "srv-uzi-1", title: "UZI: qorin bo'shlig'i", price: 100000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uzi-2", title: "UZI: homiladorlik", price: 80000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uzi-3", title: "UZI: homiladorlik + dopler", price: 150000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uzi-4", title: "UZI: homiladorlik (egizak)", price: 125000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uzi-5", title: "UZI: kichik chanoq", price: 80000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uzi-6", title: "UZI: sut bezi", price: 80000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uzi-7", title: "UZI: qalqonsimon bez", price: 80000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uzi-8", title: "UZI: prostata", price: 80000, category: "UZI Diagnostika", durationMin: 20 },
    { id: "srv-uzi-9", title: "UZI: 1 a'zo", price: 60000, category: "UZI Diagnostika", durationMin: 15 },
  ],
  laborant: [
    { id: "srv-lab-1", title: "Qonning umumiy tahlili", price: 65000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-lab-2", title: "Siydikning umumiy tahlili", price: 35000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-lab-3", title: "Qon guruhi va rezus-faktor", price: 65000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-lab-4", title: "Qand (glyukoza)", price: 22000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-lab-5", title: "ALT va AST (jigar fermentlari)", price: 50000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-lab-6", title: "Umumiy bilirubin", price: 25000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-lab-7", title: "Kreatinin va Karbamid", price: 52000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-lab-8", title: "Fibrinogen va Koagulogramma", price: 56000, category: "Laboratoriya", durationMin: 10 },
    { id: "srv-lab-9", title: "EKG (elektrokardiogramma)", price: 55000, category: "Diagnostika", durationMin: 15 },
  ],
};

// Qo'shimcha tekshiruvlar katalogi (bemorga birdan laboratoriya yoki rentgen qo'shish uchun)
const EXTRA_SERVICES: ServiceItem[] = [
  { id: "extra-ekg", title: "EKG (elektrokardiogramma)", price: 55000, category: "EKG / Diagnostika" },
  { id: "extra-rent-k", title: "Rentgen: ko'krak qafasi", price: 90000, category: "Rentgen" },
  { id: "extra-rent-b", title: "Rentgen: bel umurtqasi", price: 90000, category: "Rentgen" },
  { id: "extra-gis", title: "Gisterosalpingografiya", price: 400000, category: "Rentgen · Kontrastli" },
  { id: "extra-fizio-p", title: "Parafinoterapiya", price: 400000, category: "Fizioterapiya" },
  { id: "extra-fizio-e", title: "Elektroforez", price: 40000, category: "Fizioterapiya" },
  { id: "extra-fizio-z", title: "Zarbli-to'lqinli terapiya", price: 160000, category: "Fizioterapiya" },
  { id: "extra-torch-t", title: "Toksoplazma IgG", price: 40000, category: "Laboratoriya · TORCH" },
  { id: "extra-torch-x", title: "Xlamidiya IgG", price: 40000, category: "Laboratoriya · TORCH" },
  { id: "extra-torch-s", title: "Sitomegalovirus IgG", price: 40000, category: "Laboratoriya · TORCH" },
];

export default function VoiceIntakeResponsivePage() {
  const [lang, setLang] = useState<"uz" | "ru">("uz");
  const [isListening, setIsListening] = useState(false);
  const [speechTranscript, setSpeechTranscript] = useState<string>("");
  const recognitionRef = useRef<any>(null);

  // Tanlangan shifokor va xizmatlar
  const [doctorCategoryFilter, setDoctorCategoryFilter] = useState<string>("all");
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("doc-chorieva");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(["srv-rep-1", "srv-rep-4"]);
  const [extraServiceIds, setExtraServiceIds] = useState<string[]>([]);
  const [showExtraServices, setShowExtraServices] = useState<boolean>(false);

  // Bemor ma'lumotlari
  const [patientName, setPatientName] = useState("Nazokat Aliyeva");
  const [phone, setPhone] = useState("93 555 21 09");
  const [district, setDistrict] = useState("Denov tumani");
  const [appointmentDate, setAppointmentDate] = useState("2026-10-29");
  const [selectedTime, setSelectedTime] = useState<string>("14:30");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "online">("cash");

  // Kassa taloni / Modal
  const [showReceiptModal, setShowReceiptModal] = useState<boolean>(false);
  const [ticketNumber, setTicketNumber] = useState<string>("OQ-2401");

  // Tanlangan shifokor
  const activeDoctor = DOCTORS.find((d) => d.id === selectedDoctorId) || DOCTORS[0];
  const availableServices = SERVICES_MAP[activeDoctor.category] || SERVICES_MAP.reproduktolog;

  // Filtr bo'yicha shifokorlar
  const filteredDoctors = DOCTORS.filter((d) => {
    if (doctorCategoryFilter === "all") return true;
    if (doctorCategoryFilter === "reproduktolog") return d.category === "reproduktolog";
    if (doctorCategoryFilter === "urolog_xirurg") return d.category === "urolog_xirurg";
    if (doctorCategoryFilter === "uzi") return d.category === "uzi";
    if (doctorCategoryFilter === "laborant") return d.category === "laborant";
    return true;
  });

  // Web Speech API
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = lang === "uz" ? "uz-UZ" : "ru-RU";

        recognition.onresult = (event: any) => {
          let currentText = "";
          for (let i = 0; i < event.results.length; i++) {
            currentText += event.results[i][0].transcript;
          }
          setSpeechTranscript(currentText);

          // Ovozdan avtomatik bemor ma'lumotlarini aniqlash
          parseVoiceInput(currentText);
        };

        recognition.onerror = () => {
          setIsListening(false);
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
      }
    }
  }, [lang]);

  const toggleListening = () => {
    if (!recognitionRef.current) {
      toast.info("Brauzeringiz ovozli qabulni qo'llab-quvvatlamaydi. Mikrofon tugmasi namunaviy ishlaydi.");
      setIsListening(!isListening);
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      setSpeechTranscript("");
      try {
        recognitionRef.current.lang = lang === "uz" ? "uz-UZ" : "ru-RU";
        recognitionRef.current.start();
        setIsListening(true);
        toast.success("Ovozli qabul boshlandi. Bemor ismi va ma'lumotlarini ayting...");
      } catch (e) {
        recognitionRef.current.stop();
        setIsListening(false);
      }
    }
  };

  // Ovozdan ma'lumotlarni tahlil qilish (Ism, Telefon, Shifokor, Tuman)
  const parseVoiceInput = (text: string) => {
    if (!text || text.trim().length < 3) return;
    const lower = text.toLowerCase().replace(/[’‘`ʻʼ´]/g, "'");

    // 1. Surxondaryo tumanlarini aniqlash
    for (const d of DISTRICTS) {
      const tumanName = d.toLowerCase().replace(" tumani", "").replace(" shahri", "");
      if (lower.includes(tumanName)) {
        setDistrict(d);
        break;
      }
    }

    // 2. Telefon raqamini aniqlash (raqamlar yoki so'zlar orqali)
    let detectedPhone = "";
    // a) To'g'ridan-to'g'ri raqamlar
    const directDigits = lower.replace(/\D/g, "");
    if (directDigits.length >= 9) {
      const tail = directDigits.slice(-9);
      if (/^[0-9]{9}$/.test(tail)) {
        detectedPhone = `${tail.slice(0, 2)} ${tail.slice(2, 5)} ${tail.slice(5, 7)} ${tail.slice(7, 9)}`;
      }
    }

    // b) O'zbekcha so'z bilan aytilgan sonlar ("to'qson uch besh yuz ellik besh...")
    if (!detectedPhone) {
      const UZ_NUMS: Record<string, number> = {
        nol: 0, zero: 0, bir: 1, ikki: 2, uch: 3, "to'rt": 4, tort: 4,
        besh: 5, olti: 6, yetti: 7, sakkiz: 8, "to'qqiz": 9, toqqiz: 9,
        "o'n": 10, on: 10, yigirma: 20, "o'ttiz": 30, ottiz: 30, qirq: 40,
        ellik: 50, oltmish: 60, yetmish: 70, sakson: 80, "to'qson": 90, toqson: 90
      };
      const words = lower.split(/[^a-z0-9']+/).filter(Boolean);
      let digitStr = "";
      let i = 0;
      while (i < words.length) {
        const w = words[i];
        if (/^\d+$/.test(w)) { digitStr += w; i++; continue; }
        if (UZ_NUMS[w] !== undefined && words[i + 1] === "yuz") {
          let h = UZ_NUMS[w] * 100;
          i += 2;
          if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] >= 10) { h += UZ_NUMS[words[i]]; i++; }
          if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] < 10) { h += UZ_NUMS[words[i]]; i++; }
          digitStr += String(h);
          continue;
        }
        if (w === "yuz") {
          let h = 100;
          i++;
          if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] >= 10) { h += UZ_NUMS[words[i]]; i++; }
          if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] < 10) { h += UZ_NUMS[words[i]]; i++; }
          digitStr += String(h);
          continue;
        }
        if (UZ_NUMS[w] !== undefined && UZ_NUMS[w] >= 10) {
          let t = UZ_NUMS[w];
          i++;
          if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] < 10) { t += UZ_NUMS[words[i]]; i++; }
          digitStr += String(t);
          continue;
        }
        if (UZ_NUMS[w] !== undefined && UZ_NUMS[w] < 10) {
          digitStr += String(UZ_NUMS[w]);
          i++;
          continue;
        }
        if (digitStr.length >= 9) break;
        if (!/^(9[0-9]|88|77|33)/.test(digitStr)) digitStr = "";
        i++;
      }
      const m = digitStr.match(/(9[0-9]{8}|88[0-9]{7}|77[0-9]{7}|33[0-9]{7})/);
      if (m) {
        const raw = m[0];
        detectedPhone = `${raw.slice(0, 2)} ${raw.slice(2, 5)} ${raw.slice(5, 7)} ${raw.slice(7, 9)}`;
      } else if (digitStr.length >= 9) {
        const tail = digitStr.slice(-9);
        detectedPhone = `${tail.slice(0, 2)} ${tail.slice(2, 5)} ${tail.slice(5, 7)} ${tail.slice(7, 9)}`;
      }
    }
    if (detectedPhone) {
      setPhone(detectedPhone);
    }

    // 3. Shifokorni tanlash (Ism, familiya, qo'shimchalar yoki mutaxassislik bo'yicha)
    let foundDoc: Doctor | null = null;
    const cleanTokens = lower.split(/[^a-z']+/).map(t => t.replace(/(ga|ka|qa|ni|ning|dan|da|xon|opa|aka|doctor|shifokor|vrach)$/, ''));

    for (const doc of DOCTORS) {
      const parts = doc.name.toLowerCase().replace(/[’‘`ʻʼ´]/g, "'").split(/\s+/);
      const fn = parts[1] || ""; // Masalan "Dilshoda", "Barno", "Jamshid"
      const ln = parts[0] || ""; // Masalan "Chorieva", "Musayeva", "Tursunpo'latov"

      const match = cleanTokens.some(t =>
        (fn && t.length >= 3 && fn.startsWith(t)) ||
        (ln && t.length >= 3 && ln.startsWith(t)) ||
        (fn && lower.includes(fn)) ||
        (ln && lower.includes(ln))
      );
      if (match) {
        foundDoc = doc;
        break;
      }
    }

    // Agar ism bo'yicha topilmasa, mutaxassislik yoki xizmat bo'yicha:
    if (!foundDoc) {
      if (lower.includes("uzi") || lower.includes("ultratovush") || lower.includes("ekoskopiya")) {
        foundDoc = DOCTORS.find(d => d.category === "uzi") || null;
      } else if (lower.includes("ginekolog") || lower.includes("akusher") || lower.includes("reproduktolog")) {
        foundDoc = DOCTORS.find(d => d.category === "reproduktolog") || null;
      } else if (lower.includes("urolog") || lower.includes("androlog")) {
        foundDoc = DOCTORS.find(d => d.specialties.some(s => /urolog|androlog/i.test(s))) || null;
      } else if (lower.includes("xirurg") || lower.includes("jarroh")) {
        foundDoc = DOCTORS.find(d => d.category === "urolog_xirurg") || null;
      } else if (lower.includes("laboratoriya") || lower.includes("tahlil") || lower.includes("qon")) {
        foundDoc = DOCTORS.find(d => d.category === "laborant") || null;
      }
    }

    if (foundDoc) {
      setSelectedDoctorId(foundDoc.id);
      const srvs = SERVICES_MAP[foundDoc.category] || SERVICES_MAP.reproduktolog;
      if (srvs.length > 0) {
        setSelectedServiceIds([srvs[0].id]);
      }
    }

    // 4. Bemor ism-familiyasini aniqlash
    let detectedName = "";
    const nameMatch = text.match(/(?:bemor(?:imiz)?|ism(?:im)?|fuqaro)\s+([A-Z'ʼa-z]+(?:\s+[A-Z'ʼa-z]+)?)/i) ||
                      text.match(/^([A-Z'ʼa-z]+\s+[A-Z'ʼa-z]+)(?:\s+(?:telefon|nomer|tuman|\d|\+))/i);
    if (nameMatch && nameMatch[1]) {
      const cand = nameMatch[1].trim();
      if (!/^(telefon|nomer|raqam|doktor|shifokor|bugun|ertaga|tuman|surxondaryo)/i.test(cand)) {
        detectedName = cand;
      }
    }

    if (!detectedName) {
      const words = text.trim().split(/\s+/);
      if (words.length >= 2) {
        const w0 = words[0].toLowerCase();
        const w1 = words[1].toLowerCase();
        const stopWords = ['bemor', 'telefon', 'nomer', 'mening', 'ismim', 'bugun', 'ertaga', 'salom', 'iltimos', 'uzi', 'doktor'];
        if (!stopWords.includes(w0) && !stopWords.includes(w1) && !/^\d+$/.test(w0)) {
          detectedName = `${words[0]} ${words[1]}`;
        }
      }
    }

    if (detectedName) {
      const formatted = detectedName
        .replace(/[’‘`ʻʼ´]/g, "'")
        .split(/\s+/)
        .map(w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : "")
        .join(" ");
      setPatientName(formatted);
    }
  };

  // Shifokor xizmatini tanlash/bekor qilish
  const toggleServiceSelection = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Qo'shimcha tekshiruvni tanlash/bekor qilish
  const toggleExtraService = (id: string) => {
    setExtraServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Jami to'lov miqdori
  const doctorServicesTotal = selectedServiceIds.reduce((sum, sId) => {
    const found = availableServices.find((s) => s.id === sId);
    return sum + (found ? found.price : 0);
  }, 0);

  const extraServicesTotal = extraServiceIds.reduce((sum, sId) => {
    const found = EXTRA_SERVICES.find((s) => s.id === sId);
    return sum + (found ? found.price : 0);
  }, 0);

  const totalAmount = doctorServicesTotal + extraServicesTotal;

  // Bemor ro'yxatga olish va kassa chekini chiqarish
  const handleCheckout = () => {
    if (!patientName.trim()) {
      toast.error("Iltimos, bemor ism-familiyasini kiriting!");
      return;
    }
    if (selectedServiceIds.length === 0 && extraServiceIds.length === 0) {
      toast.error("Kamida bitta xizmat tanlanishi kerak!");
      return;
    }

    const randomNum = Math.floor(1000 + Math.random() * 9000);
    setTicketNumber(`OQ-${randomNum}`);
    setShowReceiptModal(true);
    toast.success("Bemor muvaffaqiyatli qabulga yozildi!");
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-3.5 sm:p-5 lg:p-8 text-slate-800">
      {/* ============================================================
          TOP HEADER: Brand & Section Title
      ============================================================ */}
      <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-600 text-white flex items-center justify-center shadow-md shadow-sky-600/20">
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                Ovozli qabul va Tezkor Ro&apos;yxatga olish
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Oqtosh Baza Faol
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Shifokorni tanlang — Oqtosh klinikasi bazasidagi narxlar va xizmatlar avtomatik ko&apos;rsatiladi
              </p>
            </div>
          </div>
        </div>

        {/* Tezkor Filial & Holat */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 shadow-2xs text-xs font-semibold text-slate-700">
            <Building2 className="w-3.5 h-3.5 text-sky-600" />
            <span>Oqtosh Markaziy Filiali</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-100 text-xs font-bold text-sky-700">
            Smena: 08:00 – 17:00
          </div>
        </div>
      </div>

      {/* ============================================================
          MAIN 3-COLUMN RESPONSIVE GRID
          Desktop: 4 cols | 5 cols | 3 cols
          Tablet: 12 cols (Stacked nicely)
          Mobile: Single column fluid
      ============================================================ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* ============================================================
            LEFT COLUMN (4 Cols): Voice Recognition + Patient Info
        ============================================================ */}
        <div className="lg:col-span-4 space-y-5">
          {/* Voice AI Card */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                AI Ovozli Yordamchi
              </span>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setLang("uz")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                    lang === "uz" ? "bg-white text-sky-700 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  🇺🇿 UZ
                </button>
                <button
                  type="button"
                  onClick={() => setLang("ru")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                    lang === "ru" ? "bg-white text-sky-700 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  🇷🇺 RU
                </button>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center py-4 bg-gradient-to-b from-slate-50/50 to-white rounded-xl border border-slate-100">
              <button
                type="button"
                onClick={toggleListening}
                className={`relative w-20 h-20 sm:w-22 sm:h-22 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                  isListening
                    ? "bg-rose-500 text-white shadow-lg shadow-rose-500/30 scale-105"
                    : "bg-sky-50 text-sky-600 hover:bg-sky-100 border-2 border-sky-200/80"
                }`}
                title="Gapirish uchun bosing"
              >
                {isListening && (
                  <span className="absolute inset-0 rounded-full bg-rose-400 animate-ping opacity-35" />
                )}
                {isListening ? (
                  <Mic className="w-8 h-8 animate-pulse text-white" />
                ) : (
                  <Mic className="w-8 h-8 text-sky-600" />
                )}
              </button>
              <p className="mt-3 text-sm font-bold text-slate-800">
                {isListening ? "Tinglanmoqda... Gapiring" : "Ovozli qabulni boshlash"}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {isListening ? "Ism, tuman yoki telefonni ayting" : "Mikrofonni bosing va ovoz bering"}
              </p>

              {speechTranscript && (
                <div className="mt-3 mx-2 p-2.5 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900 font-medium w-full text-center">
                  &ldquo;{speechTranscript}&rdquo;
                </div>
              )}
            </div>

            <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600 leading-relaxed">
              <span className="font-bold text-slate-800">Namuna aytish: </span>
              &ldquo;Nazokat Aliyeva, Denov tumani, 93 555 21 09, Dilshoda Chorieva qabuliga&rdquo;
            </div>
          </div>

          {/* Patient Details Form */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4 text-sky-600" />
                Bemor ma&apos;lumotlari
              </h2>
              <span className="text-[11px] text-slate-400">* Majburiy</span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                Bemor F.I.SH. *
              </label>
              <input
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Masalan: Nazokat Aliyeva"
                className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                Telefon raqami *
              </label>
              <div className="flex">
                <span className="inline-flex items-center px-3.5 text-sm font-bold text-slate-500 bg-slate-100 border border-r-0 border-slate-200 rounded-l-xl">
                  +998
                </span>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="93 555 21 09"
                  className="w-full px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-50/70 border border-slate-200 rounded-r-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Tuman / Hudud
                </label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs sm:text-sm font-medium text-slate-800 bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none"
                >
                  {DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Qabul sanasi
                </label>
                <input
                  type="date"
                  value={appointmentDate}
                  onChange={(e) => setAppointmentDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white"
                />
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================
            CENTER COLUMN (5 Cols): Doctor Selection + Contextual Services
        ============================================================ */}
        <div className="lg:col-span-5 space-y-5">
          {/* Doctor Selection Grid */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/80 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Oqtosh Shifokorlari ({DOCTORS.length} nafar)
                </h2>
                <p className="text-xs text-slate-500">
                  Shifokorni tanlang — uning mutaxassisligiga mos xizmatlar avtomatik chiqadi
                </p>
              </div>
            </div>

            {/* Specialty Filter Buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-thin mb-3.5">
              {[
                { key: "all", label: "Barchasi" },
                { key: "reproduktolog", label: "Reproduktologlar" },
                { key: "urolog_xirurg", label: "Urolog / Xirurg" },
                { key: "uzi", label: "UZI Diagnostika" },
                { key: "laborant", label: "Laboratoriya" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setDoctorCategoryFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                    doctorCategoryFilter === tab.key
                      ? "bg-sky-600 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Doctors Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1 scrollbar-thin">
              {filteredDoctors.map((doc) => {
                const isSelected = selectedDoctorId === doc.id;
                return (
                  <motion.div
                    key={doc.id}
                    whileHover={{ y: -1 }}
                    onClick={() => {
                      setSelectedDoctorId(doc.id);
                      // Shifokor o'zgarganda birinchi mos xizmatni avtomatik belgilaymiz
                      const newSrvs = SERVICES_MAP[doc.category] || SERVICES_MAP.reproduktolog;
                      setSelectedServiceIds([newSrvs[0].id]);
                    }}
                    className={`group p-3 sm:p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center gap-3 ${
                      isSelected
                        ? "bg-sky-50/90 border-sky-500 ring-2 ring-sky-500/20 shadow-sm"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <img
                      src={doc.avatarUrl}
                      alt={doc.name}
                      className="w-13 h-13 rounded-xl object-cover border border-slate-200 shadow-2xs shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {doc.name}
                        </h3>
                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-semibold text-sky-700 mt-0.5 truncate">
                        {doc.specialties.join(" • ")}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                        <span className="flex items-center gap-1 font-semibold text-slate-700">
                          <DoorOpen className="w-3 h-3 text-slate-400" />
                          {doc.room}
                        </span>
                        <span className="text-amber-600 font-bold">
                          Navbat: {doc.queueCount}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>

          {/* Contextual Services for Selected Doctor */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <span>{activeDoctor.name} xizmatlari</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                    {activeDoctor.room}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ixtisoslik: <strong className="text-slate-700">{activeDoctor.specialties.join(", ")}</strong>
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-sky-50 text-sky-700 border border-sky-200">
                {availableServices.length} ta xizmat
              </span>
            </div>

            {/* Services List */}
            <div className="space-y-2 mt-3 max-h-[320px] overflow-y-auto pr-1 scrollbar-thin">
              {availableServices.map((srv) => {
                const isChecked = selectedServiceIds.includes(srv.id);
                return (
                  <div
                    key={srv.id}
                    onClick={() => toggleServiceSelection(srv.id)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                      isChecked
                        ? "bg-sky-50/70 border-sky-500 text-slate-900 shadow-2xs"
                        : "bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 pr-2">
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
                          isChecked
                            ? "bg-sky-600 border-sky-600 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {srv.title}
                        </p>
                        <div className="flex items-center gap-2 text-[10px] text-slate-500 font-medium">
                          <span>{srv.category}</span>
                          {srv.durationMin && <span>• ~{srv.durationMin} daq</span>}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs sm:text-sm font-extrabold text-sky-700 whitespace-nowrap">
                      {srv.price.toLocaleString()} so&apos;m
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Accordion for Extra Clinic Services (Laboratoriya, Rentgen, Fizioterapiya) */}
            <div className="mt-4 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowExtraServices(!showExtraServices)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-700 hover:text-sky-600 p-2 rounded-xl bg-slate-50 hover:bg-sky-50/50 transition-all cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Plus className="w-3.5 h-3.5 text-sky-600" />
                  Qo&apos;shimcha tekshiruvlar (Laboratoriya, Rentgen, EKG)
                  {extraServiceIds.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white text-[10px]">
                      +{extraServiceIds.length} ta
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    showExtraServices ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showExtraServices && (
                <div className="mt-3 space-y-2 max-h-[220px] overflow-y-auto pr-1 scrollbar-thin">
                  {EXTRA_SERVICES.map((extra) => {
                    const isChecked = extraServiceIds.includes(extra.id);
                    return (
                      <div
                        key={extra.id}
                        onClick={() => toggleExtraService(extra.id)}
                        className={`p-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-all ${
                          isChecked
                            ? "bg-emerald-50/80 border-emerald-500 font-semibold"
                            : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 pr-2">
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              isChecked
                                ? "bg-emerald-600 border-emerald-600 text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-800">{extra.title}</p>
                            <span className="text-[10px] text-slate-400">{extra.category}</span>
                          </div>
                        </div>
                        <span className="font-bold text-emerald-700 whitespace-nowrap">
                          {extra.price.toLocaleString()} so&apos;m
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ============================================================
            RIGHT COLUMN (3 Cols): Sticky Summary & Checkout Ticket
        ============================================================ */}
        <div className="lg:col-span-3 sticky top-6 space-y-4">
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/80 shadow-sm space-y-4">
            <div className="pb-3 border-b border-slate-100 flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600">
                  Kassa va Navbat Taloni
                </span>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5 truncate max-w-[190px]">
                  {patientName || "Yangi bemor"}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  +998 {phone} • {district}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold text-slate-400">Sana:</span>
                <p className="text-xs font-bold text-slate-700">{appointmentDate}</p>
              </div>
            </div>

            {/* Selected Doctor Badge */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center gap-3">
              <img
                src={activeDoctor.avatarUrl}
                alt={activeDoctor.name}
                className="w-11 h-11 rounded-xl object-cover border border-slate-200"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 truncate">{activeDoctor.name}</p>
                <p className="text-[11px] text-sky-700 font-semibold truncate">
                  {activeDoctor.specialties[0]}
                </p>
                <div className="flex items-center justify-between text-[10px] text-slate-500 mt-0.5">
                  <span className="font-bold text-slate-700">{activeDoctor.room}</span>
                  <span className="text-amber-600 font-bold">Navbat: {activeDoctor.queueCount}</span>
                </div>
              </div>
            </div>

            {/* Time Slot Selection */}
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                Qabul vaqti *
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {["08:30", "09:00", "09:30", "11:00", "14:00", "14:30", "15:00", "16:00", "16:30"].map(
                  (slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSelectedTime(slot)}
                      className={`py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        selectedTime === slot
                          ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {slot}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Itemized Services Checkout List */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100 max-h-[160px] overflow-y-auto pr-1 scrollbar-thin">
              <span className="text-xs font-bold text-slate-500 block mb-1">
                Tanlangan xizmatlar ({selectedServiceIds.length + extraServiceIds.length} ta)
              </span>

              {/* Shifokor xizmatlari */}
              {selectedServiceIds.map((sId) => {
                const srv = availableServices.find((s) => s.id === sId);
                if (!srv) return null;
                return (
                  <div key={sId} className="flex items-center justify-between text-xs py-1 border-b border-slate-50">
                    <span className="font-medium text-slate-700 truncate max-w-[150px]">{srv.title}</span>
                    <span className="font-bold text-slate-900">{srv.price.toLocaleString()} so&apos;m</span>
                  </div>
                );
              })}

              {/* Qo'shimcha xizmatlar */}
              {extraServiceIds.map((eId) => {
                const srv = EXTRA_SERVICES.find((s) => s.id === eId);
                if (!srv) return null;
                return (
                  <div key={eId} className="flex items-center justify-between text-xs py-1 text-emerald-800 border-b border-slate-50">
                    <span className="font-medium truncate max-w-[150px]">+ {srv.title}</span>
                    <span className="font-bold">{srv.price.toLocaleString()} so&apos;m</span>
                  </div>
                );
              })}
            </div>

            {/* Total Sum Display */}
            <div className="p-3.5 rounded-xl bg-slate-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                  Jami to&apos;lov:
                </span>
                <span className="text-xs text-sky-400 font-medium">Kassaga to&apos;lanadi</span>
              </div>
              <span className="text-lg sm:text-xl font-extrabold tracking-tight">
                {totalAmount.toLocaleString()} so&apos;m
              </span>
            </div>

            {/* Payment Method Switcher */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod("cash")}
                className={`py-2 px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  paymentMethod === "cash"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-300 shadow-2xs"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Banknote className="w-4 h-4" /> Naqd / Kassa
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("online")}
                className={`py-2 px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  paymentMethod === "online"
                    ? "bg-sky-50 text-sky-700 border-sky-300 shadow-2xs"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <CreditCard className="w-4 h-4" /> Click / Payme
              </button>
            </div>

            {/* Submit Button */}
            <button
              type="button"
              onClick={handleCheckout}
              className="w-full py-3.5 rounded-xl text-sm font-bold bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white shadow-md shadow-sky-600/25 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4" />
              Ro&apos;yxatga olish va Chek chiqarish
            </button>
          </div>
        </div>
      </div>

      {/* ============================================================
          KASSA TALONI / MODAL (Printable Ticket Modal)
      ============================================================ */}
      <AnimatePresence>
        {showReceiptModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            >
              {/* Modal Header */}
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-sky-500 text-white flex items-center justify-center font-bold text-xs">
                    FA
                  </div>
                  <div>
                    <h3 className="text-sm font-bold">Oqtosh Shifoxonasi</h3>
                    <p className="text-[10px] text-slate-400">Avtomatlashtirilgan Kassa Taloni</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReceiptModal(false)}
                  className="w-7 h-7 rounded-full bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Printable Ticket Receipt */}
              <div id="printable-ticket" className="p-6 space-y-4 text-slate-800 font-sans">
                {/* Big Ticket Number */}
                <div className="text-center pb-3 border-b-2 border-dashed border-slate-200">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                    NAVAT TALONI RAQAMI
                  </span>
                  <div className="text-3xl font-black text-sky-600 mt-1 tracking-tight">
                    {ticketNumber}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {appointmentDate} • Soat: <strong className="text-slate-900">{selectedTime}</strong>
                  </p>
                </div>

                {/* Patient & Doctor */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Bemor:</span>
                    <span className="font-bold text-slate-900">{patientName}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Telefon / Hudud:</span>
                    <span className="font-semibold text-slate-800">+998 {phone} ({district})</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Shifokor:</span>
                    <span className="font-bold text-sky-700">{activeDoctor.name}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Xona / Navbat:</span>
                    <span className="font-bold text-slate-900">{activeDoctor.room} (Navbat: {activeDoctor.queueCount + 1})</span>
                  </div>
                </div>

                {/* Services Table */}
                <div className="pt-2">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                    Belgilangan xizmatlar:
                  </span>
                  <div className="space-y-1 text-xs">
                    {selectedServiceIds.map((sId) => {
                      const srv = availableServices.find((s) => s.id === sId);
                      if (!srv) return null;
                      return (
                        <div key={sId} className="flex justify-between">
                          <span className="text-slate-700 truncate max-w-[220px]">{srv.title}</span>
                          <span className="font-semibold text-slate-900">{srv.price.toLocaleString()} so&apos;m</span>
                        </div>
                      );
                    })}
                    {extraServiceIds.map((eId) => {
                      const srv = EXTRA_SERVICES.find((s) => s.id === eId);
                      if (!srv) return null;
                      return (
                        <div key={eId} className="flex justify-between text-emerald-800">
                          <span className="truncate max-w-[220px]">+ {srv.title}</span>
                          <span className="font-semibold">{srv.price.toLocaleString()} so&apos;m</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Total & Payment Method */}
                <div className="p-3 rounded-xl bg-slate-100 flex items-center justify-between text-sm">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">To&apos;lov usuli:</span>
                    <span className="font-bold text-slate-800">
                      {paymentMethod === "cash" ? "Naqd / Kassa" : "Click / Payme Online"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">Jami summa:</span>
                    <span className="text-base font-black text-sky-700">
                      {totalAmount.toLocaleString()} so&apos;m
                    </span>
                  </div>
                </div>

                {/* Barcode representation */}
                <div className="pt-3 text-center">
                  <div className="inline-block bg-slate-900 text-white font-mono text-[10px] px-3 py-1 rounded tracking-widest">
                    |||||| | |||||||| |||| | ||||||
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">Kassir qabulida talonni ko&apos;rsating</p>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Chop etish
                </button>
                <button
                  type="button"
                  onClick={() => setShowReceiptModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 transition-all cursor-pointer"
                >
                  Tayyor (Yopish)
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
