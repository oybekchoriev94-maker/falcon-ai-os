"use client";

import { useEffect } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { AlertTriangle, RefreshCw, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[DashboardError]", error);
  }, [error]);

  return (
    <div className="flex flex-1 items-center justify-center p-6 min-h-[60vh]">
      <Card className="max-w-md w-full border-border/50 shadow-lg text-center">
        <CardHeader className="pb-2 pt-6">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <AlertTriangle className="size-6" />
          </div>
          <CardTitle className="text-lg">Sahifani yuklashda xatolik</CardTitle>
          <CardDescription>
            Ushbu bo&apos;limda kutilmagan xatolik yuz berdi. Sahifani qayta yuklang yoki boshqa bo&apos;limga o&apos;ting.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pb-6">
          {error?.message && (
            <div className="rounded-md bg-muted/50 p-2.5 text-xs text-muted-foreground font-mono text-left break-words max-h-24 overflow-y-auto">
              {error.message}
            </div>
          )}
          <div className="flex gap-2 justify-center pt-2">
            <Button
              onClick={() => {
                reset();
                window.location.reload();
              }}
              className="flex-1"
            >
              <RefreshCw className="size-4 mr-2" />
              Qayta yuklash
            </Button>
            <Link
              href="/dashboard"
              className={cn(buttonVariants({ variant: "outline" }), "flex-1")}
            >
              <LayoutDashboard className="size-4 mr-2" />
              Dashboard
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
