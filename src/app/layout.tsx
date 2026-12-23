import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

// الخطوط داخل المشروع حتى تعمل اللعبة ويُبنى المشروع دون إنترنت.
const kufamAr = localFont({ src: "./fonts/kufam-arabic-wght-normal.woff2", weight: "400 900", variable: "--font-kufam-ar", display: "swap" });
const kufamLa = localFont({ src: "./fonts/kufam-latin-wght-normal.woff2", weight: "400 900", variable: "--font-kufam-la", display: "swap" });
const plexAr = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-arabic-arabic-500-normal.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-sans-arabic-arabic-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-plex-ar",
  display: "swap",
});
const plexLa = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-arabic-latin-500-normal.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-sans-arabic-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-plex-la",
  display: "swap",
});

export const metadata: Metadata = {
  title: "معركة اليمن",
  description: "لعبة أكشن واستكشاف ثلاثية الأبعاد في وادٍ يمني: بيوت صنعانية قابلة للدخول، وأبراج طينية، ومدرجات جبلية. تعمل على الهاتف والحاسوب ودون إنترنت.",
  applicationName: "معركة اليمن",
  authors: [{ name: "عصام ماجد رشاد" }],
  creator: "عصام ماجد رشاد",
  appleWebApp: { capable: true, title: "معركة اليمن", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-180.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0c1424",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${kufamAr.variable} ${kufamLa.variable} ${plexAr.variable} ${plexLa.variable}`}>
      <body>{children}</body>
    </html>
  );
}
