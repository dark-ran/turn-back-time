// 한 번 연 화면은 전파가 없어도 열리게 저장한다. 산에서는 전파가 약하다.
const V = 'tbt-__VERSION__', BASE = '__BASE__';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll([BASE, `${BASE}san/`, `${BASE}found/`])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  const ours = u.origin === location.origin && u.pathname.startsWith(BASE);
  if (e.request.method !== 'GET' || !(ours || u.hostname === 'cdn.jsdelivr.net')) return;
  if (u.pathname.endsWith('version.json')) return; // 새 측정 주 확인은 늘 서버에 묻는다
  // 서버 것을 먼저 쓰고(화면과 스크립트가 서로 다른 판으로 섞이지 않게), 3초 안에 안 오거나 전파가 없으면 저장한 것을 준다.
  e.respondWith(caches.open(V).then(async (cache) => {
    try {
      const res = await Promise.race([fetch(e.request), new Promise((_, no) => setTimeout(no, 3000))]);
      if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: ours })) || (e.request.mode === 'navigate' && await cache.match(BASE)) || Response.error();
    }
  }));
});
