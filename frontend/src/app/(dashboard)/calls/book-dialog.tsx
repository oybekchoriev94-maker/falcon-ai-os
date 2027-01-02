"use client";

// Qo'ng'iroq paytida qabulga yozish: yo'nalish → shifokor → kun → vaqt.
// Bron registratura bilan bir xil /api/booking/create orqali yaratiladi.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtPhone, type Call } from "./types";

interface Specialty {
  key: string;
  label: string;
  services: { id: string; name: string; price: number }[];
  doctors: { id: string; name: string }[];
}
interface Slot { time: string; scheduled_at: string; available: boolean }

const DAYS = ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"];
const nextDays = () => Array.from({ length: 7 }, (_, i) => {
  const d = new Date();
  d.setDate(d.getDate() + i);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { iso, label: i === 0 ? "Bugun" : i === 1 ? "Ertaga" : `${DAYS[d.getDay()]} ${d.getDate()}` };
});
const sum = (n: number) => `${n.toLocaleString("ru-RU")} so'm`;

function Choice({ on, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        "rounded-lg border px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        on ? "border-primary bg-primary text-primary-foreground" : "border-input hover:border-primary",
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function BookDialog({ call, onClose }: { call: Call; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [days] = useState(nextDays);
  const [name, setName] = useState(call.patient?.name ?? "");
  const [phone, setPhone] = useState(call.phone ?? "");
  const [specKey, setSpecKey] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState(days[0].iso);
  const [slot, setSlot] = useState("");

  const catalog = useQuery({
    queryKey: ["consultation-catalog"],
    queryFn: async () => {
      const res = await api.get<{ specialties: Specialty[] }>("/api/booking/consultation-catalog");
      if (!res.success) throw new Error(res.error);
      return res.specialties;
    },
  });
  const spec = catalog.data?.find((s) => s.key === specKey);

  const slots = useQuery({
    queryKey: ["call-slots", doctorId, date, serviceId],
    enabled: !!doctorId && !!serviceId,
    queryFn: async () => {
      const res = await api.get<{ slots: Slot[]; reason?: string }>(
        `/api/booking/slots?doctor_id=${doctorId}&date=${date}&service_id=${serviceId}`);
      if (!res.success) throw new Error(res.error);
      return res;
    },
  });
  const free = slots.data?.slots.filter((s) => s.available) ?? [];

  const book = useMutation({
    mutationFn: async () => {
      const res = await api.post<{ appointment: { id: string; scheduled_at: string; doctor_name: string } }>("/api/booking/create", {
        patient_name: name.trim(), phone: phone.trim() || null, doctor_id: doctorId, service_id: serviceId,
        scheduled_at: slot, payment_method: "cashier", source: "call",
      });
      if (!res.success) throw new Error(res.error);
      // Bron allaqachon yaratilgan: bog'lash xatosi uni bekor qilmaydi, faqat ogohlantiramiz
      const link = await api.post(`/api/calls/${call.id}/appointment`, { appointment_id: res.appointment.id });
      return { ...res.appointment, linked: link.success };
    },
    onSuccess: (a) => {
      const when = new Date(a.scheduled_at).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      toast.success(`Yozildi: ${a.doctor_name}, ${when}`);
      if (!a.linked) toast.warning("Qabul yozildi, lekin qo'ng'iroqqa bog'lanmadi");
      queryClient.invalidateQueries({ queryKey: ["calls"] });
      onClose();
    },
    onError: (e: Error) => {
      toast.error(e.message);
      setSlot("");
      queryClient.invalidateQueries({ queryKey: ["call-slots"] });
    },
  });

  const pickSpec = (s: Specialty) => {
    setSpecKey(s.key);
    setServiceId(s.services[0]?.id ?? "");
    setDoctorId(s.doctors.length === 1 ? s.doctors[0].id : "");
    setSlot("");
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Qabulga yozish</DialogTitle>
          <DialogDescription>{call.phone ? fmtPhone(call.phone) : "Raqam yashirilgan — telefonini so'rang"}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="call-name">Familiya va ism</Label>
              <Input id="call-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="call-phone">Telefon</Label>
              <Input id="call-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+998901234567" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Yo&apos;nalish</Label>
            {catalog.isLoading && <Loader2 className="size-4 animate-spin" />}
            {catalog.isError && <p className="text-sm text-destructive">{catalog.error.message}</p>}
            {catalog.data?.length === 0 && <p className="text-sm text-muted-foreground">Qabul sozlangan shifokor yo&apos;q</p>}
            <div className="flex flex-wrap gap-2">
              {catalog.data?.map((s) => (
                <Choice key={s.key} on={s.key === specKey} onClick={() => pickSpec(s)}>{s.label}</Choice>
              ))}
            </div>
          </div>

          {spec && (
            <>
              <div className="space-y-1.5">
                <Label>Xizmat</Label>
                <div className="flex flex-wrap gap-2">
                  {spec.services.map((s) => (
                    <Choice key={s.id} on={s.id === serviceId} onClick={() => { setServiceId(s.id); setSlot(""); }}>
                      {s.name} · {sum(s.price)}
                    </Choice>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Shifokor</Label>
                <div className="flex flex-wrap gap-2">
                  {spec.doctors.map((d) => (
                    <Choice key={d.id} on={d.id === doctorId} onClick={() => { setDoctorId(d.id); setSlot(""); }}>{d.name}</Choice>
                  ))}
                </div>
              </div>
            </>
          )}

          {doctorId && (
            <div className="space-y-1.5">
              <Label>Kun va vaqt</Label>
              <div className="flex flex-wrap gap-2">
                {days.map((d) => (
                  <Choice key={d.iso} on={d.iso === date} onClick={() => { setDate(d.iso); setSlot(""); }}>{d.label}</Choice>
                ))}
              </div>
              <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto pt-1">
                {slots.isLoading && <Loader2 className="size-4 animate-spin" />}
                {slots.isError && <p className="text-sm text-destructive">{slots.error.message}</p>}
                {slots.data && free.length === 0 && (
                  <p className="text-sm text-muted-foreground">{slots.data.reason || "Bu kunda bo'sh vaqt yo'q"}</p>
                )}
                {free.map((s) => (
                  <Choice key={s.scheduled_at} on={s.scheduled_at === slot} onClick={() => setSlot(s.scheduled_at)}>{s.time}</Choice>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={() => book.mutate()} disabled={!name.trim() || !slot || book.isPending}>
            {book.isPending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
            Qabulga yozish
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
