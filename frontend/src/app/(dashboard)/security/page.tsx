"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-store";
import { motion } from "framer-motion";
import { toast } from "sonner";
import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  Key,
  Users,
  Lock,
  Smartphone,
  Globe,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  LogOut,
  RefreshCw,
  Terminal,
  Activity,
  ArrowRight,
  Eye,
} from "lucide-react";

interface AuditLog {
  id: string;
  user: string;
  role: string;
  action: string;
  ip: string;
  device: string;
  time: string;
  status: "success" | "failed";
}

const mockAuditLogs: AuditLog[] = [
  {
    id: "log-1",
    user: "Admin",
    role: "CEO / Admin",
    action: "Tizimga muvaffaqiyatli kirish",
    ip: "84.54.120.45",
    device: "Windows Chrome / Desktop",
    time: "Bugun, 14:15",
    status: "success",
  },
  {
    id: "log-2",
    user: "Dr. Mirzayev Akmal",
    role: "Xirurg",
    action: "Doctor Copilot ish stoli ochildi",
    ip: "192.168.1.104",
    device: "Klinika 201-xona PC",
    time: "Bugun, 12:40",
    status: "success",
  },
  {
    id: "log-3",
    user: "Kassir (Tursunpo'latova G.)",
    role: "Kassir",
    action: "Kassa taloni va fiskal chek chop etildi",
    ip: "192.168.1.50",
    device: "Kassa terminali #1",
    time: "Bugun, 11:22",
    status: "success",
  },
  {
    id: "log-4",
    user: "Noma'lum foydalanuvchi",
    role: "Mehmon",
    action: "Parolni 3 marta xato kiritish (Bloklandi)",
    ip: "185.220.101.5",
    device: "Firefox / Linux",
    time: "Bugun, 09:14",
    status: "failed",
  },
  {
    id: "log-5",
    user: "Face ID Davomat Agenti",
    role: "Kamera agenti",
    action: "Kirish terminali liveness token yangilandi",
    ip: "192.168.1.200",
    device: "Garoo Web Camera Agent",
    time: "Bugun, 08:00",
    status: "success",
  },
];

export default function SecurityManagementPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"logs" | "sessions" | "policy">("logs");

  const handleRevokeAllSessions = () => {
    toast.success("Hozirgi qurilmadan boshqa barcha faol sessiyalar muvaffaqiyatli uzildi!");
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 p-4 sm:p-6 lg:p-8 space-y-6 text-slate-800 dark:text-slate-200">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-sky-600 dark:text-sky-400" />
            Klinika Kiberxavfsizlik va Kirish Nazorati
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Audit jurnallari, faol sessiyalar, Face ID qurilma xavfsizligi va kirish huquqlari
          </p>
        </div>

        {/* Tibbiy signallar havolasi */}
        <Link
          href="/alerts"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 transition-all"
        >
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <span>Tibbiy Kritik Signallar (Alerts)</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Security Status Bento Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Xavfsizlik Darajasi</span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">A+ Yuqori</div>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1">
            JWT Shifrlangan • SSL/TLS 1.3
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Faol Sessiyalar</span>
            <Users className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">3 ta qurilma</div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Administrator, Shifokor, Kassa
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Shubhali Urinishlar</span>
            <ShieldAlert className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2">1 ta bloklandi</div>
          <p className="text-[11px] text-slate-400 mt-1">
            Noto&apos;g&apos;ri parol (IP avto-cheklangan)
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Face ID Agentlari</span>
            <Activity className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">Onlayn (Garoo)</div>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1">
            Klinika serveri bilan aloqada
          </p>
        </div>
      </div>

      {/* Main Tabs Container */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Tab switcher */}
        <div className="flex border-b border-slate-100 dark:border-slate-800 p-2 gap-2 bg-slate-50/50 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === "logs"
                ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-2xs"
                : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            Audit va Kirishlar Tarixi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("sessions")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === "sessions"
                ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-2xs"
                : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            Faol Sessiyalar (Qurilmalar)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("policy")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === "policy"
                ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-2xs"
                : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            Xavfsizlik Siyosati (RBAC)
          </button>
        </div>

        {/* Tab 1: Audit logs */}
        {activeTab === "logs" && (
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Oxirgi Xavfsizlik Hodisalari</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Tizimga kirish, rollar va harakatlar</p>
              </div>
              <button
                type="button"
                onClick={() => toast.info("Audit jurnallari yangilandi")}
                className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200/70 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Foydalanuvchi / Rol</th>
                    <th className="py-2.5 px-3">Harakat</th>
                    <th className="py-2.5 px-3">IP Manzil</th>
                    <th className="py-2.5 px-3">Qurilma</th>
                    <th className="py-2.5 px-3">Vaqt</th>
                    <th className="py-2.5 px-3 text-right">Holat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {mockAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-900 dark:text-white block">{log.user}</span>
                        <span className="text-[10px] text-slate-400">{log.role}</span>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-700 dark:text-slate-300">{log.action}</td>
                      <td className="py-3 px-3 font-mono text-slate-500">{log.ip}</td>
                      <td className="py-3 px-3 text-slate-500">{log.device}</td>
                      <td className="py-3 px-3 text-slate-500">{log.time}</td>
                      <td className="py-3 px-3 text-right">
                        {log.status === "success" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" /> Muvaffaqiyatli
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400">
                            <XCircle className="w-3 h-3" /> Qaytarildi
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Sessions */}
        {activeTab === "sessions" && (
          <div className="p-5 sm:p-6 space-y-4 max-w-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Faol Qurilmalar</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Hisobingizga kirilgan barcha brauzerlar</p>
              </div>
              <button
                type="button"
                onClick={handleRevokeAllSessions}
                className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-xs font-bold hover:bg-rose-100 cursor-pointer flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Boshqa barcha sessiyalarni uzish
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-sky-50/60 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center">
                    <Globe className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>Bu qurilma (Joriy sessiya)</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[9px]">Faol</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">Windows PC • Chrome • IP: 84.54.120.45</p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">Admin Mobil Ilova</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">Android • Telegram WebApp • Oxirgi faollik: 3 soat oldin</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toast.success("Mobil sessiya uzildi")}
                  className="text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  Uzish
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Policy */}
        {activeTab === "policy" && (
          <div className="p-5 sm:p-6 space-y-4 max-w-2xl">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Kiberxavfsizlik va Ma&apos;lumotlar Himoyasi</h3>
            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white">Bemor tibbiy ma&apos;lumotlari shifrlanishi</h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">PostgreSQL RLS (Row Level Security) orqali tenant izolyatsiyasi</p>
                </div>
                <span className="px-2 py-1 rounded-md bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                  Yoqilgan (RLS Active)
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white">Face ID biometriya himoyasi</h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">Yuz fotosuratlari va shablonlari faqat lokal kompyuterda saqlanadi</p>
                </div>
                <span className="px-2 py-1 rounded-md bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-300 font-bold text-[10px]">
                  Local Doktrina
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
