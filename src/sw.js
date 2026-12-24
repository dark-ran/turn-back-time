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
  // 저장한 것을 먼저 주고 뒤에서 새로 받아 둔다. 저장한 것이 없으면 서버를 기다린다.
  e.respondWith(caches.open(V).then(async (cache) => {
    const hit = await cache.match(e.request, { ignoreSearch: ours });
    const fresh = fetch(e.request).then((res) => { if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone()); return res; });
    if (hit) { fresh.catch(() => {}); return hit; }
    return fresh.catch(async () => (e.request.mode === 'navigate' && await cache.match(BASE)) || Response.error());
  }));
});
