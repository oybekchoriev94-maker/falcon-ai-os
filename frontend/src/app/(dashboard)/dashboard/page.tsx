"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import {
  Users,
  Clock,
  Wallet,
  BedDouble,
  Search,
  Plus,
  Mic,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  Activity,
  ChevronRight,
  Stethoscope,
  Sparkles,
  ShieldCheck,
  UserCheck,
  FlaskConical,
  TrendingUp,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

const weeklyVisitsData = [
  { day: "Dush", bemorlar: 64, tushum: 1420 },
  { day: "Sesh", bemorlar: 82, tushum: 1850 },
  { day: "Chor", bemorlar: 75, tushum: 1690 },
  { day: "Pay", bemorlar: 96, tushum: 2340 },
  { day: "Jum", bemorlar: 88, tushum: 2100 },
  { day: "Shan", bemorlar: 112, tushum: 2680 },
  { day: "Yak", bemorlar: 45, tushum: 980 },
];

const monthlyVisitsData = [
  { day: "1-hafta", bemorlar: 480, tushum: 11200 },
  { day: "2-hafta", bemorlar: 560, tushum: 13400 },
  { day: "3-hafta", bemorlar: 610, tushum: 14900 },
  { day: "4-hafta", bemorlar: 590, tushum: 14200 },
];

const initialLiveQueue = [
  {
    ticket: "A-104",
    patient: "Rustamov Dilshod",
    doctor: "Dr. Alimov S. (Kardiolog)",
    room: "204-xona",
    status: "Qabulda",
    statusColor: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
  },
  {
    ticket: "A-105",
    patient: "Qodirova Malika",
    doctor: "Dr. Karimova N. (Nevropatolog)",
    room: "108-xona",
    status: "Chaqirildi",
    statusColor: "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 animate-pulse",
  },
  {
    ticket: "L-042",
    patient: "Tursunov Bekzod",
    doctor: "Qon tahlili (Laboratoriya)",
    room: "102-xona",
    status: "Kutmoqda (4 daq)",
    statusColor: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800",
  },
  {
    ticket: "U-019",
    patient: "Xolmatova Zebo",
    doctor: "UZD Diagnostika",
    room: "115-xona",
    status: "Kutmoqda (9 daq)",
    statusColor: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700",
  },
];

export default function ClinicDashboardPage() {
  const [chartRange, setChartRange] = useState<"7d" | "30d">("7d");
  // Klinika nomi — joriy tenantdan (layout bilan bir xil kesh kaliti)
  const { data: clinicMe } = useQuery({
    queryKey: ["tenant-me"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await api.get<{ tenant: { name: string; logo_url?: string | null } }>("/api/v1/tenants/me");
      if (res.success) return res;
      throw new Error(res.error);
    },
  });
  const clinicName = clinicMe?.tenant?.name || "Klinika";
  const todayLabel = new Date().toLocaleDateString("uz-UZ", { day: "numeric", month: "long", weekday: "long" });
  const [searchQuery, setSearchQuery] = useState("");

  // Live backend stats (if available) with sensible defaults
  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats-live"],
    queryFn: async () => {
      try {
        const res = await api.get<{
          todayPatients?: number;
          pendingAppointments?: number;
          todayRevenue?: number;
          occupiedBeds?: number;
          totalBeds?: number;
        }>("/api/v1/subscription/usage");
        return res.success ? res : null;
      } catch (_) {
        return null;
      }
    },
    refetchInterval: 30_000,
  });

  const kpiCards = [
    {
      title: "Bugungi bemorlar",
      value: stats?.todayPatients ? `${stats.todayPatients} ta` : "96 ta",
      subtext: "68 tasi qabuldan o'tdi",
      change: "+14.2%",
      isPositive: true,
      icon: Users,
      iconBg: "bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border-sky-100 dark:border-sky-900/60",
    },
    {
      title: "Jonli navbatda",
      value: stats?.pendingAppointments ? `${stats.pendingAppointments} kishi` : "14 kishi",
      subtext: "O'rtacha kutish: ~11 daq",
      change: "-3.1%",
      isPositive: true,
      icon: Clock,
      iconBg: "bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-900/60",
    },
    {
      title: "Bugungi tushum",
      value: stats?.todayRevenue
        ? `${Math.round(stats.todayRevenue * 12.8).toLocaleString()} mln so'm`
        : "29.8 mln so'm",
      subtext: "Kassa + Click / Payme (Naqd / Karta)",
      change: "+18.6%",
      isPositive: true,
      icon: Wallet,
      iconBg: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/60",
    },
    {
      title: "Band palatalar",
      value: stats?.occupiedBeds && stats?.totalBeds ? `${Math.round((stats.occupiedBeds / stats.totalBeds) * 100)}%` : "75%",
      subtext: "18 / 24 ta koyka band",
      change: "+4.0%",
      isPositive: false,
      icon: BedDouble,
      iconBg: "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/60",
    },
  ];

  const filteredQueue = initialLiveQueue.filter((q) =>
    searchQuery === ""
      ? true
      : q.patient.toLowerCase().includes(searchQuery.toLowerCase()) ||
        q.doctor.toLowerCase().includes(searchQuery.toLowerCase()) ||
        q.ticket.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Top Header Bar */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Klinika Boshqaruv Paneli
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
              Tizim faol
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>{todayLabel} • {clinicName}</span>
          </p>
        </div>

        {/* Search & Quick Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Bemor, ID yoki shifokor... (Ctrl+K)"
              className="w-64 lg:w-72 pl-9 pr-4 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition-all text-slate-900 dark:text-white placeholder:text-slate-400"
            />
          </div>

          <Link
            href="/ai-scribe"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/40 transition-colors"
          >
            <Mic className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>AI Scribe</span>
          </Link>

          <Link
            href="/patients"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-700 text-white shadow-sm shadow-sky-600/20 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi qabul</span>
          </Link>
        </div>
      </header>

      {/* 4-Column Bento KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {kpiCards.map((card, index) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.title}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: index * 0.05 }}
              className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:shadow-md hover:border-slate-300/80 dark:hover:border-slate-700 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {card.title}
                </span>
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center ${card.iconBg}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
              </div>

              <div className="mt-3 flex items-baseline justify-between">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {card.value}
                </h2>
                <span
                  className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs font-semibold ${
                    card.isPositive
                      ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {card.isPositive ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  {card.change}
                </span>
              </div>

              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-medium">
                {card.subtext}
              </p>
            </motion.div>
          );
        })}
      </section>

      {/* Main Content Split: 65% Analytics Chart | 35% Live Queue */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Weekly Visits & Revenue Chart */}
        <div className="xl:col-span-8 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-sky-600" />
                Haftalik tashriflar va tushum dinamikasi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {clinicName} qabul ko&apos;rsatkichlari va tushum tahlili
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-medium">
              <button
                onClick={() => setChartRange("7d")}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  chartRange === "7d"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-bold"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                7 kunlik
              </button>
              <button
                onClick={() => setChartRange("30d")}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  chartRange === "30d"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-bold"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                30 kunlik
              </button>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartRange === "7d" ? weeklyVisitsData : monthlyVisitsData}
                margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorVisits" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0284C7" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#0284C7" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E2E8F0"
                  className="stroke-slate-200 dark:stroke-slate-800"
                />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 12 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 12 }}
                />
                <Tooltip
                  formatter={(val: any, name: any) => [
                    name === "Bemorlar soni" ? `${val} nafar` : `${val.toLocaleString()} ming so'm`,
                    name,
                  ]}
                  contentStyle={{
                    backgroundColor: "#0F172A",
                    border: "none",
                    borderRadius: "12px",
                    color: "#F8FAFC",
                    fontSize: "12px",
                    boxShadow: "0 10px 25px -5px rgba(0,0,0,0.3)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="bemorlar"
                  name="Bemorlar soni"
                  stroke="#0284C7"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#colorVisits)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Quick stats ribbon */}
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>O&apos;rtacha kunlik qabul: <b>81 ta bemor</b></span>
            <span>Muvaffaqiyatli xizmat: <b>98.4%</b></span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Tushum o&apos;sishi: +18.6%</span>
          </div>
        </div>

        {/* Right: Real-Time Queue Widget */}
        <div className="xl:col-span-4 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-sky-600" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Jonli navbat oqimi
                </h3>
              </div>
              <Link
                href="/queue"
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-0.5"
              >
                Barchasi <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-3">
              {filteredQueue.map((item) => (
                <div
                  key={item.ticket}
                  className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold text-xs text-slate-800 dark:text-slate-200 shadow-2xs shrink-0">
                      {item.ticket}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white leading-tight truncate">
                        {item.patient}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {item.doctor} •{" "}
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {item.room}
                        </span>
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 ${item.statusColor}`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* AI Scribe Quick Banner */}
          <Link
            href="/ai-scribe"
            className="mt-5 p-4 rounded-xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between hover:opacity-95 transition-opacity group"
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Faster-Whisper AI Scribe
              </p>
              <p className="text-sm font-medium mt-0.5">
                Bugun 24 ta konsultatsiya avtomatik yozib olindi
              </p>
            </div>
            <Activity className="w-6 h-6 text-indigo-400 shrink-0 group-hover:scale-110 transition-transform" />
          </Link>
        </div>
      </section>

      {/* Additional Clinic Overview: Attendance & Key Modules */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Face ID & Attendance summary */}
        <Link
          href="/attendance"
          className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 transition-all flex items-center justify-between"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-800 text-emerald-600 flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase">
                Face ID & GPS Davomat
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                82 / 89 xodim ish joyida
              </p>
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                Garoo kiosk kamerasi faol
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </Link>

        {/* Laboratory & Diagnostics */}
        <Link
          href="/lab"
          className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 transition-all flex items-center justify-between"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-100 dark:border-sky-800 text-sky-600 flex items-center justify-center">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase">
                Laboratoriya va Tahlillar
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                38 ta tahlil tayyor
              </p>
              <p className="text-[11px] text-sky-600 dark:text-sky-400 font-medium">
                6 ta tahlil jarayonda
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </Link>

        {/* Security & System Health */}
        <Link
          href="/security"
          className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 transition-all flex items-center justify-between"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-800 text-indigo-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase">
                Tizim va Xavfsizlik
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                Barcha xizmatlar 100% online
              </p>
              <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
                0 ta kritik xavf aniqlandi
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </Link>
      </section>
    </div>
  );
}
