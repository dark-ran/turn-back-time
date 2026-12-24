// 바깥 자료 세 가지를 읽어 산 목록으로 합친다.
//  - 산림청 「숲나들e 숲길 100대명산 정보」(공공데이터포털 15112801): 좌표, 높이, 산행시간 등급
//  - 국립공원공단 「탐방코스 정보」(공공데이터포털 15165516): 코스별 거리, 난이도, 소요시간
//  - extra-mountains.json: 100대 명산에 없는 산의 좌표(OpenStreetMap, Wikidata)
import { readFileSync } from 'node:fs';

const dir = new URL('../data/external/', import.meta.url);

// 따옴표 안의 쉼표와 줄바꿈을 지키는 CSV 읽기
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map((h) => h.replace(/^﻿/, ''));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// "4시간30분~5시간미만" -> {min:270, max:300}, "5시간이상" -> {min:300, max:null}
export function parseGrade(s) {
  const m = /산행시간\s*:\s*(.*?)\s*산높이/.exec(s);
  if (!m || m[1] === '-') return null;
  const t = (x) => { const h = /(\d+)시간/.exec(x), mm = /(\d+)분/.exec(x); return (h ? +h[1] * 60 : 0) + (mm ? +mm[1] : 0); };
  const [a, b] = m[1].split('~');
  return { text: m[1].replace(/시간(?=\d)/g, '시간 ').replace('~', ' ~ ').replace(/(미만|이상)/, ' $1'), min: t(a), max: b ? t(b) : null };
}

export function loadMountains() {
  const extra = JSON.parse(readFileSync(new URL('extra-mountains.json', dir), 'utf8'));
  const list = parseCsv(readFileSync(new URL('forest-100-mountains.csv', dir), 'utf8')).map((r) => ({
    // 100대 명산의 '남산'은 경주 남산이다. AI 답의 남산은 서울 남산이라 이름을 나눈다.
    name: r['명산_이름'] === '남산' ? '남산(경주)' : r['명산_이름'],
    where: r['명산_소재지'], height: +r['명산_높이'], lat: +r['Y좌표'], lon: +r['X좌표'],
    grade: parseGrade(r['난이도']), src: 'forest100',
  }));
  for (const m of extra.mountains) list.push({ ...m, grade: null });
  const courses = parseCsv(readFileSync(new URL('knps-courses.csv', dir), 'utf8'))
    .filter((r) => r['소요시간(분)'] && r['거리유형'].startsWith('탐방로'))
    .map((r) => ({
      park: r['공원명'], name: r['코스명'], level: r['난이도'], km: +r['거리(킬로미터)'], min: +r['소요시간(분)'],
      route: [r['출발지'], ...r['경유지'].split('>').map((s) => s.trim()), r['도착지']].filter(Boolean).join(' → '),
    }));
  for (const m of list) {
    // 공원 이름이 산 이름과 같거나(북한산), 코스 이름에 산 이름이 든 것(오대산 공원의 계방산1코스)
    m.courses = courses.filter((c) => c.park === m.name || c.name.includes(m.name));
    m.slug = m.name.replace(/[()]/g, '');
  }
  // 글에서 찾을 이름: 괄호 붙은 이름(백운산(광양))은 글만으로 가릴 수 없어 찾지 않는다
  const keys = {};
  for (const m of list) if (!m.name.includes('(') && !extra.skip.includes(m.name)) keys[m.name] = m.name;
  for (const [a, to] of Object.entries(extra.aliases)) keys[a] = to;
  const names = Object.keys(keys).sort((a, b) => b.length - a.length);
  return { list, keys, names };
}
