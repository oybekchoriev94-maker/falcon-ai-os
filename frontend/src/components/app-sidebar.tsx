"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  ListOrdered,
  Mic,
  MessageCircleQuestion,
  Sparkles,
  BedDouble,
  FlaskConical,
  FileText,
  UserCheck,
  ShieldAlert,
  Contact,
  CheckSquare,
  Lock,
  CreditCard,
  TrendingUp,
  Package,
  Share2,
  Settings,
  Building2,
  MonitorSmartphone,
  RefreshCw,
  PhoneCall,
  Activity,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-store";

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
  isAi?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const navGroups: NavGroup[] = [
  {
    label: "Asosiy qabul",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { title: "Bemorlar", href: "/patients", icon: Users },
      { title: "Jonli navbat", href: "/queue", icon: ListOrdered, badge: "14" },
      { title: "Qo'ng'iroqlar", href: "/calls", icon: PhoneCall },
      { title: "Ovozli qabul", href: "/voice-intake", icon: Mic },
      { title: "AI Scribe", href: "/ai-scribe", icon: Sparkles, isAi: true },
      { title: "Aziza savollari", href: "/aziza", icon: MessageCircleQuestion },
    ],
  },
  {
    label: "Klinika va Diagnostika",
    items: [
      { title: "UZI Diagnostika (AI)", href: "/uzi", icon: Activity, isAi: true },
      { title: "Palatalar fond", href: "/wards", icon: BedDouble },
      { title: "Laboratoriya", href: "/lab", icon: FlaskConical },
      { title: "Tibbiy hujjatlar", href: "/documents", icon: FileText },
    ],
  },
  {
    label: "Xodimlar va Nazorat",
    items: [
      { title: "Face ID Davomat", href: "/attendance", icon: UserCheck },
      { title: "Xodim nazorati", href: "/monitoring", icon: ShieldAlert },
      { title: "Xodimlar reestri", href: "/staff", icon: Contact },
      { title: "Vazifalar", href: "/tasks", icon: CheckSquare, badge: "5" },
      { title: "Xavfsizlik", href: "/security", icon: Lock },
    ],
  },
  {
    label: "Moliya va Biznes",
    items: [
      { title: "To'lovlar va Kassa", href: "/payments", icon: CreditCard },
      { title: "Biznes tahlili", href: "/analytics", icon: TrendingUp },
      { title: "Omborxona", href: "/inventory", icon: Package },
      { title: "B2B Referal", href: "/referrals", icon: Share2 },
    ],
  },
  {
    label: "Tizim va Integratsiya",
    items: [
      { title: "Filiallar", href: "/clinics", icon: Building2 },
      { title: "Kiosk ekranlari", href: "/kiosks", icon: MonitorSmartphone },
      { title: "Sinxronizatsiya", href: "/sync", icon: RefreshCw },
      { title: "Sozlamalar", href: "/settings", icon: Settings },
    ],
  },
];

const routeAliases: Record<string, string[]> = {
  "/queue": ["/reception"],
  "/voice-intake": ["/reception-voice"],
  "/ai-scribe": ["/scribe"],
  "/documents": ["/hujjatlar"],
  "/monitoring": ["/xodim-nazorati"],
  "/staff": ["/xodim-reestri"],
  "/tasks": ["/vazifalar"],
  "/security": ["/alerts"],
  "/payments": ["/billing"],
  "/analytics": ["/insights"],
  "/referrals": ["/b2b"],
  "/clinics": ["/klinikalar"],
  "/kiosks": ["/kiosk-devices"],
  "/sync": ["/erp-sinxronizatsiya", "/medplum"],
  "/settings": ["/onboarding", "/admin"],
};

export function AppSidebar({ onClose }: { onClose?: () => void }) {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <aside className="w-64 h-screen sticky top-0 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 flex flex-col select-none transition-colors">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
        <Link href="/dashboard" className="flex items-center gap-2.5" onClick={onClose}>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center text-white shadow-sm shadow-sky-500/20">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-900 dark:text-white tracking-tight text-sm">
                FALCON AI
              </span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-200/60 dark:border-sky-800">
                OS
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">
              Smart Clinic Management
            </p>
          </div>
        </Link>
        {onClose && (
          <button
            onClick={onClose}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6 scrollbar-thin">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const aliases = routeAliases[item.href] || [];
                const isActive =
                  pathname === item.href ||
                  (item.href === "/dashboard" && pathname === "/") ||
                  aliases.some((alias) => pathname === alias || pathname.startsWith(alias));

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className={`group flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
                      isActive
                        ? "bg-sky-50/90 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-semibold shadow-[inset_0_0_0_1px_rgba(2,132,199,0.15)] dark:shadow-[inset_0_0_0_1px_rgba(56,189,248,0.2)]"
                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon
                        className={`w-4 h-4 transition-colors ${
                          isActive
                            ? "text-sky-600 dark:text-sky-400"
                            : item.isAi
                            ? "text-indigo-500 group-hover:text-indigo-600 dark:text-indigo-400"
                            : "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                        }`}
                      />
                      <span>{item.title}</span>
                    </div>

                    {item.isAi && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-gradient-to-r from-indigo-500/10 to-purple-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800">
                        AI
                      </span>
                    )}

                    {item.badge && (
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded-full ${
                          isActive
                            ? "bg-sky-600 text-white"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Sync Status */}
      <div className="p-3 m-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="font-medium text-slate-700 dark:text-slate-300">Medplum & ERPNext</span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Online
          </span>
        </div>
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Oxirgi sinxron: 12 soniya oldin
        </p>
      </div>
    </aside>
  );
}
