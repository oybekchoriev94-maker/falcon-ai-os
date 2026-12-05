"use client";

/**
 * Klinika sozlamalari → Shifokor loginlari.
 * Direktor/admin shifokorga login beradi yoki parolini tiklaydi.
 * Parol serverda tasodifiy yasaladi va FAQAT bir marta ko'rsatiladi;
 * shifokor birinchi kirishda uni o'z paroliga almashtirishga majbur.
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { KeyRound, Loader2, Copy, Printer, UserX, Search, ShieldAlert, X } from "lucide-react";
import { api } from "@/lib/api-client";

type DoctorLogin = {
  id: string;
  first_name: string;
  last_name: string | null;
  specialization: string | null;
  specialty: string | null;
  username: string | null;
  status: string | null;
  has_password: boolean;
  must_change_password: boolean;
  locked: boolean;
};

type Issued = { doctor_id: string; name: string; username: string; password: string };

const fullName = (d: DoctorLogin) => `${d.last_name || ""} ${d.first_name}`.trim();

export function DoctorLoginsSection() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<DoctorLogin | null>(null);
  const [loginInput, setLoginInput] = useState("");
  const [issued, setIssued] = useState<Issued | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["doctor-logins"],
    queryFn: () => api.get<{ doctors: DoctorLogin[] }>("/api/v1/tenants/doctor-logins"),
  });
  const doctors = data?.doctors || [];

  const issue = useMutation({
    mutationFn: ({ id, username }: { id: string; username?: string }) =>
      api.post<Issued>(`/api/v1/tenants/doctor-logins/${id}`, username ? { username } : {}),
    onSuccess: (res) => {
      if (!res.success || !res.password) {
        toast.error(res.error || "Login berib bo'lmadi");
        return;
      }
      setEditing(null);
      setIssued({ doctor_id: res.doctor_id, name: res.name, username: res.username, password: res.password });
      queryClient.invalidateQueries({ queryKey: ["doctor-logins"] });
    },
  });

  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/tenants/doctor-logins/${id}`),
    onSuccess: (res) => {
      if (!res.success) return toast.error(res.error || "O'chirib bo'lmadi");
      toast.success("Kirish huquqi o'chirildi");
      queryClient.invalidateQueries({ queryKey: ["doctor-logins"] });
    },
  });

  const filtered = doctors.filter((d) => {
    const s = search.trim().toLowerCase();
    if (!s) return true;
    return [fullName(d), d.specialization, d.username].some((v) => (v || "").toLowerCase().includes(s));
  });

  const openIssue = (d: DoctorLogin) => {
    setEditing(d);
    setLoginInput(d.username || "");
  };

  const copyCredentials = async () => {
    if (!issued) return;
    const text = `${issued.name}\nLogin: ${issued.username}\nParol: ${issued.password}\nKirish: ${window.location.origin}/login`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Nusxa olindi");
    } catch {
      toast.error("Nusxa olib bo'lmadi — qo'lda yozib oling");
    }
  };

  const printCredentials = () => {
    if (!issued) return;
    const w = window.open("", "_blank", "width=420,height=360");
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
    w.document.write(`<html><body style="font-family:sans-serif;padding:24px">
      <h3>${esc(issued.name)}</h3>
      <p>Kirish manzili: ${esc(window.location.origin)}/login</p>
      <p>Login: <b>${esc(issued.username)}</b></p>
      <p>Vaqtinchalik parol: <b style="font-size:18px;letter-spacing:1px">${esc(issued.password)}</b></p>
      <p style="font-size:12px;color:#555">Birinchi kirishda o'z parolingizni o'rnatasiz. Parolni hech kimga bermang.</p>
      <script>window.print()</script></body></html>`);
    w.document.close();
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Shifokor loginlari</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Shifokorga tizimga kirish uchun login va vaqtinchalik parol bering. Parol bir marta ko&apos;rsatiladi,
          shifokor birinchi kirishda o&apos;z parolini o&apos;rnatadi.
        </p>
      </div>

      {/* Berilgan parol — faqat bir marta */}
      {issued && (
        <div className="p-4 rounded-2xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-emerald-600 mt-0.5" />
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                Bu parol <b>faqat hozir</b> ko&apos;rinadi. Nusxa oling yoki chop eting va shifokorga shaxsan bering.
              </p>
            </div>
            <button type="button" onClick={() => setIssued(null)} className="text-emerald-700 cursor-pointer" aria-label="Yopish">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
            <div><span className="text-xs text-slate-500 block">Shifokor</span><b className="text-slate-900 dark:text-white">{issued.name}</b></div>
            <div><span className="text-xs text-slate-500 block">Login</span><b className="font-mono text-slate-900 dark:text-white">{issued.username}</b></div>
            <div><span className="text-xs text-slate-500 block">Vaqtinchalik parol</span><b className="font-mono text-lg tracking-wider text-slate-900 dark:text-white">{issued.password}</b></div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={copyCredentials} className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Copy className="w-3.5 h-3.5" /> Nusxa olish
            </button>
            <button type="button" onClick={printCredentials} className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Printer className="w-3.5 h-3.5" /> Chop etish
            </button>
          </div>
        </div>
      )}

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Ism, yo'nalish yoki login bo'yicha qidirish"
          className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
        />
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda...</div>
      ) : !filtered.length ? (
        <p className="text-sm text-slate-500">Shifokor topilmadi.</p>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((d) => {
            const active = d.status === "Faol";
            const hasLogin = !!(d.username && d.has_password);
            return (
              <div key={d.id} className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{fullName(d)}</p>
                  <p className="text-xs text-slate-500 truncate">{d.specialization || d.specialty || "—"}</p>
                </div>
                <div className="sm:w-56 text-xs">
                  {!active ? (
                    <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500">Faol emas</span>
                  ) : hasLogin ? (
                    <div className="space-y-1">
                      <span className="font-mono text-slate-800 dark:text-slate-200">{d.username}</span>
                      <div className="flex flex-wrap gap-1">
                        {d.must_change_password && (
                          <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">Hali kirmagan</span>
                        )}
                        {d.locked && (
                          <span className="px-2 py-0.5 rounded-lg bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300">Bloklangan</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500">Login yo&apos;q</span>
                  )}
                </div>
                {active && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openIssue(d)}
                      className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      {hasLogin ? "Parolni tiklash" : "Login berish"}
                    </button>
                    {hasLogin && (
                      <button
                        type="button"
                        title="Kirish huquqini o'chirish"
                        disabled={revoke.isPending}
                        onClick={() => {
                          if (confirm(`${fullName(d)} tizimga kira olmaydi. Davom etasizmi?`)) revoke.mutate(d.id);
                        }}
                        className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Login berish / parol tiklash oynasi */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              issue.mutate({ id: editing.id, username: loginInput.trim().toLowerCase() || undefined });
            }}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl p-5 space-y-4 shadow-xl"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editing.username && editing.has_password ? "Parolni tiklash" : "Login berish"}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{fullName(editing)}</p>
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400 block mb-1">Login</label>
              <input
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                placeholder="Bo'sh qoldirsangiz familiyadan yasaladi"
                autoFocus
                className="w-full px-3.5 py-2 text-sm font-mono text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
              <p className="text-[11px] text-slate-400 mt-1">Kichik lotin harf, raqam, nuqta yoki chiziqcha (3–32 belgi)</p>
            </div>
            <p className="text-xs text-slate-500">
              Yangi vaqtinchalik parol yasaladi. {editing.has_password && "Eski parol darhol ishlamay qoladi."}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={issue.isPending}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {issue.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Parol yaratish
              </button>
            </div>
          </form>
        </div>
      )}
    </motion.div>
  );
}
