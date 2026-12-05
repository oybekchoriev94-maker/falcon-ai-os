"use client";

import { useAuth } from "@/lib/auth-store";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import {
  LogOut,
  Menu,
  Sun,
  Moon,
  Bell,
  Search,
  Sparkles,
  Building2,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { AppSidebar } from "@/components/app-sidebar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [currentTime, setCurrentTime] = useState("");

  useEffect(() => {
    setMounted(true);
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        new Intl.DateTimeFormat("uz-UZ", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZone: "Asia/Tashkent",
        }).format(now)
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Token muddati tugaganda (/auth/refresh ham muvaffaqiyatsiz) — session
  // tugatib login'ga qaytish. api-client bu eventni dispatch qiladi.
  useEffect(() => {
    if (!isAuthenticated) return;
    const onExpired = () => {
      logout();
      router.replace("/login");
    };
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, [isAuthenticated, logout, router]);

  // Klinika nomi va logotipi
  const { data: clinic } = useQuery({
    queryKey: ["tenant-me"],
    enabled: isAuthenticated,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await api.get<{ tenant: { name: string; logo_url?: string | null } }>("/api/v1/tenants/me");
      if (res.success) return res;
      throw new Error(res.error);
    },
  });
  const clinicName = clinic?.tenant?.name || "Klinika";

  useEffect(() => {
    if (mounted && !isAuthenticated) {
      router.replace("/login");
    }
  }, [mounted, isAuthenticated, router]);

  if (!mounted || !isAuthenticated || !user) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
        <div className="size-8 animate-spin rounded-full border-3 border-sky-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50/60 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans">
      {/* Mobile Drawer Backdrop */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm md:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <motion.div
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="w-64 h-full"
              onClick={(e) => e.stopPropagation()}
            >
              <AppSidebar onClose={() => setSidebarOpen(false)} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Sticky Sidebar */}
      <div className="hidden md:block flex-shrink-0">
        <AppSidebar />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Modern Top Header */}
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 md:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden text-slate-600 dark:text-slate-300"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </Button>

            {/* Clinic Pill */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Building2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>{clinicName}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            </div>

            {/* Search Input */}
            <div className="hidden lg:flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 text-xs text-slate-400 w-72">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <span>Bemor, tahlil yoki navbat (Ctrl+K)...</span>
            </div>
          </div>

          {/* Right Header Utilities */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Live Clock */}
            {currentTime && (
              <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/60 dark:border-sky-800/60 text-xs font-medium text-sky-700 dark:text-sky-300">
                <Clock className="w-3.5 h-3.5 text-sky-600" />
                <span className="font-mono">{currentTime}</span>
              </div>
            )}

            {/* AI Assistant Quick Badge */}
            <Link
              href="/ai-scribe"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500/10 to-purple-500/10 border border-indigo-200/60 dark:border-indigo-800/60 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:from-indigo-500/15 hover:to-purple-500/15 transition-all"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Copilot</span>
            </Link>

            {/* Alerts Bell */}
            <AlertsBell />

            {/* Dark/Light Mode */}
            {mounted && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="w-9 h-9 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Sun className="size-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0 text-amber-500" />
                <Moon className="absolute size-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100 text-sky-400" />
              </Button>
            )}

            {/* User Profile Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2.5 p-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer outline-none">
                <Avatar className="w-8 h-8 rounded-xl ring-2 ring-sky-500/20">
                  <AvatarFallback className="bg-gradient-to-tr from-sky-600 to-indigo-600 text-white text-xs font-bold">
                    {(user.full_name || user.username || "X").slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="hidden xl:block text-left text-xs leading-tight">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[130px]">
                    {user.full_name || user.username}
                  </p>
                  <p className="text-[10px] text-slate-400 capitalize">{user.role}</p>
                </div>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 p-1.5 rounded-2xl shadow-xl">
                <DropdownMenuLabel className="px-3 py-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {user.full_name || user.username}
                  </p>
                  <p className="text-[11px] text-slate-400 font-normal capitalize">
                    {user.role} • {clinicName}
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/settings")} className="cursor-pointer text-xs font-medium">
                  Klinika sozlamalari
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/staff")} className="cursor-pointer text-xs font-medium">
                  Xodimlar profili
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout} className="text-rose-600 dark:text-rose-400 text-xs font-medium cursor-pointer">
                  <LogOut className="size-3.5 mr-2" />
                  Tizimdan chiqish
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Dashboard Main Content */}
        <main className="flex-1 p-4 md:p-8 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

// Xavfsizlik qo'ng'irog'i — yechilmagan alertlar soni
function AlertsBell() {
  const { data } = useQuery({
    queryKey: ["alerts-badge"],
    queryFn: async () => {
      const res = await api.get<{ counts: { critical: number; warning: number; total: number } }>("/api/alerts?status=unresolved&limit=1");
      return res.success ? res.counts : { critical: 0, warning: 0, total: 0 };
    },
    refetchInterval: 20_000,
    staleTime: 15_000,
  });
  const counts = data || { critical: 0, warning: 0, total: 0 };
  const hasCritical = counts.critical > 0;
  const total = counts.total || 0;
  return (
    <Link
      href="/security"
      className="relative inline-flex size-9 items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
    >
      <Bell className="size-4" />
      {total > 0 && (
        <span
          className={cn(
            "absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full text-[10px] font-bold text-white flex items-center justify-center px-1",
            hasCritical ? "bg-rose-500 animate-pulse shadow-sm shadow-rose-500/50" : "bg-amber-500"
          )}
        >
          {total > 99 ? "99+" : total}
        </span>
      )}
    </Link>
  );
}
