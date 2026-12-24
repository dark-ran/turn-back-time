// 브라우저에서 하는 일: 날짜·출발 시각이 바뀌면 다시 계산하고, 공지 복사·달력 알림·화면 켜 두기·오프라인 저장을 맡는다.
// 화면의 AI 소요시간은 첫 HTML에 이미 들어 있고(GenRank.com API 응답에서 뽑은 값), 여기서는 그 값을 읽어 시각만 다시 낸다.
import { sunTimes, hhmm, span } from './sun.mjs';
import { plan, verdict, lastStart, MARGIN } from './plan.mjs';

const $ = (id) => document.getElementById(id);
const base = document.body.dataset.base;
const week = document.body.dataset.week;
const weekLabel = (w) => `${+w.slice(5, 7)}월 ${+w.slice(8, 10)}일 주`;
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 사생활 보호 모드에서는 기억하지 않는다 */ } },
};
const pad = (n) => String(n).padStart(2, '0');
const toMin = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
const DAY0 = 300, DAY1 = 1200; // 하루 선 05:00~20:00
const pct = (min) => Math.max(0, Math.min(100, ((min - DAY0) / (DAY1 - DAY0)) * 100)).toFixed(2);
const live = $('live');
const say = (text, html) => { if (html) live.innerHTML = text; else live.textContent = text; live.hidden = !text; };

// ---------- 계산기 ----------
const el = $('plan');
if (el) {
  const name = el.dataset.name, lat = +el.dataset.lat, lon = +el.dataset.lon;
  const date = $('date'), start = $('start'), msg = $('actmsg');
  const q = new URLSearchParams(location.search);
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  date.value = /^\d{4}-\d\d-\d\d$/.test(q.get('d') || '') ? q.get('d') : todayIso;
  const saved = /^\d\d:?\d\d$/.test(q.get('s') || '') ? q.get('s').replace(/^(\d\d):?(\d\d)$/, '$1:$2') : store.get('start');
  if (saved && /^\d\d:\d\d$/.test(saved)) start.value = saved;
  if (!start.value) start.value = '09:00'; // 25:00 같은 값은 입력 칸이 비운다
  const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  if (!date.value) date.value = todayIso; // 9999-99-99 같은 값도 마찬가지
  if (!q.get('d') && nowMin() > sunTimes(now.getFullYear(), now.getMonth() + 1, now.getDate(), lat, lon).set - MARGIN) {
    // 전날 밤에 여는 사람이 많다: 오늘 하산 마감이 지났으면 내일로 시작한다
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    date.value = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  }
  let state = null;

  // 산행 당일: 지금 시각과 견줘 남은 시간
  const remain = () => {
    if (!state || state.late || date.value !== todayIso) return '';
    const n = nowMin(), { p, s } = state;
    if (n < p.turn) return `지금 ${hhmm(n)}. 돌아설 시각까지 ${span(p.turn - n)} 남았습니다.`;
    if (n < p.limit) return `지금 ${hhmm(n)}. 돌아설 시각 ${hhmm(p.turn)}이 지났습니다. 정상 전이어도 지금 내려가세요. 하산 마감까지 ${span(p.limit - n)}.`;
    return `지금 ${hhmm(n)}. 하산 마감 ${hhmm(p.limit)}이 지났습니다. 일몰은 ${hhmm(s.set)}입니다.`;
  };
  const showNow = () => { const t = remain(), box = $('now'); if (box) { box.textContent = t; box.hidden = !t; } }; // 저장된 옛 화면에는 이 줄이 없을 수 있다

  const calc = () => {
    if (!date.value || !start.value) return null;
    const [y, m, d] = date.value.split('-').map(Number);
    const s = sunTimes(y, m, d, lat, lon), st = toMin(start.value), p = plan(st, s.set);
    return { y, m, d, s, st, p, late: p.window <= 0 };
  };

  const update = () => {
    const c = calc();
    if (!c) return;
    state = c;
    const { s, st, p } = c;
    $('turn').textContent = c.late ? '없음' : hhmm(p.turn);
    $('why').textContent = c.late
      ? `${hhmm(st)}에 출발하면 하산 마감 ${hhmm(p.limit)}까지 남은 시간이 없습니다. 이날 ${name}의 일몰은 ${hhmm(s.set)}이고 하산 마감은 그 2시간 전입니다. 출발을 앞당기거나 다른 날로 잡으세요.`
      : `정상에 닿지 못했어도 ${hhmm(p.turn)}에는 돌아섭니다. 올라온 만큼 내려가도 하산 마감 ${hhmm(p.limit)}에 닿습니다. 이날 ${name}의 일몰은 ${hhmm(s.set)}이고, 산림청과 소방청은 일몰 2시간 전까지 하산하라고 합니다.`;
    const day = $('day').style;
    day.setProperty('--rise', pct(s.rise)); day.setProperty('--set', pct(s.set));
    day.setProperty('--start', pct(Math.min(st, p.limit))); day.setProperty('--limit', pct(p.limit));
    day.setProperty('--turn', pct(c.late ? p.limit : p.turn));
    $('t-start').textContent = hhmm(st); $('t-limit').textContent = hhmm(p.limit); $('t-set').textContent = hhmm(s.set);
    for (const li of document.querySelectorAll('#judge li')) {
      const v = verdict(st, s.set, +li.dataset.max, li.dataset.trip);
      li.className = v.level; li.querySelector('b').textContent = v.last; li.querySelector('.note').textContent = v.note;
    }
    for (const cell of document.querySelectorAll('.last')) cell.textContent = lastStart(s.set, +cell.dataset.min);
    showNow();
    store.set('start', start.value);
    if (!$('last')) store.set('last', JSON.stringify({ name, href: location.pathname })); // 첫 화면의 기본 산은 고른 것이 아니므로 기억하지 않는다
    history.replaceState(null, '', `?d=${date.value}&s=${start.value.replace(':', '')}`);
  };
  date.addEventListener('input', update);
  start.addEventListener('input', update);
  $('ask').addEventListener('submit', (e) => e.preventDefault());
  $('mt').addEventListener('change', (e) => { location.href = `${e.target.value}?d=${date.value}&s=${start.value.replace(':', '')}`; });
  update();
  setInterval(showNow, 30000);

  const notice = () => {
    const { m, d, st, p, s } = state;
    const wd = '일월화수목금토'[new Date(state.y, m - 1, d).getDay()];
    return `[${m}/${d}(${wd}) ${name}] ${hhmm(st)} 출발 · 돌아설 시각 ${hhmm(p.turn)}(정상 전이어도 하산 시작) · 하산 마감 ${hhmm(p.limit)} · 일몰 ${hhmm(s.set)}`;
  };
  const shareUrl = () => `${el.dataset.share}?d=${date.value}&s=${start.value.replace(':', '')}`;

  $('copy').addEventListener('click', async () => {
    if (!state || state.late) { msg.textContent = '출발 시각이 하산 마감보다 늦어 공지를 만들 수 없습니다.'; return; }
    const text = `${notice()}\n${shareUrl()}`;
    try {
      await navigator.clipboard.writeText(text);
      msg.textContent = `복사했습니다: ${notice()}`;
    } catch {
      // 클립보드를 못 쓰는 브라우저에서는 글을 골라 둔 채로 보여 준다
      msg.textContent = text;
      getSelection().selectAllChildren(msg);
    }
  });

  $('ics').addEventListener('click', () => {
    if (!state || state.late) { msg.textContent = '출발 시각이 하산 마감보다 늦어 알림을 만들 수 없습니다.'; return; }
    const { y, m, d, p, s } = state;
    const at = (min) => `${y}${pad(m)}${pad(d)}T${pad(Math.floor(min / 60))}${pad(min % 60)}00`;
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//turn-back-time//KO', 'BEGIN:VEVENT',
      `UID:${at(p.turn)}-${encodeURIComponent(name)}@turn-back-time`, `DTSTAMP:${at(0)}`,
      `DTSTART:${at(p.turn)}`, `DTEND:${at(p.limit)}`,
      `SUMMARY:돌아설 시각 — ${name}`,
      `DESCRIPTION:정상 전이어도 지금 하산을 시작합니다. 하산 마감 ${hhmm(p.limit)}\\, 일몰 ${hhmm(s.set)}. ${shareUrl()}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15M', `DESCRIPTION:15분 뒤 돌아설 시각 (${name})`, 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:돌아설 시각입니다 (${name})`, 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = `돌아설시각-${name}-${date.value}.ics`;
    a.click();
    URL.revokeObjectURL(a.href);
    msg.textContent = `달력 파일을 내려받았습니다. 열어서 저장하면 ${hhmm(p.turn - 15)}과 ${hhmm(p.turn)}에 알림이 울립니다. 전파가 없어도 울립니다.`;
  });

  // 산행 중: 화면을 켜 두고 남은 시간을 센다
  let lock = null, timer = null, buzzed = false;
  const wake = $('wake');
  const tick = () => {
    showNow();
    msg.textContent = remain() ? '화면을 켜 두었습니다. 돌아설 시각이 되면 진동으로 알립니다.' : '화면을 켜 두었습니다. 남은 시간은 산행 당일에 셉니다.';
    if (remain() && nowMin() >= state.p.turn && !buzzed) { navigator.vibrate?.([400, 200, 400, 200, 400]); buzzed = true; }
  };
  const release = () => { lock?.release().catch(() => {}); lock = null; clearInterval(timer); wake.setAttribute('aria-pressed', 'false'); wake.textContent = '산행 중 화면 켜 두기'; };
  wake.addEventListener('click', async () => {
    if (lock) { release(); msg.textContent = '화면 켜 두기를 껐습니다.'; return; }
    if (!state || state.late) { msg.textContent = '출발 시각이 하산 마감보다 늦어 셀 시간이 없습니다.'; return; }
    if (!('wakeLock' in navigator)) { msg.textContent = '이 브라우저는 화면 켜 두기를 지원하지 않습니다. 달력 알림을 받아 두세요.'; return; }
    try {
      lock = await navigator.wakeLock.request('screen');
      wake.setAttribute('aria-pressed', 'true'); wake.textContent = '화면 켜 두는 중 · 끄기';
      buzzed = false; tick(); timer = setInterval(tick, 20000);
    } catch { msg.textContent = '화면을 켜 둘 수 없습니다(절전 모드이거나 권한이 막혀 있습니다). 달력 알림을 받아 두세요.'; }
  });
  document.addEventListener('visibilitychange', async () => {
    // 화면이 꺼졌다 켜지면 잠금이 풀리므로 다시 건다
    if (lock && document.visibilityState === 'visible') {
      try { lock = await navigator.wakeLock.request('screen'); tick(); } catch { release(); }
    }
  });
}

// ---------- 첫 화면: 지난번에 본 산 ----------
const last = $('last');
if (last) {
  try {
    const l = JSON.parse(store.get('last') || 'null');
    if (l && l.href.startsWith(base) && l.name !== el?.dataset.name) {
      last.innerHTML = '이 기기에서 마지막으로 본 산은 <a></a>입니다.';
      last.firstElementChild.textContent = l.name; last.firstElementChild.href = l.href;
      last.hidden = false;
    }
  } catch { /* 저장된 값이 깨졌으면 넘어간다 */ }
}

// ---------- 산 목록: 이름으로 찾기 ----------
const find = $('find');
if (find) {
  find.addEventListener('input', () => {
    const word = find.value.trim();
    let shown = 0;
    for (const li of document.querySelectorAll('[data-find] li')) {
      li.hidden = !!word && !li.firstElementChild.textContent.includes(word);
      shown += !li.hidden;
    }
    $('nofind').hidden = shown > 0;
  });
}

// ---------- 산 목록: 내 위치에서 가까운 산 (좌표는 기기 밖으로 나가지 않는다) ----------
const near = $('near');
if (near) {
  near.addEventListener('click', () => {
    const out = $('nearmsg'), list = $('nearlist');
    if (!navigator.geolocation) { out.textContent = '이 브라우저는 위치를 알려 주지 않습니다. 이름으로 찾아 주세요.'; return; }
    out.textContent = '위치를 확인하고 있습니다.';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const km = (a) => { // 평면 근사: 한반도 안에서 순서를 정하기에는 충분하다
        const [lat, lon] = a.dataset.ll.split(',').map(Number);
        return Math.hypot((lat - coords.latitude) * 111, (lon - coords.longitude) * 111 * Math.cos(coords.latitude * Math.PI / 180));
      };
      const five = [...document.querySelectorAll('[data-find] a')].map((a) => [km(a), a]).sort((x, y) => x[0] - y[0]).slice(0, 5);
      list.replaceChildren(...five.map(([d, a]) => {
        const li = document.createElement('li'), link = a.cloneNode(true), dist = document.createElement('span');
        dist.textContent = `${d < 10 ? d.toFixed(1) : Math.round(d)}km`;
        li.append(link, ' ', dist);
        return li;
      }));
      list.hidden = false;
      out.textContent = '가까운 순서로 다섯 곳입니다. 직선거리입니다.';
    }, () => { out.textContent = '위치를 받지 못했습니다. 권한을 허용하거나 이름으로 찾아 주세요.'; }, { maximumAge: 600000, timeout: 10000 });
  });
}

// ---------- 새 측정 주 확인, 느린 응답·실패·오프라인 알리기 ----------
const seen = store.get('week');
if (seen && seen < week) say(`${weekLabel(week)} 측정이 새로 반영됐습니다. 지난번에는 ${weekLabel(seen)}까지였습니다.`);
store.set('week', week);
const staleDays = (Date.now() - Date.parse(`${week}T00:00:00+09:00`)) / 864e5;
(async () => {
  const slow = setTimeout(() => say(`새 측정 주가 있는지 확인이 늦어지고 있습니다. 받아 둔 ${weekLabel(week)} 자료로 계산합니다.`), 2500);
  try {
    const res = await fetch(`${base}version.json`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(res.status);
    const v = await res.json();
    clearTimeout(slow);
    if (v.week > week || v.version !== document.body.dataset.version) {
      say(`${v.week > week ? `새 측정 주(${weekLabel(v.week)})가 나왔습니다.` : '화면이 새로 만들어졌습니다.'} <button type="button" id="reload">새로 받기</button>`, true);
      $('reload').addEventListener('click', async () => {
        if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
        location.reload();
      });
    } else if (staleDays > 15) say(`GenRank.com의 새 측정이 2주 넘게 들어오지 않았습니다. ${weekLabel(week)} 자료로 계산합니다.`);
    else if (live.textContent.includes('늦어지고')) say('');
  } catch {
    clearTimeout(slow);
    say(navigator.onLine === false
      ? `전파가 없습니다. 저장해 둔 ${weekLabel(week)} 자료로 계산합니다. 돌아설 시각은 기기 시계만으로 계산하므로 그대로 쓸 수 있습니다.`
      : `새 측정 주가 있는지 확인하지 못했습니다(서버가 답하지 않음). 받아 둔 ${weekLabel(week)} 자료로 계산합니다.`);
  }
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register(`${base}sw.js`).catch(() => {});
