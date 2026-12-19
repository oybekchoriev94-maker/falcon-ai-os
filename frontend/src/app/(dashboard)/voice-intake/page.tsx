"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

/**
 * "Ovozli qabul" — alohida maket sahifa o'rniga HAQIQIY qabul oynasiga yo'naltiradi.
 *
 * Eski sahifa statik maket edi (docs/tizim-auditi-va-yolxarita.md, 15-band): hech qaysi API'ga
 * yozmas edi, shifokorlar/narxlar qattiq yozilgan, ovoz esa brauzerning Web Speech API'si
 * (Google bulutiga ketadi) orqali tanilar, tug'ilgan yil umuman olinmas edi. Ovozli ro'yxatga olish
 * serverdagi STT (klinika ichida) orqali /queue sahifasidagi bron oynasida ishlaydi va bemor
 * kartasiga (ism, telefon, tug'ilgan yil, tuman) yoziladi.
 */
export default function VoiceIntakeRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/queue?book=1");
  }, [router]);
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
      <Loader2 className="mr-2 size-4 animate-spin" /> Ovozli qabul oynasi ochilmoqda...
    </div>
  );
}
