"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-store";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity,
  Mic,
  Square,
  Sparkles,
  Printer,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  FileText,
  Calendar,
  User,
  Search,
  Check,
  Clock,
  Layers,
  Heart,
  Baby,
  Feather,
  Droplets,
  DollarSign,
  Download,
  Loader2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";

interface FieldDef {
  id: string;
  label: string;
  type: "text" | "number" | "select" | "textarea";
  norm?: string;
  options?: string[];
  default: any;
}

interface TemplateDef {
  key: string;
  title: string;
  title_uz: string;
  default_device: string;
  icon?: string;
  fields: FieldDef[];
}

interface TemplatesResponse {
  clinic_info: {
    name: string;
    address: string;
    portal: string;
    phone: string;
  };
  devices: string[];
  templates: Record<string, TemplateDef>;
}

interface JournalEntry {
  id: string;
  patient_name: string;
  organ: string;
  device_model: string;
  price: number;
  payment_status: string;
  doctor_name: string;
  signed: boolean;
  created_at: string;
}

export default function UziPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  // Active state
  const [activeTab, setActiveTab] = useState<"exam" | "journal" | "history">("exam");
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<string>("obp");
  const [selectedDevice, setSelectedDevice] = useState<string>("MINDRAY CONSONA I9");
  
  // Patient details
  const [patientName, setPatientName] = useState("");
  const [patientBirthYear, setPatientBirthYear] = useState("");
  const [examDate, setExamDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [examPrice, setExamPrice] = useState("80000");

  // Form values: field_id -> value
  const [formData, setFormData] = useState<Record<string, any>>({});

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [isAiProcessing, setIsAiProcessing] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);

  // Fetch templates definition
  const { data: defsData, isLoading: defsLoading } = useQuery<TemplatesResponse>({
    queryKey: ["uzi-templates"],
    queryFn: async () => {
      const res = await api.get<TemplatesResponse>("/api/uzi/templates");
      if (res.success) return res;
      throw new Error(res.error || "Shablonlarni yuklab bo'lmadi");
    },
    staleTime: 60 * 60_000,
  });

  const templates = defsData?.templates || {};
  const currentTemplate = templates[selectedTemplateKey];

  // Set default form values when template changes
  useEffect(() => {
    if (currentTemplate) {
      const initial: Record<string, any> = {};
      currentTemplate.fields.forEach((f) => {
        initial[f.id] = f.default;
      });
      setFormData(initial);
      if (currentTemplate.default_device) {
        setSelectedDevice(currentTemplate.default_device);
      }
    }
  }, [selectedTemplateKey, currentTemplate]);

  // Handle Voice Recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mr.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        await handleSendAudio(audioBlob);
      };

      mr.start(250);
      mediaRecorderRef.current = mr;
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
      toast.info("Mikrofon yozmoqda... Diktant qiling!");
    } catch (err: any) {
      console.error("Mic error:", err);
      toast.error("Mikrofon ochilmadi: " + (err.message || "Ruxsat berilmagan"));
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerRef.current) clearInterval(timerRef.current);
    }
  };

  // Send audio to AI Fill
  const handleSendAudio = async (audioBlob: Blob) => {
    setIsAiProcessing(true);
    try {
      const fd = new FormData();
      fd.append("audio", audioBlob, "uzi_dictation.webm");
      fd.append("template_key", selectedTemplateKey);
      fd.append("language", "uz");

      const token = localStorage.getItem("token") || localStorage.getItem("falcon_token") || "";
      let res = await fetch("/api/uzi/ai-fill", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });

      if (res.status === 401) {
        toast.error("Sessiya tugagan — qaytadan tizimga kiring");
        window.location.href = "/login";
        return;
      }
      const json = await res.json();
      if (json.success && json.data) {
        setFormData((prev) => ({ ...prev, ...json.data }));
        setVoiceTranscript(json.transcript || "");
        toast.success("Ovoz muvaffaqiyatli tahlil qilindi va maydonlar to'ldirildi!");
      } else {
        toast.error("AI to'ldirishda xatolik: " + (json.error || "Noma'lum"));
      }
    } catch (e: any) {
      toast.error("Tarmoq xatosi: " + e.message);
    } finally {
      setIsAiProcessing(false);
    }
  };

  // One-click Fill Normal Values
  const handleFillNormal = () => {
    if (!currentTemplate) return;
    const normValues: Record<string, any> = {};
    currentTemplate.fields.forEach((f) => {
      normValues[f.id] = f.default;
    });
    setFormData(normValues);
    toast.success("Barcha parametrlar standart norma qiymatlariga o'rnatildi!");
  };

  // Save report
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!patientName.trim()) {
        throw new Error("Iltimos, bemor F.I.Sh. kiriting");
      }
      return api.post("/api/uzi/save", {
        patient_name: patientName,
        template_key: selectedTemplateKey,
        device_model: selectedDevice,
        data: formData,
        price: examPrice,
        raw_transcript: voiceTranscript,
      });
    },
    onSuccess: (res: any) => {
      toast.success("UZI xulosasi saqlandi va kassa jurnaliga kiritildi!");
      queryClient.invalidateQueries({ queryKey: ["uzi-journal"] });
      queryClient.invalidateQueries({ queryKey: ["uzi-history"] });
    },
    onError: (err: any) => {
      toast.error("Xatolik: " + err.message);
    },
  });

  // Query Daily Journal
  const { data: journalData, isLoading: journalLoading } = useQuery<{
    count: number;
    total_revenue: number;
    entries: JournalEntry[];
  }>({
    queryKey: ["uzi-journal", examDate],
    queryFn: async () => {
      const res = await api.get<any>(`/api/uzi/journal?date=${examDate}`);
      if (res.success) return res;
      throw new Error(res.error);
    },
  });

  // Print Report Handler
  const handlePrint = () => {
    if (!patientName.trim()) {
      toast.warning("Chop etishdan oldin bemor ismini kiriting!");
      return;
    }
    window.print();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* ── Top Header Bar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5 print:hidden">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Activity className="size-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">UZI Diagnostika (AI Avtomatlashtirish)</h1>
              <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                <span>Частная клиника «Октош»</span>
                <span>•</span>
                <span className="text-sky-600 dark:text-sky-400 font-medium">{selectedDevice}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2">
          <Button
            variant={activeTab === "exam" ? "default" : "outline"}
            onClick={() => setActiveTab("exam")}
            size="sm"
            className="rounded-xl gap-1.5"
          >
            <Activity className="size-4" />
            Yangi ko&apos;rik
          </Button>
          <Button
            variant={activeTab === "journal" ? "default" : "outline"}
            onClick={() => setActiveTab("journal")}
            size="sm"
            className="rounded-xl gap-1.5"
          >
            <FileText className="size-4" />
            Kunlik Jurnal ({journalData?.count || 0})
          </Button>
        </div>
      </div>

      {/* ── TAB 1: UZI KO'RIGI VA AI OVOZLI BLANK ── */}
      {activeTab === "exam" && (
        <div className="space-y-6">
          {/* Template Selector Carousel */}
          <Card className="border-border/60 shadow-sm print:hidden">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
                Tekshiruv turini tanlang (Protokol shabloni)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3">
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
                {Object.values(templates).map((tpl) => {
                  const active = tpl.key === selectedTemplateKey;
                  return (
                    <button
                      key={tpl.key}
                      onClick={() => setSelectedTemplateKey(tpl.key)}
                      className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-2 border ${
                        active
                          ? "bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-600/30"
                          : "bg-background/80 hover:bg-muted text-muted-foreground border-border/60"
                      }`}
                    >
                      <span>{tpl.title_uz || tpl.title}</span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Patient Details & Hardware Bar */}
          <Card className="border-border/60 shadow-sm print:hidden">
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <User className="size-3.5 text-sky-500" /> Bemor F.I.Sh. *
                </Label>
                <Input
                  placeholder="Masalan: Aliyev Vali Karimovich"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  className="rounded-xl h-9 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Calendar className="size-3.5 text-sky-500" /> Tug&apos;ilgan yili / Yoshi
                </Label>
                <Input
                  placeholder="Masalan: 1988 yoki 36 yosh"
                  value={patientBirthYear}
                  onChange={(e) => setPatientBirthYear(e.target.value)}
                  className="rounded-xl h-9 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Activity className="size-3.5 text-sky-500" /> UZI Apparati
                </Label>
                <Select value={selectedDevice} onValueChange={(val) => { if (val) setSelectedDevice(val); }}>
                  <SelectTrigger className="rounded-xl h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {defsData?.devices.map((d) => (
                      <SelectItem key={d} value={d} className="text-xs">{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <DollarSign className="size-3.5 text-emerald-500" /> To&apos;lov qiymati (so&apos;m)
                </Label>
                <Input
                  type="number"
                  value={examPrice}
                  onChange={(e) => setExamPrice(e.target.value)}
                  className="rounded-xl h-9 text-sm font-semibold text-emerald-600 dark:text-emerald-400"
                />
              </div>
            </CardContent>
          </Card>

          {/* ── AI VOICE ACTION PANEL ── */}
          <Card className="border-sky-500/30 bg-gradient-to-r from-sky-500/5 via-indigo-500/5 to-transparent shadow-md print:hidden">
            <CardContent className="p-4 flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Button
                  onClick={isRecording ? stopRecording : startRecording}
                  disabled={isAiProcessing}
                  size="lg"
                  className={`rounded-2xl gap-2 font-bold transition-all px-6 shadow-md ${
                    isRecording
                      ? "bg-rose-600 hover:bg-rose-700 text-white animate-pulse shadow-rose-600/30"
                      : "bg-sky-600 hover:bg-sky-700 text-white shadow-sky-600/30"
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="size-5 fill-current" />
                      To&apos;xtatish ({recordSeconds} soniya)
                    </>
                  ) : (
                    <>
                      <Mic className="size-5" />
                      Ovozli diktant (STT)
                    </>
                  )}
                </Button>

                <Button
                  variant="outline"
                  onClick={handleFillNormal}
                  disabled={isRecording || isAiProcessing}
                  className="rounded-2xl gap-2 text-xs font-semibold"
                >
                  <Sparkles className="size-4 text-amber-500" />
                  Hammasi Norma (1-klik)
                </Button>
              </div>

              {/* Action buttons: Save & Print */}
              <div className="flex items-center gap-2.5 w-full md:w-auto justify-end">
                <Button
                  variant="outline"
                  onClick={handlePrint}
                  className="rounded-2xl gap-2 text-xs font-semibold"
                >
                  <Printer className="size-4" />
                  Chop etish (Print)
                </Button>

                <Button
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending || isRecording || isAiProcessing}
                  className="rounded-2xl gap-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {saveMutation.isPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Saqlanmoqda...
                    </>
                  ) : (
                    <>
                      <Save className="size-4" />
                      Saqlash va Jurnalga yozish
                    </>
                  )}
                </Button>
              </div>
            </CardContent>

            {/* Voice transcript badge */}
            {voiceTranscript && (
              <div className="px-4 pb-3 pt-0 text-xs text-muted-foreground flex items-start gap-2 border-t border-border/40 mt-1">
                <span className="font-semibold text-sky-600 dark:text-sky-400 mt-1">Ovoz matni:</span>
                <p className="italic bg-background/80 p-2 rounded-xl border border-border/50 text-[11.5px] flex-1">
                  &ldquo;{voiceTranscript}&rdquo;
                </p>
              </div>
            )}
          </Card>

          {/* ── DYNAMIC UZI PARAMETERS FORM ── */}
          <Card className="border-border/60 shadow-sm print:hidden">
            <CardHeader className="py-4 border-b border-border/40">
              <CardTitle className="text-base font-bold flex items-center justify-between">
                <span>{currentTemplate?.title}</span>
                <Badge variant="secondary" className="font-normal text-xs">
                  {currentTemplate?.fields.length || 0} ta parametr
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {currentTemplate?.fields.map((f) => {
                  const val = formData[f.id] ?? "";
                  const isTextArea = f.type === "textarea" || f.id === "conclusion" || f.id === "recommendations";

                  if (isTextArea) {
                    return (
                      <div key={f.id} className="md:col-span-2 space-y-1.5 pt-2">
                        <Label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          {f.label}
                        </Label>
                        <Textarea
                          rows={f.id === "conclusion" ? 3 : 2}
                          value={val}
                          onChange={(e) => setFormData({ ...formData, [f.id]: e.target.value })}
                          className="rounded-xl text-xs font-medium"
                        />
                      </div>
                    );
                  }

                  if (f.type === "select" && f.options) {
                    return (
                      <div key={f.id} className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            {f.label}
                          </Label>
                        </div>
                        <Select
                          value={String(val)}
                          onValueChange={(newVal) => setFormData({ ...formData, [f.id]: newVal })}
                        >
                          <SelectTrigger className="rounded-xl h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {f.options.map((opt) => (
                              <SelectItem key={opt} value={opt} className="text-xs">
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }

                  return (
                    <div key={f.id} className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate max-w-[280px]">
                          {f.label}
                        </Label>
                        {f.norm && (
                          <span className="text-[10.5px] text-muted-foreground font-mono bg-muted/60 px-1.5 py-0.5 rounded">
                            {f.norm}
                          </span>
                        )}
                      </div>
                      <Input
                        type={f.type === "number" ? "number" : "text"}
                        value={val}
                        onChange={(e) => setFormData({ ...formData, [f.id]: e.target.value })}
                        className="rounded-xl h-9 text-xs font-medium"
                      />
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* ═══════════════════════════════════════════════════════
              OFFICIAL PRINT LAYOUT (Faqat printer / PDF uchun)
          ════════════════════════════════════════════════════════ */}
          <div className="hidden print:block font-serif text-black p-4 space-y-4">
            <div className="text-center border-b-2 border-black pb-3">
              <h2 className="text-lg font-bold tracking-tight">
                Частная клиника «Октош» от ЧП «ГулнигорШифоМед»
              </h2>
              <p className="text-xs text-gray-700">Сурхандарьинская область, Термезский район • Тел: +998 76 221-00-50</p>
              <h3 className="text-sm font-bold uppercase mt-2 text-sky-950">
                {currentTemplate?.title}
              </h3>
              <p className="text-[11px] italic">Аппарат: {selectedDevice}</p>
            </div>

            <div className="grid grid-cols-2 text-xs gap-2 py-1 border-b border-gray-400">
              <div><b>Пациент:</b> {patientName || "___________________"}</div>
              <div className="text-right"><b>Дата обследования:</b> {examDate}</div>
              <div><b>Год рождения / Возраст:</b> {patientBirthYear || "______"}</div>
              <div className="text-right"><b>Врач:</b> {user?.full_name || user?.username || "Шифокор"}</div>
            </div>

            <div className="space-y-2 text-xs leading-relaxed pt-2">
              {currentTemplate?.fields.map((f) => {
                if (f.id === "conclusion" || f.id === "recommendations") return null;
                const val = formData[f.id] ?? "—";
                return (
                  <div key={f.id} className="flex justify-between border-b border-dotted border-gray-300 py-1">
                    <span className="font-medium text-gray-800">{f.label}:</span>
                    <span className="font-bold">{String(val)}</span>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 space-y-2 border-t-2 border-black mt-4">
              <div className="text-xs">
                <span className="font-bold uppercase">Заключение: </span>
                <span className="font-medium">{formData["conclusion"] || "—"}</span>
              </div>
              {formData["recommendations"] && (
                <div className="text-xs">
                  <span className="font-bold uppercase">Рекомендовано: </span>
                  <span className="font-medium">{formData["recommendations"]}</span>
                </div>
              )}
            </div>

            <div className="pt-8 flex justify-between text-xs">
              <div>Подпись врача: ____________________</div>
              <div>М.П.</div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: KUNLIK UZI JURNALI (KASSA VA RO'YXAT) ── */}
      {activeTab === "journal" && (
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="py-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <span>UZI Qabul va To&apos;lov Jurnali</span>
                <Badge variant="outline" className="text-xs font-mono">
                  {journalData?.count || 0} ta tekshiruv
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Kassaga tushgan UZI to&apos;lovlari va shifokor tekshiruv reestri
              </CardDescription>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <Label className="text-xs font-semibold">Sana:</Label>
                <Input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="rounded-xl h-8 text-xs w-36"
                />
              </div>

              <div className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3 py-1.5 rounded-xl text-xs font-bold">
                Jami: {(journalData?.total_revenue || 0).toLocaleString()} so&apos;m
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="text-xs font-bold bg-muted/40">
                  <TableHead className="w-12 text-center">№</TableHead>
                  <TableHead>Bemor F.I.Sh.</TableHead>
                  <TableHead>Tekshirilgan a&apos;zo (Protokol)</TableHead>
                  <TableHead>Apparat</TableHead>
                  <TableHead>To&apos;langan pul miqdori</TableHead>
                  <TableHead>Shifokor</TableHead>
                  <TableHead>Holat</TableHead>
                  <TableHead className="text-right">Vaqt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {journalData?.entries && journalData.entries.length > 0 ? (
                  journalData.entries.map((entry, idx) => (
                    <TableRow key={entry.id} className="text-xs hover:bg-muted/30">
                      <TableCell className="text-center font-mono font-medium text-muted-foreground">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="font-bold text-slate-900 dark:text-white">
                        {entry.patient_name}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="font-normal text-[11px]">
                          {entry.organ}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-[11px]">
                        {entry.device_model}
                      </TableCell>
                      <TableCell className="font-bold text-emerald-600 dark:text-emerald-400">
                        {Number(entry.price).toLocaleString()} so&apos;m
                      </TableCell>
                      <TableCell className="text-slate-700 dark:text-slate-300">
                        {entry.doctor_name || "—"}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="size-3" /> Imzolangan
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono text-muted-foreground text-[11px]">
                        {new Date(entry.created_at).toLocaleTimeString("uz-UZ", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-muted-foreground text-xs">
                      Tanlangan sanada ({examDate}) UZI tekshiruvlari mavjud emas.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
