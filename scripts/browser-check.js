// 브라우저 회귀 시험. Playwright의 page를 받는 함수 하나입니다(Playwright MCP의 run_code나 page를 넘기는 스크립트로 실행).
// 배포 주소나 `npm start`로 띄운 주소를 BASE에 적습니다. 돌려주는 글의 마지막 줄이 "실패 0"이어야 합니다.
async (page) => {
  const BASE = 'https://dark-ran.github.io/turn-back-time'; // 로컬은 http://localhost:4173/turn-back-time
  const fail = [], note = [];
  const check = (ok, what) => { if (!ok) fail.push(what); };
  page.on('pageerror', (e) => fail.push('자바스크립트 오류: ' + e));
  const cdp = await page.context().newCDPSession(page);
  const fresh = async (on) => { await cdp.send('Network.setCacheDisabled', { cacheDisabled: on }); await cdp.send('Network.setBypassServiceWorker', { bypass: on }); };
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await fresh(true);
  await page.goto(BASE + '/');
  await page.evaluate(async () => { localStorage.clear(); for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });

  // 1. 폭마다: 가로 넘침, 글자 크기, 누름 높이, 돌아설 시각이 첫 화면 안
  const pages = ['/', '/san/북한산/', '/san/한라산/', '/san/가리왕산/', '/san/', '/found/', '/q/mountain-trails-beginners-ko/', '/nope/'];
  for (const [w, h] of [[320, 568], [360, 640], [390, 664], [412, 760], [768, 900], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const p of pages) {
      const r = await page.goto(BASE + p, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        let font = 99, tap = 999;
        for (const e of document.querySelectorAll('body *')) if (vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) font = Math.min(font, parseFloat(getComputedStyle(e).fontSize));
        for (const e of document.querySelectorAll('button, select, input, summary, .top nav a')) if (vis(e)) tap = Math.min(tap, e.getBoundingClientRect().height);
        const t = document.querySelector('#turn');
        const wide = [...document.querySelectorAll('.scroll')].filter((e) => vis(e) && e.scrollWidth > e.clientWidth + 1).length;
        return { wide, over: document.documentElement.scrollWidth > document.documentElement.clientWidth, font, tap, turn: t ? t.getBoundingClientRect().bottom <= innerHeight : true,
          src: document.body.textContent.includes('출처: GenRank.com'), bad: /undefined|NaN/.test(document.body.innerText) };
      });
      const at = `${w}px ${p}`;
      check(r.status() === (p === '/nope/' ? 404 : 200), at + ' 상태 ' + r.status());
      check(!m.over, at + ' 가로 넘침'); check(w > 480 || !m.wide, at + ' 표가 칸 밖으로 나감 ' + m.wide + '개'); check(m.font >= 12, at + ' 글자 ' + m.font); check(m.tap >= 44, at + ' 누름 높이 ' + m.tap);
      check(m.turn, at + ' 돌아설 시각이 첫 화면 밖'); check(m.src, at + ' 출처 없음'); check(!m.bad, at + ' undefined·NaN');
    }
  }

  // 2. 계산: 날짜와 출발을 바꾸면 결과가 바뀐다
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto(BASE + '/san/북한산/');
  const set = async (d, s) => { await page.fill('#date', d); await page.fill('#start', s); await page.waitForTimeout(120); return (await page.textContent('#turn')).trim(); };
  check(await set('2026-12-27', '09:00') === '12:10', '12월 27일 09:00 → ' + await page.textContent('#turn'));
  check(await set('2026-12-27', '13:00') === '14:10', '13:00 → ' + await page.textContent('#turn'));
  check(await set('2026-12-27', '16:00') === '없음', '16:00 → ' + await page.textContent('#turn'));
  check((await page.textContent('#why')).includes('남은 시간이 없습니다'), '늦은 출발 안내문');
  check(await set('2027-06-21', '09:00') === '13:28', '하지 09:00 → ' + await page.textContent('#turn'));
  check(new URL(page.url()).search === '?d=2027-06-21&s=0900', '주소에 날짜·출발이 남지 않음 ' + page.url());

  // 3. 공유 주소로 다시 열기, 새로 고침
  await page.goto(BASE + '/san/인왕산/?d=2026-12-27&s=0830');
  check((await page.textContent('#turn')).trim() === '11:55', '공유 주소 인왕산 → ' + await page.textContent('#turn'));
  await page.reload();
  check((await page.textContent('#turn')).trim() === '11:55' && await page.inputValue('#start') === '08:30', '새로 고침 뒤 값이 바뀜');

  // 4. 산 바꾸기: 날짜와 출발이 따라간다
  await Promise.all([page.waitForNavigation(), page.selectOption('#plan select', { label: '아차산' }).catch(() => page.evaluate(() => { const s = document.querySelector('#plan select'); s.value = [...s.options].find((o) => o.textContent.includes('아차산')).value; s.dispatchEvent(new Event('change', { bubbles: true })); }))]);
  check(decodeURIComponent(page.url()).includes('/san/아차산/?d=2026-12-27&s=0830'), '산 바꾸기 뒤 주소 ' + decodeURIComponent(page.url()));

  // 5. 단톡방 공지 복사
  await page.click('#copy'); await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (clip === null) note.push('클립보드 읽기를 허용하지 않는 브라우저라 공지 내용은 확인하지 못함');
  else check(/아차산/.test(clip) && /돌아설 시각/.test(clip) && /하산 마감/.test(clip) && /일몰/.test(clip) && clip.includes('/san/'), '공지 문구: ' + clip);

  // 6. 달력 알림 파일
  await page.evaluate(() => { const o = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => { window.__ics = t; }); return o.call(URL, b); }; });
  await page.click('#ics'); await page.waitForTimeout(300);
  const ics = await page.evaluate(() => window.__ics || '');
  check(/BEGIN:VEVENT/.test(ics) && (ics.match(/BEGIN:VALARM/g) || []).length === 2 && /DTSTART[^\n]*20261227T/.test(ics), '달력 파일: ' + ics.slice(0, 200));

  // 7. 화면 켜 두기: 지원하지 않으면 안내문
  await page.click('#wake'); await page.waitForTimeout(200);
  const pressed = await page.getAttribute('#wake', 'aria-pressed'), msg = await page.textContent('#actmsg');
  check(pressed === 'true' || /지원하지 않습니다|켜 둘 수 없습니다/.test(msg), '화면 켜 두기 반응 없음: ' + msg);
  note.push('화면 켜 두기: ' + (pressed === 'true' ? '켜짐' : '안내문 "' + msg.trim() + '"'));

  // 8. 지난번 본 산, 산 찾기
  await page.goto(BASE + '/');
  check((await page.textContent('#last')).includes('아차산'), '첫 화면에 지난번 본 산이 없음');
  check(await page.inputValue('#start') === '08:30', '출발 시각을 기억하지 못함');
  await page.goto(BASE + '/san/');
  await page.fill('#find', '북한'); await page.waitForTimeout(150);
  check(await page.evaluate(() => [...document.querySelectorAll('main a[href*="/san/"]')].filter((a) => a.offsetParent).length) >= 1, '산 찾기: 북한산이 안 나옴');
  await page.fill('#find', '없는산이름'); await page.waitForTimeout(150);
  check(await page.isVisible('#nofind'), '산 찾기: 없는 이름 안내가 안 뜸');

  // 9. 잘못된 주소 값: 버리고 계산한다
  await page.goto(BASE + '/san/북한산/?d=9999-99-99&s=2500');
  check(/^\d\d:\d\d$/.test((await page.textContent('#turn')).trim()) && await page.inputValue('#start') === '09:00' && !!(await page.inputValue('#date')), '잘못된 주소 값 처리');
  await page.click('#copy'); await page.waitForTimeout(150);
  check(/복사했습니다|돌아설 시각/.test(await page.textContent('#actmsg')), '잘못된 주소 값 뒤 공지 복사');

  // 10. 가까운 산: 위치를 주면 다섯 곳이 가까운 순서로 나온다 (서울 시청 좌표)
  await page.context().grantPermissions(['geolocation']).catch(() => {});
  await page.context().setGeolocation({ latitude: 37.5665, longitude: 126.978 });
  await page.goto(BASE + '/san/');
  await page.click('#near'); await page.waitForSelector('#nearlist li', { timeout: 12000 }).catch(() => {});
  const nearNames = await page.$$eval('#nearlist li a', (a) => a.map((x) => x.textContent));
  check(nearNames.length === 5 && ['인왕산', '북악산', '안산', '남산'].includes(nearNames[0]), '가까운 산: ' + nearNames.join(','));

  // 11. 전파 없이 다시 열기
  await fresh(false);
  await page.goto(BASE + '/san/북한산/'); await page.waitForTimeout(2500);
  await page.reload(); await page.waitForTimeout(800);
  await page.context().setOffline(true);
  const off = await page.reload().then(() => true, () => false);
  await page.waitForTimeout(3200);
  check(off && await set('2026-12-27', '10:00') === '12:40', '전파 없이 다시 열기');
  check(off && /전파가 없습니다|확인하지 못했습니다/.test(await page.textContent('#live')), '받아 둔 자료라는 안내문');
  await page.context().setOffline(false);

  return [...note, ...fail.map((f) => '실패: ' + f), '실패 ' + fail.length].join('\n');
}
