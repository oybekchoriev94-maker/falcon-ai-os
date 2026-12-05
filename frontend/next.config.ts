import type { NextConfig } from "next";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {
    root: process.cwd(),
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: API_URL + "/api/:path*",
      },
      // Eski alohida HTML sahifalar yagona dashboard'ga yo'naltiriladi
      { source: "/davomat.html", destination: "/attendance" },
      { source: "/hujjatlar.html", destination: "/hujjatlar" },
      { source: "/director.html", destination: "/xodim-nazorati" },
      // Yangi sidebar marshrutlari (English standard -> Mavjud sahifalar)
      { source: "/queue", destination: "/reception" },
      { source: "/voice-intake", destination: "/reception-voice" },
      { source: "/ai-scribe", destination: "/scribe" },
      { source: "/documents", destination: "/hujjatlar" },
      { source: "/monitoring", destination: "/xodim-nazorati" },
      { source: "/staff", destination: "/xodim-reestri" },
      { source: "/tasks", destination: "/vazifalar" },
      { source: "/security", destination: "/alerts" },
      { source: "/payments", destination: "/billing" },
      { source: "/analytics", destination: "/insights" },
      { source: "/referrals", destination: "/b2b" },
      { source: "/clinics", destination: "/klinikalar" },
      { source: "/kiosks", destination: "/kiosk-devices" },
      { source: "/sync", destination: "/erp-sinxronizatsiya" },
      { source: "/settings", destination: "/onboarding" },
    ];
  },
};

export default nextConfig;
