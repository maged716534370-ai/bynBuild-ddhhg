// يخزن اللعبة للعمل دون إنترنت. ملفات Next الثابتة مُرقّمة بالمحتوى فتُخدم من المخزن أولاً،
// والصفحة نفسها من الشبكة أولاً حتى تصل التحديثات، ثم من المخزن عند انقطاع الاتصال.
const CACHE = "yemen-battle-v1";
const CORE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// الصفحة ترسل قائمة ما حمّلته قبل أن يعمل عامل الخدمة
self.addEventListener("message", (e) => {
  if (e.data?.type !== "warm" || !Array.isArray(e.data.urls)) return;
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(
        ["/", ...e.data.urls].map(async (u) => {
          if (u !== "/" && (await c.match(u))) return;
          try {
            const r = await fetch(u, { cache: u === "/" ? "reload" : "default" });
            if (r.ok) await c.put(u, r);
          } catch {
            // سيُخزن عند أول استخدام لاحق
          }
        }),
      ),
    ),
  );
});

async function page(req) {
  const c = await caches.open(CACHE);
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(req, { signal: ctl.signal });
    clearTimeout(t);
    if (r.ok) c.put("/", r.clone());
    return r;
  } catch {
    return (await c.match("/")) ?? Response.error();
  }
}

async function asset(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req, { ignoreVary: true });
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok && r.type === "basic") c.put(req, r.clone());
  return r;
}

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin || u.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") e.respondWith(page(e.request));
  else if (u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/icons/") || u.pathname === "/manifest.webmanifest") e.respondWith(asset(e.request));
});
