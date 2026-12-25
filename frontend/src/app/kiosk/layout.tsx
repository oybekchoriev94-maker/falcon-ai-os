import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./kiosk.css";

// Inter — mini app bilan bir xil shrift (brand book).
const inter = Inter({
  variable: "--font-kiosk",
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kiosk — Falcon AI OS",
  description: "Bemor o'z-o'ziga xizmat terminali",
};

/**
 * Kiosk planshet uchun viewport: zoom o'chirilgan (bemor tasodifan
 * ekranni kattalashtirib yubormasin), status bar rangi yorug'.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f7f9fb",
};

/**
 * Kiosk layout — dashboard sidebar/header YO'Q.
 * `light` sinfi ildizdagi `dark` mavzuni bekor qiladi: kiosk doim
 * yorug' bo'lishi kerak (klinika zali yorug', to'q ekran aks etadi).
 * select-none — bemor matnni tasodifan belgilab olmasin.
 */
export default function KioskLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${inter.variable} kiosk-root light select-none`}>
      {children}
    </div>
  );
}
