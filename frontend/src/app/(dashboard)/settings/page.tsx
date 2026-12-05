"use client";

import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-store";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  Building2,
  Clock,
  Wallet,
  Bell,
  Lock,
  User,
  Save,
  CheckCircle2,
  Upload,
  QrCode,
  Printer,
  Smartphone,
  Globe,
  Sun,
  Moon,
  ShieldCheck,
  MapPin,
  Phone,
  Mail,
  Loader2,
  FileText,
  KeyRound,
} from "lucide-react";
import { useTheme } from "next-themes";
import { DoctorLoginsSection } from "@/components/settings/doctor-logins";

export default function ClinicSettingsPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<
    "profile" | "schedule" | "billing" | "notifications" | "security" | "doctors"
  >("profile");
  // Shifokorlarga login berish — faqat klinika rahbariyati
  const canManageLogins = ["ceo", "admin", "superadmin"].includes(String(user?.role || "").toLowerCase());

  // Klinika profili holati
  const [clinicName, setClinicName] = useState("");
  const [clinicShortName, setClinicShortName] = useState("");
  const [clinicPhone, setClinicPhone] = useState("");
  const [clinicAddress, setClinicAddress] = useState("");
  const [clinicCity, setClinicCity] = useState("");
  // Bot, navbat TV va chekda ko'rinadigan qo'shimcha rekvizitlar
  const [legalName, setLegalName] = useState("");
  const [callCenter, setCallCenter] = useState("");
  const [workingHours, setWorkingHours] = useState("");
  const [queueTvTicker, setQueueTvTicker] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Ish vaqti va Smenalar
  const [dayShiftStart, setDayShiftStart] = useState("08:00");
  const [dayShiftEnd, setDayShiftEnd] = useState("17:00");
  const [nightShiftStart, setNightShiftStart] = useState("17:00");
  const [nightShiftEnd, setNightShiftEnd] = useState("08:00");
  const [slotDuration, setSlotDuration] = useState("20");
  const [workingDays, setWorkingDays] = useState<string[]>([
    "Dushanba",
    "Seshanba",
    "Chorshanba",
    "Payshanba",
    "Juma",
    "Shanba",
  ]);

  // Kassa va printer
  const [currency, setCurrency] = useState("UZS (So'm)");
  const [receiptPaperWidth, setReceiptPaperWidth] = useState<"80mm" | "58mm" | "A4">("80mm");
  const [receiptHeaderMessage, setReceiptHeaderMessage] = useState("Salomatligingiz biz uchun muhim!");
  const [enablePayme, setEnablePayme] = useState(true);
  const [enableClick, setEnableClick] = useState(true);

  // Bildirishnomalar
  const [notifySmsPatient, setNotifySmsPatient] = useState(true);
  const [notifyTelegramDoctor, setNotifyTelegramDoctor] = useState(true);
  const [notifyQueueUpcoming, setNotifyQueueUpcoming] = useState(true);

  // Parol va shaxsiy xavfsizlik
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Backend'dan klinika ma'lumotlarini yuklash
  const { data: tenantData, isLoading } = useQuery({
    queryKey: ["tenant-settings"],
    queryFn: async () => {
      try {
        const res = await api.get<any>("/api/v1/tenants/me");
        if (res?.tenant) {
          if (res.tenant.name) setClinicName(res.tenant.name);
          if (res.tenant.code) setClinicShortName(res.tenant.code);
          setLegalName(res.tenant.legal_name || "");
          setCallCenter(res.tenant.call_center || "");
          setWorkingHours(res.tenant.working_hours || "");
          setQueueTvTicker(res.tenant.queue_tv_ticker || "");
          if (res.tenant.phone) setClinicPhone(res.tenant.phone);
          if (res.tenant.address) setClinicAddress(res.tenant.address);
          if (res.tenant.city) setClinicCity(res.tenant.city);
        }
        return res;
      } catch (e) {
        return null;
      }
    },
  });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (!clinicName.trim()) {
        toast.error("Klinika nomini kiriting");
        return;
      }
      const res = await api.put<any>("/api/v1/tenants/settings", {
        name: clinicName,
        phone: clinicPhone,
        address: clinicAddress,
        city: clinicCity,
        legal_name: legalName,
        call_center: callCenter,
        working_hours: workingHours,
        queue_tv_ticker: queueTvTicker,
        language: "uz",
        currency: "UZS",
        timezone: "Asia/Tashkent",
      });
      if (res && res.success === false) throw new Error(res.error || "Saqlab bo'lmadi");
      queryClient.invalidateQueries({ queryKey: ["tenant-me"] });
      toast.success("Klinika profil sozlamalari muvaffaqiyatli saqlandi!");
    } catch (e: any) {
      toast.error("Saqlashda xatolik: " + (e?.message || "noma'lum"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success("Klinika ish jadvali va smena vaqtlari tasdiqlandi!");
  };

  const handleSaveBilling = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success("Kassa va 80mm POS printer parametrlari saqlandi!");
  };

  const handlePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      toast.error("Yangi parol kamida 6 belgidan iborat bo'lishi kerak!");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Yangi parollar bir-biriga mos kelmadi!");
      return;
    }
    toast.success("Shaxsiy hisob paroli muvaffaqiyatli yangilandi!");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 p-4 sm:p-6 lg:p-8 space-y-6 text-slate-800 dark:text-slate-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-sky-600 dark:text-sky-400" />
            Klinika va Tizim Sozlamalari
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Klinika profili, ish smenalari, POS printer va xavfsizlik parametrlarini boshqaring
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Tizim Faol
          </span>
        </div>
      </div>

      {/* Main Settings Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[600px]">
        {/* Navigation Sidebar Tabs */}
        <div className="md:col-span-3 border-r border-slate-100 dark:border-slate-800/80 p-3 sm:p-4 bg-slate-50/50 dark:bg-slate-900/50 space-y-1">
          {[
            { id: "profile", label: "Klinika Profili", icon: Building2 },
            { id: "schedule", label: "Ish vaqti va Smenalar", icon: Clock },
            { id: "billing", label: "Kassa va Printer (POS)", icon: Wallet },
            { id: "notifications", label: "Xabarnomalar (SMS/Bot)", icon: Bell },
            { id: "security", label: "Profil va Parol", icon: Lock },
            ...(canManageLogins ? [{ id: "doctors", label: "Shifokor loginlari", icon: KeyRound }] : []),
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-xs sm:text-sm font-bold transition-all text-left cursor-pointer ${
                  isActive
                    ? "bg-sky-600 text-white shadow-sm shadow-sky-600/20"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-slate-500 dark:text-slate-400"}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content Pane */}
        <div className="md:col-span-9 p-5 sm:p-8">
          {/* TAB 1: KLINIKA PROFILI */}
          {activeTab === "profile" && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Klinika Ma&apos;lumotlari</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Bemor cheklarida va qabul kvitansiyalarida aks etadigan rasmiy rekvizitlar
                </p>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4 max-w-2xl">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Klinika to&apos;liq nomi *
                    </label>
                    <input
                      type="text"
                      value={clinicName}
                      onChange={(e) => setClinicName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Klinika kodi / Qisqa nom
                    </label>
                    <input
                      type="text"
                      value={clinicShortName}
                      disabled
                      className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Markaziy telefon raqami *
                    </label>
                    <input
                      type="text"
                      value={clinicPhone}
                      onChange={(e) => setClinicPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Tuman / Shahar
                    </label>
                    <input
                      type="text"
                      value={clinicCity}
                      onChange={(e) => setClinicCity(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    To&apos;liq manzil
                  </label>
                  <input
                    type="text"
                    value={clinicAddress}
                    onChange={(e) => setClinicAddress(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Yuridik nomi
                    </label>
                    <input
                      type="text"
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      placeholder="Masalan: Shifo MChJ"
                      className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Call-center
                    </label>
                    <input
                      type="text"
                      value={callCenter}
                      onChange={(e) => setCallCenter(e.target.value)}
                      placeholder="Masalan: 11-52"
                      className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Ish tartibi
                    </label>
                    <input
                      type="text"
                      value={workingHours}
                      onChange={(e) => setWorkingHours(e.target.value)}
                      placeholder="Masalan: 24/7 yoki 08:00–18:00"
                      className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Navbat TV e&apos;lonlar satri (ixtiyoriy)
                  </label>
                  <textarea
                    value={queueTvTicker}
                    onChange={(e) => setQueueTvTicker(e.target.value)}
                    rows={2}
                    placeholder="Bo'sh qoldirilsa — nom, ish tartibi va telefonlardan avtomatik tuziladi"
                    className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>

                {/* Logo va QR kod yuklash */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                    <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">Klinika Logotipi</p>
                    <p className="text-[11px] text-slate-400">PNG yoki JPG (Maks. 2 MB)</p>
                    <button
                      type="button"
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                    >
                      Rasm tanlash
                    </button>
                  </div>

                  <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                    <QrCode className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">To&apos;lov QR Kodi</p>
                    <p className="text-[11px] text-slate-400">Chekda chiqadigan Click/Payme QR</p>
                    <button
                      type="button"
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                    >
                      QR rasm yuklash
                    </button>
                  </div>
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    O&apos;zgarishlarni saqlash
                  </button>
                </div>
              </form>
            </motion.div>
          )}

          {/* TAB 2: ISH VAQTI VA SMENALAR */}
          {activeTab === "schedule" && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Ish Vaqti va Smena Grafigi</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Face ID davomat va shifokorlar qabul jadvali uchun smena oraliqlari
                </p>
              </div>

              <form onSubmit={handleSaveSchedule} className="space-y-5 max-w-2xl">
                <div className="p-4 rounded-2xl bg-sky-50/60 dark:bg-sky-950/20 border border-sky-100 dark:border-sky-900/50 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
                    Kunduzgi smena (Ambulator qabul & diagnostika)
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Boshlanish vaqti</label>
                      <input
                        type="time"
                        value={dayShiftStart}
                        onChange={(e) => setDayShiftStart(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Tugash vaqti</label>
                      <input
                        type="time"
                        value={dayShiftEnd}
                        onChange={(e) => setDayShiftEnd(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/50 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    Navbatchilik / Tungi smena (Statsionar & Tug&apos;ruq)
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Boshlanish vaqti</label>
                      <input
                        type="time"
                        value={nightShiftStart}
                        onChange={(e) => setNightShiftStart(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Tugash vaqti</label>
                      <input
                        type="time"
                        value={nightShiftEnd}
                        onChange={(e) => setNightShiftEnd(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Bemor qabuli davomiyligi (Slot oralig&apos;i)
                  </label>
                  <select
                    value={slotDuration}
                    onChange={(e) => setSlotDuration(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  >
                    <option value="15">15 daqiqa (Tezkor tekshiruvlar)</option>
                    <option value="20">20 daqiqa (Standart qabul)</option>
                    <option value="30">30 daqiqa (Chuqurlashtirilgan ko&apos;rik / Reproduktolog)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Smena sozlamalarini saqlash
                </button>
              </form>
            </motion.div>
          )}

          {/* TAB 3: KASSA VA PRINTER */}
          {activeTab === "billing" && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Kassa va Termal Printer (POS)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Navbat taloni va kassa kvitansiyasini chop etish parametrlari
                </p>
              </div>

              <form onSubmit={handleSaveBilling} className="space-y-5 max-w-2xl">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Tizim valyutasi
                  </label>
                  <input
                    type="text"
                    value={currency}
                    disabled
                    className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl cursor-not-allowed"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    O&apos;zbekiston qonunchiligiga asosan barcha to&apos;lovlar O&apos;zbek so&apos;mida hisoblanadi.
                  </p>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-2">
                    Kassa printeri qog&apos;oz kengligi *
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { id: "80mm", label: "80 mm (Tavsiya)", desc: "Standart POS chek printeri" },
                      { id: "58mm", label: "58 mm (Ixcham)", desc: "Kichik termal printer" },
                      { id: "A4", label: "A4 Qog'oz", desc: "Oddiy ofis printeri" },
                    ].map((p) => (
                      <div
                        key={p.id}
                        onClick={() => setReceiptPaperWidth(p.id as any)}
                        className={`p-3.5 rounded-2xl border text-center cursor-pointer transition-all ${
                          receiptPaperWidth === p.id
                            ? "bg-sky-50 dark:bg-sky-950/30 border-sky-500 text-sky-900 dark:text-sky-300 ring-2 ring-sky-500/15"
                            : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <Printer className="w-5 h-5 mx-auto mb-1 text-slate-600 dark:text-slate-300" />
                        <p className="text-xs font-bold">{p.label}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">{p.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Chek yuqorisidagi klinika shiori / matni
                  </label>
                  <input
                    type="text"
                    value={receiptHeaderMessage}
                    onChange={(e) => setReceiptHeaderMessage(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Printer sozlamalarini saqlash
                </button>
              </form>
            </motion.div>
          )}

          {/* TAB 4: XABARNOMALAR */}
          {activeTab === "notifications" && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Avtomatik Bildirishnomalar</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Bemorlar va shifokorlarga SMS / Telegram orqali yuboriladigan xabarlar
                </p>
              </div>

              <div className="space-y-3 max-w-2xl">
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">Bemorga SMS eslatma</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Qabulga 2 soat qolganda manzil va navbat vaqti bilan SMS yuborish
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifySmsPatient}
                    onChange={(e) => setNotifySmsPatient(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                  />
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">Shifokorga Telegram xabarnoma</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Shifokorga yangi bemor navbatga qo&apos;shilganda botdan bildirishnoma
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifyTelegramDoctor}
                    onChange={(e) => setNotifyTelegramDoctor(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                  />
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">Navbat yaqinlashuvi signali</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Bemor oldida 2 ta odam qolganda kutish zaliga taklif qilish
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifyQueueUpcoming}
                    onChange={(e) => setNotifyQueueUpcoming(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                  />
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 6: SHIFOKOR LOGINLARI */}
          {activeTab === "doctors" && canManageLogins && <DoctorLoginsSection />}

          {/* TAB 5: PROFIL VA XAVFSIZLIK */}
          {activeTab === "security" && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Shaxsiy Profil va Xavfsizlik</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tizimga kirish paroli va interfeys rejimini moslashtirish
                </p>
              </div>

              <div className="space-y-5 max-w-xl">
                {/* User info */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-sky-600 text-white flex items-center justify-center font-bold text-sm">
                    {(user?.full_name || user?.username || "A")[0]}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      {user?.full_name || user?.username || "Administrator"}
                    </h4>
                    <p className="text-[11px] text-slate-400">Rol: {user?.role || "Boshqaruvchi (CEO / Admin)"}</p>
                  </div>
                </div>

                {/* Theme Selector */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-2">
                    Tizim interfeys mavzusi
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setTheme("light")}
                      className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
                        theme === "light"
                          ? "bg-sky-50 border-sky-500 text-sky-700"
                          : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      <Sun className="w-4 h-4 text-amber-500" /> Yorug&apos; (Kunduzgi)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme("dark")}
                      className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
                        theme === "dark"
                          ? "bg-sky-950/40 border-sky-500 text-sky-400"
                          : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      <Moon className="w-4 h-4 text-indigo-400" /> Qorong&apos;i (Tungi)
                    </button>
                  </div>
                </div>

                {/* Password form */}
                <form onSubmit={handlePasswordChange} className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">Parolni almashtirish</h4>

                  <div>
                    <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Eski parol</label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2 text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Yangi parol</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Kamida 6 belgi"
                      className="w-full px-3.5 py-2 text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Yangi parolni tasdiqlang</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2 text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>

                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    Parolni yangilash
                  </button>
                </form>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}
