"use client";

// ============================================================
// Aziza savollari — bemorlar so'ragan, lekin tasdiqlangan javobi yo'q
// savollar. Shifokor javob yozadi, shundan keyin Aziza aynan shu
// javobni aytadi. Yozish faqat shifokorga ochiq (backend ham tekshiradi).
// ============================================================

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, MessageCircleQuestion, Pencil, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

interface Question {
  id: string;
  question: string;
  times: number;
  last_at: string;
}

interface Answer {
  id: string;
  title: string;
  content: string;
  keywords: string[] | null;
  triage_hint: string | null;
  is_active: boolean;
  approved_by_name: string | null;
  approved_at: string | null;
}

interface Draft {
  answerId?: string;
  questionId?: string;
  question?: string;
  title: string;
  content: string;
  keywords: string;
  yellow: boolean;
  active: boolean;
}

const MIN_CONTENT = 20;
const MAX_CONTENT = 1500;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("ru-RU", { timeZone: "Asia/Tashkent" });

export default function AzizaPage() {
  const qc = useQueryClient();
  const role = useAuth((s) => s.user?.role);
  const canWrite = role === "doctor" || role === "superadmin";
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");

  const questions = useQuery({
    queryKey: ["aziza", "questions"],
    queryFn: async () => {
      const res = await api.get<{ items: Question[] }>("/api/v1/aziza/questions");
      if (!res.success) throw new Error(res.error);
      return res.items;
    },
    refetchInterval: 60_000,
  });

  const answers = useQuery({
    queryKey: ["aziza", "answers"],
    queryFn: async () => {
      const res = await api.get<{ items: Answer[] }>("/api/v1/aziza/answers");
      if (!res.success) throw new Error(res.error);
      return res.items;
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["aziza"] });

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const body = {
        title: d.title.trim(),
        content: d.content.trim(),
        keywords: d.keywords.split(",").map((k) => k.trim()).filter(Boolean),
        triage_hint: d.yellow ? "yellow" : "green",
        is_active: d.active,
        question_id: d.questionId,
      };
      const res = d.answerId
        ? await api.put(`/api/v1/aziza/answers/${d.answerId}`, body)
        : await api.post("/api/v1/aziza/answers", body);
      if (!res.success) throw new Error(res.error);
    },
    onSuccess: () => {
      toast.success("Javob saqlandi. Aziza endi shu matnni aytadi.");
      setDraft(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dismiss = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post(`/api/v1/aziza/questions/${id}/dismiss`, {});
      if (!res.success) throw new Error(res.error);
    },
    onSuccess: () => {
      toast.success("Savol ro'yxatdan olindi");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openQuestion = (q: Question) =>
    setDraft({
      questionId: q.id, question: q.question, title: q.question.slice(0, 255),
      content: "", keywords: "", yellow: false, active: true,
    });

  const openAnswer = (a: Answer) =>
    setDraft({
      answerId: a.id, title: a.title, content: a.content,
      keywords: (a.keywords ?? []).join(", "), yellow: a.triage_hint === "yellow", active: a.is_active,
    });

  const needle = search.trim().toLowerCase();
  const shown = (answers.data ?? []).filter(
    (a) => !needle || `${a.title} ${a.content}`.toLowerCase().includes(needle),
  );
  const contentLength = draft?.content.trim().length ?? 0;
  const valid = !!draft && draft.title.trim().length >= 5 && contentLength >= MIN_CONTENT && contentLength <= MAX_CONTENT;

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Aziza savollari</h1>
        <p className="text-sm text-muted-foreground">
          Bemorlar so&apos;ragan, lekin Azizada tasdiqlangan javobi yo&apos;q savollar. Kim so&apos;ragani saqlanmaydi.
        </p>
      </div>

      {!canWrite && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Javobni faqat shifokor o&apos;z logini bilan yozadi yoki o&apos;zgartiradi. Siz ro&apos;yxatni ko&apos;rasiz va
          keraksiz savolni olib tashlay olasiz.
        </p>
      )}

      <Tabs defaultValue="questions">
        <TabsList>
          <TabsTrigger value="questions">
            Javobsiz savollar{questions.data ? ` (${questions.data.length})` : ""}
          </TabsTrigger>
          <TabsTrigger value="answers">
            Tayyor javoblar{answers.data ? ` (${answers.data.length})` : ""}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="questions" className="space-y-3 pt-3">
          {questions.isLoading && <Skeleton className="h-20 rounded-xl" />}
          {questions.isError && <LoadError message={questions.error.message} retry={() => questions.refetch()} />}
          {questions.data?.length === 0 && (
            <Card>
              <CardContent className="py-10 text-center">
                <MessageCircleQuestion className="mx-auto mb-3 size-9 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">
                  Javobsiz savol yo&apos;q. Aziza javob topolmagan savol shu yerda paydo bo&apos;ladi.
                </p>
              </CardContent>
            </Card>
          )}
          {questions.data?.map((q) => (
            <Card key={q.id}>
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">{q.question}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {q.times} marta so&apos;ralgan · oxirgisi {day(q.last_at)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {canWrite && <Button size="sm" onClick={() => openQuestion(q)}>Javob yozish</Button>}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={dismiss.isPending}
                    onClick={() => dismiss.mutate(q.id)}
                  >
                    Olib tashlash
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="answers" className="space-y-3 pt-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Javoblardan qidirish"
              className="pl-9"
              placeholder="Javoblardan qidirish"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {answers.isLoading && <Skeleton className="h-28 rounded-xl" />}
          {answers.isError && <LoadError message={answers.error.message} retry={() => answers.refetch()} />}
          {answers.data && shown.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">Mos javob topilmadi.</p>
          )}
          {shown.map((a) => (
            <Card key={a.id}>
              <CardContent className="flex flex-col items-start gap-3 p-4 sm:flex-row">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{a.title}</p>
                    {a.triage_hint === "red" && <Badge variant="destructive">Favqulodda</Badge>}
                    {a.triage_hint === "yellow" && <Badge variant="secondary">Shifokorga yo&apos;naltiradi</Badge>}
                    {!a.is_active && <Badge variant="outline">O&apos;chirilgan</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground whitespace-pre-line break-words">{a.content}</p>
                  {a.approved_by_name && a.approved_at && (
                    <p className="text-xs text-muted-foreground">
                      Tasdiqlagan: {a.approved_by_name}, {day(a.approved_at)}
                    </p>
                  )}
                </div>
                {canWrite && a.triage_hint !== "red" && (
                  <Button size="sm" variant="outline" className="shrink-0" onClick={() => openAnswer(a)}>
                    <Pencil className="size-3.5" /> Tahrirlash
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>

      <Dialog open={!!draft} onOpenChange={(o) => { if (!o && !save.isPending) setDraft(null); }}>
        <DialogContent showCloseButton className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{draft?.answerId ? "Javobni tahrirlash" : "Javob yozish"}</DialogTitle>
            <DialogDescription>
              {draft?.question ? `Savol: ${draft.question}` : "Bemor aynan shu matnni o'qiydi va eshitadi."}
            </DialogDescription>
          </DialogHeader>

          {draft && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="aziza-title">Mavzu</Label>
                <Input
                  id="aziza-title"
                  maxLength={255}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="aziza-content">Javob matni</Label>
                <Textarea
                  id="aziza-content"
                  rows={7}
                  maxLength={MAX_CONTENT}
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  {contentLength} / {MAX_CONTENT} belgi, kamida {MIN_CONTENT}. Dori nomi va dozasini yozmang.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="aziza-keywords">Savolning boshqa aytilishlari</Label>
                <Input
                  id="aziza-keywords"
                  placeholder="qovun yesa bo'ladimi, qovun mumkinmi"
                  value={draft.keywords}
                  onChange={(e) => setDraft({ ...draft, keywords: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">Vergul bilan ajrating. Aziza savolni shular orqali taniydi.</p>
              </div>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="aziza-yellow">Javobdan keyin shifokor ko&apos;rigiga yo&apos;naltirilsin</Label>
                <Switch
                  id="aziza-yellow"
                  checked={draft.yellow}
                  onCheckedChange={(v) => setDraft({ ...draft, yellow: v })}
                />
              </div>
              {draft.answerId && (
                <div className="flex items-center justify-between gap-4">
                  <Label htmlFor="aziza-active">Aziza bu javobni ishlatsin</Label>
                  <Switch
                    id="aziza-active"
                    checked={draft.active}
                    onCheckedChange={(v) => setDraft({ ...draft, active: v })}
                  />
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" disabled={save.isPending} onClick={() => setDraft(null)}>Bekor qilish</Button>
            <Button disabled={!valid || save.isPending} onClick={() => draft && save.mutate(draft)}>
              {save.isPending && <Loader2 className="size-4 animate-spin" />}
              Tasdiqlab saqlash
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span>Ro&apos;yxat ochilmadi: {message}</span>
        <Button size="sm" variant="outline" onClick={retry}>Qayta urinish</Button>
      </CardContent>
    </Card>
  );
}
