import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "معركة اليمن",
    short_name: "معركة اليمن",
    description: "أكشن واستكشاف ثلاثي الأبعاد في وادٍ يمني، يعمل دون إنترنت.",
    lang: "ar",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "fullscreen",
    display_override: ["fullscreen", "standalone"],
    orientation: "landscape",
    background_color: "#0c1424",
    theme_color: "#0c1424",
    categories: ["games"],
    screenshots: [
      { src: "/screens/combat.jpg", sizes: "1280x720", type: "image/jpeg", form_factor: "wide", label: "اشتباك قرب بئر المدينة القديمة" },
      { src: "/screens/plaza.jpg", sizes: "1280x720", type: "image/jpeg", form_factor: "wide", label: "ساحة المدينة القديمة" },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
