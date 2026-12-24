// data/genrank.json(GenRank.com API 응답에서 뽑아 저장한 것)과 바깥 자료로 정적 사이트를 dist/에 만든다.
// 모든 화면 내용이 첫 HTML에 들어 있고, 브라우저 쪽 코드는 날짜·출발 시각을 바꿀 때만 다시 계산한다.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { loadMountains } from '../src/mountains.mjs';
import { sunTimes, hhmm, span } from '../src/sun.mjs';
import { plan, verdict, range, lastStart, MARGIN } from '../src/plan.mjs';

const root = new URL('../', import.meta.url);
const SITE = (process.env.SITE_URL || 'https://dark-ran.github.io').replace(/\/$/, '');
const BASE = process.env.BASE_PATH || '/turn-back-time/';
const REPO = 'https://github.com/dark-ran/turn-back-time';
const GR = 'https://www.genrank.com/ko-kr';
const read = (p) => readFileSync(new URL(p, root), 'utf8');

const data = JSON.parse(read('data/genrank.json'));
const status = existsSync(new URL('data/status.json', root)) ? JSON.parse(read('data/status.json')) : { ok: true };
const { list: mountains } = loadMountains();

// ---------- 날짜·글자 ----------
const kst = new Date(Date.now() + 9 * 36e5);
const today = { y: kst.getUTCFullYear(), m: kst.getUTCMonth() + 1, d: kst.getUTCDate() };
const iso = ({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const START = 9 * 60;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const weekLabel = (w) => `${+w.slice(5, 7)}월 ${+w.slice(8, 10)}일 주`;
const weekFull = (w) => `${w.slice(0, 4)}년 ${weekLabel(w)}`;
const url = (path = '') => BASE + path.split('/').map(encodeURIComponent).join('/');
const abs = (path = '') => SITE + url(path);
const SERVICE = [
  ['openai/', 'ChatGPT'], ['anthropic/', 'Claude'], ['google/', 'Gemini'],
  ['serpapi/naver-ai-overview', '네이버 AI 브리핑'], ['serpapi/naver-ai-mode', '네이버 AI탭'],
  ['serpapi/google-ai-overview', '구글 AI 개요'], ['serpapi/google-ai-mode', '구글 AI 모드'], ['serpapi/bing-copilot', 'Copilot'],
];
const service = (id) => (SERVICE.find(([p]) => id.startsWith(p)) || [0, data.models[id] || id])[1];

// ---------- 집계 ----------
const ok = data.answers.filter((a) => a.ok);
const firstWeek = data.weeks[0], lastWeek = data.latest_week;
const period = `${weekFull(firstWeek)} ~ ${weekLabel(lastWeek)}, ${data.weeks.length}주`;
const hasDusk = (a) => a.dusk.some((k) => k.type === 'sunset' || k.type === 'descent');
const qStat = (rows) => ({
  n: rows.length, timed: rows.filter((a) => a.timed).length, dusk: rows.filter(hasDusk).length,
  gate: rows.filter((a) => a.dusk.some((k) => k.type === 'gate')).length,
});
const total = qStat(ok);
const questions = data.questions.map((q) => ({ ...q, rows: ok.filter((a) => a.q === q.slug), ...qStat(ok.filter((a) => a.q === q.slug)) }));
const qText = Object.fromEntries(data.questions.map((q) => [q.slug, q.text]));
const allClaims = ok.flatMap((a) => a.claims.map((c) => ({ ...c, model: a.model, week: a.week, q: a.q })));
const rankOf = Object.fromEntries(data.ranking.rows.map((r) => [r.name, r.rank]));

for (const m of mountains) {
  m.claims = allClaims.filter((c) => c.mountain === m.name).sort((a, b) => b.week.localeCompare(a.week) || b.max - a.max);
  m.entity = data.entities[m.name];
  m.rank = rankOf[m.name];
  // 같은 시간을 적은 답끼리 묶는다
  const groups = new Map();
  for (const c of m.claims) {
    const k = `${c.trip}|${c.min}|${c.max}`;
    const g = groups.get(k) || groups.set(k, { ...c, n: 0, services: new Set() }).get(k);
    g.n++; g.services.add(service(c.model));
  }
  m.groups = [...groups.values()].sort((a, b) => b.n - a.n || b.max - a.max);
  const totals = m.claims.map((c) => (c.trip === '편도' ? c.max * 2 : c.max));
  m.aiMin = m.claims.length ? Math.min(...m.claims.map((c) => c.min)) : null;
  m.aiMax = m.claims.length ? Math.max(...m.claims.map((c) => c.max)) : null;
  // 계획에 쓸 시간: 산림청 산행시간(범위면 긴 쪽)이 있으면 그것, 없으면 AI가 말한 가장 긴 시간
  m.planMin = m.grade ? (m.grade.max || m.grade.min) : (totals.length ? Math.max(...totals) : null);
  m.planFrom = m.grade ? '산림청 산행시간' : (totals.length ? 'AI가 말한 가장 긴 시간' : null);
}
const withClaims = mountains.filter((m) => m.claims.length).sort((a, b) => b.claims.length - a.claims.length);
const others = mountains.filter((m) => !m.claims.length).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
const graded = allClaims.filter((c) => mountains.find((m) => m.name === c.mountain)?.grade);
const shorter = graded.filter((c) => (c.trip === '편도' ? c.max * 2 : c.max) < mountains.find((m) => m.name === c.mountain).grade.min);
const tripSaid = allClaims.filter((c) => c.trip).length;
// 첫 화면의 산: 최신 주에 소요시간이 가장 많이 나온 산
const latestCount = (m) => m.claims.filter((c) => c.week === lastWeek).length;
const hero = [...withClaims].sort((a, b) => latestCount(b) - latestCount(a) || b.claims.length - a.claims.length)[0];
const most = withClaims.slice(0, 3); // 소요시간이 가장 자주 나온 세 산

// ---------- 화면 조각 ----------
const sun = (m, day = today) => sunTimes(day.y, day.m, day.d, m.lat, m.lon);
const DAY0 = 5 * 60, DAY1 = 20 * 60; // 하루 선이 그리는 범위 05:00~20:00
const pct = (min) => Math.max(0, Math.min(100, ((min - DAY0) / (DAY1 - DAY0)) * 100)).toFixed(2);

function dayline(m, start = START) {
  const s = sun(m), p = plan(start, s.set);
  const hours = [6, 9, 12, 15, 18].map((h) => `<i style="left:${pct(h * 60)}%">${h}시</i>`).join('');
  return `<figure class="day" id="day" style="--rise:${pct(s.rise)};--set:${pct(s.set)};--start:${pct(start)};--turn:${pct(p.turn)};--limit:${pct(p.limit)}">
  <div class="sky" role="img" aria-label="하루 선. 출발부터 하산 마감까지를 산 모양으로 그렸고 꼭대기가 돌아설 시각입니다.">
    <span class="night n1"></span><span class="night n2"></span><span class="margin"></span><span class="ridge"></span><span class="peak"></span>
  </div>
  <div class="hours" aria-hidden="true">${hours}</div>
  <dl class="times">
    <div><dt><i class="k k-start"></i>출발</dt><dd id="t-start">${hhmm(start)}</dd></div>
    <div><dt><i class="k k-limit"></i>하산 마감</dt><dd id="t-limit">${hhmm(p.limit)}</dd></div>
    <div><dt><i class="k k-set"></i>일몰</dt><dd id="t-set">${hhmm(s.set)}</dd></div>
  </dl>
  <figcaption>검은 산의 꼭대기가 돌아설 시각입니다. 빗금 친 두 시간은 하산 마감부터 일몰까지로, 안전수칙대로라면 이미 내려와 있어야 하는 시간입니다. 양 끝의 검은 칸은 해가 없는 시간입니다. 날씨, 눈, 체력, 입산 통제는 계산에 넣지 않았습니다.</figcaption>
</figure>`;
}

function judgeRows(m, start = START) {
  const set = sun(m).set;
  const rows = m.groups.map((g) => {
    const v = verdict(start, set, g.max, g.trip);
    const svc = [...g.services];
    return `<li class="${v.level}" data-max="${g.max}" data-trip="${g.trip}">
  <span class="said"><strong>${g.trip ? g.trip + ' ' : ''}${range(g.min, g.max)}</strong></span>
  <span class="who">${esc(svc.slice(0, 3).join(', '))}${svc.length > 3 ? ` 외 ${svc.length - 3}곳` : ''} · ${g.n}번</span>
  <span class="by"><small>출발 마감</small><b>${v.last}</b><small class="note">${v.note}</small></span>
</li>`;
  });
  const SHOW = 5;
  return `<ol class="judge">\n${rows.slice(0, SHOW).join('\n')}\n</ol>`
    + (rows.length > SHOW ? `\n<details class="more"><summary>다르게 나온 시간 ${rows.length - SHOW}가지 더 보기</summary><ol class="judge">\n${rows.slice(SHOW).join('\n')}\n</ol></details>` : '');
}

// 답 바로 아래 한 문장: AI가 말한 시간(GenRank.com)과 산림청 산행시간으로 낸 출발 마감
function gap(m) {
  const set = sun(m).set;
  const last = (min) => `<strong class="last" data-min="${min}">${lastStart(set, min)}</strong>`;
  const g = m.grade && (m.grade.max || m.grade.min);
  if (!m.claims.length) {
    return g ? `<p class="gap">AI 답변에는 ${esc(m.name)}의 소요시간이 없습니다. 산림청 산행시간 ${esc(m.grade.text)}으로 잡으면 출발 마감은 ${last(g)}입니다.</p>` : '';
  }
  const short = Math.min(...m.claims.map((c) => (c.trip === '편도' ? c.min * 2 : c.min)));
  const long = Math.max(...m.claims.map((c) => (c.trip === '편도' ? c.max * 2 : c.max)));
  const head = `AI 답변에 나온 ${esc(m.name)} 소요시간 <a href="#h-ai">${m.claims.length}개</a>`;
  if (g) return `<p class="gap">${head} 가운데 가장 짧은 ${span(short)}을 믿으면 출발 마감은 ${last(short)}, 산림청 산행시간 ${esc(m.grade.text)}으로 잡으면 ${last(g)}입니다.</p>`;
  if (short === long) return `<p class="gap">${head}는 모두 ${span(short)}입니다. 그대로 걸으려면 출발 마감은 ${last(short)}입니다.</p>`;
  return `<p class="gap">${head} 가운데 가장 짧은 ${span(short)}을 믿으면 출발 마감은 ${last(short)}, 가장 긴 ${span(long)}으로 잡으면 ${last(long)}입니다. 어느 코스인지 모르면 긴 쪽으로 잡으세요.</p>`;
}

// 근거 문장. 여러 답변에 똑같이 나온 문장은 한 번만 보여 주고 몇 번인지 적는다.
const tidy = (t) => t.replace(/\s*\[\d+\]/g, '').trim();
function quoteRows(list) {
  const seen = new Map();
  for (const c of list) {
    const k = tidy(c.quote), g = seen.get(k) || seen.set(k, { ...c, n: 0, services: new Set() }).get(k);
    g.n++; g.services.add(service(c.model));
  }
  return [...seen].map(([text, c]) => `<li><q>${esc(text)}</q>
  <span class="src">${esc([...c.services].join(', '))}${c.n > 1 ? ` · 같은 문장 ${c.n}번` : ''} · ${weekLabel(c.week)} 측정 · <a href="${GR}/q/${c.q}">「${esc(qText[c.q])}」 GenRank.com 질문 페이지</a></span></li>`).join('\n');
}
const uniq = (list) => new Set(list.map((c) => tidy(c.quote))).size;

function monthTable(m) {
  const rows = [];
  for (let mo = 1; mo <= 12; mo++) {
    const s = sunTimes(today.y, mo, 15, m.lat, m.lon);
    rows.push(`<tr${mo === today.m ? ' class="now"' : ''}><th scope="row">${mo}월</th><td>${hhmm(s.set)}</td><td>${hhmm(s.set - MARGIN)}</td><td>${hhmm(plan(START, s.set).turn)}</td>${m.planMin ? `<td>${hhmm(s.set - MARGIN - m.planMin)}</td>` : ''}</tr>`);
  }
  return `<div class="scroll"><table class="months"><caption>${esc(m.name)}의 달마다 15일 기준 시각. 일몰은 평지 기준 계산값입니다.</caption>
<thead><tr><th scope="col">달</th><th scope="col">일몰</th><th scope="col">하산 마감</th><th scope="col">09:00 출발의 돌아설 시각</th>${m.planMin ? `<th scope="col">${span(m.planMin)} 산행의 출발 마감</th>` : ''}</tr></thead>
<tbody>${rows.join('')}</tbody></table></div>`;
}

function official(m) {
  const set = sun(m).set, parts = [];
  if (m.grade) {
    parts.push(`<p>산림청은 ${esc(m.name)}의 산행시간을 <strong>${esc(m.grade.text)}</strong>으로 분류합니다. 그 시간대로 걸으려면 오늘은 늦어도 <strong class="last" data-min="${m.grade.max || m.grade.min}">${lastStart(set, m.grade.max || m.grade.min)}</strong>에 출발해야 합니다. <span class="src">산림청 「숲나들e 숲길 100대명산 정보」(2025-04-21 파일)</span></p>`);
  }
  if (m.courses.length) {
    parts.push(`<div class="scroll"><table class="courses trail"><caption>국립공원공단이 밝힌 ${esc(m.name)} 탐방코스. 소요시간은 공단이 밝힌 값 그대로이고, 편도인지 왕복인지는 경로를 보고 판단해야 합니다. 출발 마감은 고른 날짜의 하산 마감에서 소요시간을 뺀 시각입니다.</caption>
<thead><tr><th scope="col">코스</th><th scope="col">거리</th><th scope="col">난이도</th><th scope="col">소요시간</th><th scope="col">출발 마감</th></tr></thead><tbody>
${m.courses.map((c) => `<tr><th scope="row">${esc(c.name)}${c.route ? `<small>${esc(c.route)}</small>` : ''}</th><td>${c.km}km</td><td>${esc(c.level || '-')}</td><td>${span(c.min)}</td><td class="last" data-min="${c.min}">${lastStart(set, c.min)}</td></tr>`).join('\n')}
</tbody></table></div><p class="src">국립공원공단 「탐방코스 정보」(2026-09-15 기준)</p>`);
  }
  return parts.join('\n') || `<p class="empty">산림청 100대 명산 자료와 국립공원공단 탐방코스 자료에 ${esc(m.name)}의 산행시간이 없습니다.${m.claims.length ? ' 위 출발 마감은 AI가 말한 시간만으로 계산했습니다.' : ' 돌아설 시각과 하산 마감은 일몰만으로 계산하므로 그대로 쓸 수 있습니다.'}</p>`;
}

// 입산·하산 시각이 따로 정해진 산: 계산보다 공원 안내가 먼저다
function park(m) {
  if (m.name === '한라산') return `<p class="park">한라산은 탐방로마다 입산 마감과 정상 하산 시각이 따로 정해져 있고, 위 시각보다 이를 수 있습니다. <a href="https://jeju.go.kr/hallasan/index.htm">한라산국립공원 안내</a>를 먼저 확인하세요.</p>`;
  if (m.courses.length) return `<p class="park">${esc(m.name)}은 국립공원이라 계절마다 입산 시간이 정해져 있습니다. <a href="https://www.knps.or.kr">국립공원공단 안내</a>가 이 계산보다 먼저입니다.</p>`;
  return '';
}

const picker = (current) => `<select id="mt" name="mt" aria-label="산 고르기">
<optgroup label="AI가 소요시간을 알려 준 산">${withClaims.map((m) => `<option value="${url(`san/${m.slug}/`)}"${m === current ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>
<optgroup label="그 밖의 100대 명산">${others.map((m) => `<option value="${url(`san/${m.slug}/`)}"${m === current ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>
</select>`;

// 산 하나의 계산기 + 근거. 첫 화면과 산 화면이 같이 쓴다.
function tool(m, { h1, intro, brief = false }) {
  const s = sun(m), p = plan(START, s.set);
  const ai = m.claims.length
    ? `<section class="block" aria-labelledby="h-ai">
<h2 id="h-ai">AI가 말한 ${esc(m.name)} 소요시간대로 걸으면</h2>
<p class="lede">${period} 동안 AI 답변에 ${esc(m.name)}의 소요시간이 ${m.claims.length}개 나왔고, ${m.aiMin === m.aiMax ? `모두 ${span(m.aiMax)}입니다` : `짧게는 ${span(m.aiMin)}, 길게는 ${span(m.aiMax)}입니다`}. ${m.claims.filter((c) => c.trip).length === m.claims.length ? '모두 편도인지 왕복인지 밝혔습니다.' : `편도인지 왕복인지 밝힌 것은 ${m.claims.filter((c) => c.trip).length}개입니다.`} 편도라고 밝힌 시간은 왕복으로 두 배 했고, 밝히지 않은 시간은 그대로 왕복으로 봤습니다. 아래 시각은 그 시간을 믿을 때 늦어도 출발해야 하는 시각입니다.</p>
<div id="judge">
${judgeRows(m)}
</div>
<p class="src">출처: GenRank.com${m.entity ? ` · <a href="${GR}/e/${encodeURIComponent(m.entity)}">${esc(m.name)} 페이지</a>` : ''} · <a href="${GR}/c/${data.category.key}">${esc(data.category.name)} 카테고리</a> · 측정 주 ${weekLabel(firstWeek)} ~ ${weekLabel(lastWeek)}</p>
<details class="quotes"><summary>답변에서 고른 문장 ${uniq(m.claims)}개 전부 보기</summary><ul>
${quoteRows(m.claims)}
</ul></details>
</section>`
    : `<section class="block" aria-labelledby="h-ai">
<h2 id="h-ai">AI 답변에는 ${esc(m.name)}의 소요시간이 없습니다</h2>
<p class="empty">${period} 동안 GenRank.com이 잰 산 질문 ${data.questions.length}개의 답변 ${total.n}편 가운데 ${esc(m.name)}의 소요시간을 알려 준 문장을 찾지 못했습니다. 돌아설 시각과 하산 마감은 산행시간과 상관없이 위에서 그대로 쓸 수 있습니다.</p>
<p class="src">출처: GenRank.com · <a href="${GR}/c/${data.category.key}">${esc(data.category.name)} 카테고리</a> · 측정 주 ${weekLabel(firstWeek)} ~ ${weekLabel(lastWeek)}</p>
</section>`;
  return `<section class="plan" id="plan" data-name="${esc(m.name)}" data-lat="${m.lat}" data-lon="${m.lon}" data-share="${abs(`san/${m.slug}/`)}">
${h1}
<p class="turn"><span>돌아설 시각</span><output id="turn" for="date start">${hhmm(p.turn)}</output></p>
${gap(m)}
<form class="ask" id="ask" action="${url(`san/${m.slug}/`)}">
  <label>산 ${picker(m)}</label>
  <label>날짜 <input type="date" id="date" name="d" value="${iso(today)}" required></label>
  <label>출발 <input type="time" id="start" name="s" value="${hhmm(START)}" step="300" required></label>
</form>
<p class="now" id="now" role="status" hidden></p>
${park(m)}
${intro}
<p class="why" id="why" aria-live="polite">정상에 닿지 못했어도 ${hhmm(p.turn)}에는 돌아섭니다. 올라온 만큼 내려가도 하산 마감 ${hhmm(p.limit)}에 닿습니다. 이날 ${esc(m.name)}의 일몰은 ${hhmm(s.set)}이고, 산림청과 소방청은 일몰 2시간 전까지 하산하라고 합니다.</p>
${dayline(m)}
<div class="acts">
  <button type="button" id="copy">단톡방 공지 복사</button>
  <button type="button" id="ics">달력에 알림 넣기</button>
  <button type="button" id="wake" aria-pressed="false">산행 중 화면 켜 두기</button>
  <p class="actmsg" id="actmsg" role="status"></p>
</div>
</section>
${ai}
${brief ? `<p class="more-link"><a href="${url(`san/${m.slug}/`)}">${esc(m.name)}의 코스별 산행시간과 달마다의 하산 마감 보기</a></p>` : `<section class="block" aria-labelledby="h-off">
<h2 id="h-off">공공기관이 밝힌 ${esc(m.name)} 산행시간</h2>
${official(m)}
</section>
<section class="block" aria-labelledby="h-mon">
<h2 id="h-mon">달마다 달라지는 ${esc(m.name)} 하산 마감</h2>
${monthTable(m)}
</section>`}`;
}

const beginner = questions.find((q) => q.slug === 'mountain-trails-beginners-ko') || total;
const facts = () => `<ul class="facts">
<li><strong>소요시간은 알려 주고, 해 지는 때는 거의 말하지 않습니다.</strong> 산 질문 ${data.questions.length}개의 답변 ${total.n}편 가운데 소요시간을 알려 준 답은 ${total.timed}편, 해 지는 때나 하산 시각을 말한 답은 ${total.dusk}편입니다. 초보자 코스를 물은 질문의 답 ${beginner.n}편에서는 ${beginner.timed}편이 소요시간을 알려 주었고, 해 지는 때를 말한 답은 ${beginner.dusk}편입니다.</li>
<li><strong>같은 산인데 시간이 몇 배씩 다릅니다.</strong> 소요시간이 가장 자주 나온 세 산을 보면 ${most.map((m) => `${esc(m.name)}은 ${span(m.aiMin)}에서 ${span(m.aiMax)}까지`).join(', ')} 나왔습니다. 산 이름과 함께 나온 소요시간 ${allClaims.length}개 가운데 편도인지 왕복인지 밝힌 것은 ${tripSaid}개입니다.</li>
<li><strong>산림청 산행시간보다 짧은 것이 더 많습니다.</strong> 산림청이 산행시간을 분류한 산에 나온 소요시간 ${graded.length}개 가운데 ${shorter.length}개가 그 분류의 가장 짧은 값보다 짧습니다. 짧은 코스의 시간일 수 있습니다. 어느 코스인지 모르면 긴 쪽으로 계획하세요.</li>
</ul>`;

// ---------- 화면 틀 ----------
const banner = status.ok ? '' : `<p class="notice warn" role="status">이번 갱신에서 GenRank.com API가 답하지 않아(${esc(status.error || '사유 모름')}) ${weekLabel(lastWeek)}까지 받아 둔 자료를 보여 줍니다.</p>`;

function page({ path, title, desc, og, body, cls = '' }) {
  const ogPath = `og/${og}.png`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${abs(path)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="돌아설 시각">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${abs(path)}">
<meta property="og:image" content="${abs(ogPath)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
<link rel="manifest" href="${url('manifest.webmanifest')}">
<link rel="icon" href="${url('icon.svg')}" type="image/svg+xml">
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="${url('style.css')}?v=${VERSION}">
<script type="module" src="${url('js/app.js')}?v=${VERSION}"></script>
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: desc, url: abs(path), inLanguage: 'ko', dateModified: lastWeek, isPartOf: { '@type': 'WebSite', name: '돌아설 시각', url: abs('') }, isBasedOn: { '@type': 'Dataset', name: `GenRank.com ${data.category.name} 카테고리 AI 답변`, url: `${GR}/c/${data.category.key}` } }).replace(/</g, '\\u003c')}</script>
</head>
<body class="${cls}" data-base="${BASE}" data-week="${lastWeek}" data-version="${VERSION}">
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="top">
  <a class="mark" href="${url()}"><svg viewBox="0 0 28 16" aria-hidden="true"><path d="M1 15 L11 2 L20 15" /><path d="M20 15h7" class="dusk"/></svg>돌아설 시각</a>
  <nav aria-label="주요 화면"><a href="${url('san/')}">산 고르기</a><a href="${url('found/')}">찾은 사실</a></nav>
</header>
${banner}<p class="notice" id="live" role="status" hidden></p>
<main id="main">
${body}
</main>
<footer class="foot">
  <p><strong>출처: GenRank.com</strong> · <a href="${GR}/c/${data.category.key}">${esc(data.category.name)} 카테고리</a>의 질문 ${data.questions.length}개에 AI 서비스들이 한 답변 ${total.n}편(${period} 측정)을 GenRank.com API로 받아 썼습니다. 소요시간과 해 지는 때를 센 숫자는 이 서비스가 그 답변에서 규칙으로 센 값입니다. GenRank.com 순위는 AI가 얼마나 자주 부르는지를 센 것이고 산의 좋고 나쁨을 뜻하지 않습니다.</p>
  <p>바깥 자료: 산림청 「숲나들e 숲길 100대명산 정보」, 국립공원공단 「탐방코스 정보」(공공데이터포털), 산림청·소방청 산행 안전수칙(정책브리핑), 좌표 일부 © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap 기여자</a>·Wikidata. 일몰은 NOAA 계산식으로 낸 평지 기준 값이라 능선 그늘이나 골짜기에서는 더 일찍 어두워집니다. 날씨, 눈, 체력, 입산 통제는 계산에 넣지 않았으므로 이 시각을 지킨다고 안전이 보장되지는 않습니다. 입산 통제 시각은 국립공원공단과 한라산국립공원 안내가 먼저입니다.</p>
  <p><a href="${REPO}">GitHub 저장소</a> · <a href="${url('found/')}">세는 규칙과 고른 문장</a> · 글꼴 <a href="${url('licenses/Pretendard-OFL.txt')}">Pretendard</a>, <a href="${url('licenses/Barlow-OFL.txt')}">Barlow Condensed</a>(SIL OFL 1.1)</p>
</footer>
</body>
</html>
`;
}

// ---------- 화면들 ----------
const pages = [];
const ogs = [];

// 첫 화면
{
  const s = sun(hero), p = plan(START, s.set);
  pages.push({
    path: '', og: 'index', cls: 'home',
    title: '돌아설 시각 — AI가 추천한 산, 해 지기 전에 내려오려면 몇 시에 돌아서야 하나',
    desc: `산과 출발 시각을 고르면 일몰 2시간 전 하산 마감과 돌아설 시각을 알려 줍니다. AI 답변 ${total.n}편 중 해 지는 때를 말한 답은 ${total.dusk}편뿐이었습니다. 출처: GenRank.com`,
    body: `${tool(hero, { brief: true, h1: `<h1>AI가 추천한 산, <span class="nb">해 지기 전에</span> 내려오려면 <span class="nb">몇 시에 돌아서야 할까요</span></h1>`, intro: `<p class="prev" id="last" hidden></p>
<p class="intro">GenRank.com이 ${data.weeks.length}주 동안 잰 AI 답변 ${total.n}편 가운데 <a href="${url('found/')}">소요시간을 알려 준 답은 ${total.timed}편, 해 지는 때를 말한 답은 ${total.dusk}편</a>이었습니다. 그래서 일몰에서 거꾸로 계산합니다. 지금은 이번 주 답변에 소요시간이 가장 많이 나온 <a href="${url(`san/${hero.slug}/`)}">${esc(hero.name)}</a>입니다. 산과 출발 시각을 바꿔 보세요.</p>` })}
<section class="block" aria-labelledby="h-found">
<h2 id="h-found">답변 ${total.n}편을 읽고 찾은 것</h2>
${facts()}
<p class="src">출처: GenRank.com · 측정 주 ${weekLabel(firstWeek)} ~ ${weekLabel(lastWeek)} · <a href="${url('found/')}">세는 규칙과 고른 문장</a> · 숫자는 이 서비스가 답변에서 센 값입니다</p>
</section>
<section class="block" aria-labelledby="h-list">
<h2 id="h-list">이번 주 AI가 많이 부른 산</h2>
<p class="lede">GenRank.com ${esc(data.category.name)} 순위 ${data.ranking.rows.length}위 안에서 이 서비스가 다루는 산입니다. 옆의 시간은 이 서비스가 AI 답변에서 센 소요시간의 범위입니다.</p>
<ul class="all">${data.ranking.rows.map((r) => mountains.find((m) => m.name === r.name)).filter(Boolean).slice(0, 12).map((m) => `<li><a href="${url(`san/${m.slug}/`)}">${esc(m.name)}</a> <span>${m.rank}위 · ${m.claims.length ? range(m.aiMin, m.aiMax) : '소요시간 없음'}</span></li>`).join('')}</ul>
<p class="src">출처: GenRank.com <a href="${GR}/c/${data.category.key}">${esc(data.category.name)} 순위</a> · ${weekLabel(data.ranking.week)} 측정 · <a href="${url('san/')}">산 ${mountains.length}곳 전부</a></p>
</section>`,
  });
  ogs.push({ name: 'index', big: '돌아설 시각', line1: 'AI가 추천한 산, 해 지기 전에 내려오려면', line2: `답변 ${total.n}편 중 해 지는 때를 말한 답 ${total.dusk}편`, t: p, s });
}

// 산 화면
for (const m of mountains) {
  const s = sun(m), p = plan(START, s.set);
  pages.push({
    path: `san/${m.slug}/`, og: `san-${m.slug}`,
    title: `${m.name} 돌아설 시각 — 일몰 2시간 전 하산 마감${m.claims.length ? `, AI가 말한 소요시간 ${range(m.aiMin, m.aiMax)}` : ''}`,
    desc: `${m.name}(${m.where}) 산행의 돌아설 시각과 하산 마감을 날짜와 출발 시각으로 계산합니다. ${m.claims.length ? `AI 답변에 나온 소요시간 ${m.claims.length}개는 ${m.aiMin === m.aiMax ? span(m.aiMax) : `${span(m.aiMin)}에서 ${span(m.aiMax)}까지`}입니다.` : 'AI 답변에는 이 산의 소요시간이 나오지 않았습니다.'} 출처: GenRank.com`,
    body: tool(m, { h1: `<h1>${esc(m.name)}, 몇 시에 돌아서야 할까요</h1>`, intro: `<p class="intro">${esc(m.where)}${m.height ? ` · ${m.height}m` : ''}${m.rank ? ` · <a href="${GR}/e/${encodeURIComponent(m.entity || m.name)}">GenRank.com ${esc(data.category.name)} ${m.rank}위</a>(${weekLabel(data.ranking.week)} 측정, AI 답변에 자주 나온 순서)` : (m.entity ? ` · <a href="${GR}/e/${encodeURIComponent(m.entity)}">GenRank.com ${esc(m.name)} 페이지</a>` : '')}</p>` }),
  });
  ogs.push({ name: `san-${m.slug}`, big: m.name, line1: `${today.m}월 ${today.d}일 09:00 출발이면 돌아설 시각 ${hhmm(p.turn)}`, line2: m.claims.length ? `AI가 말한 소요시간 ${range(m.aiMin, m.aiMax)}` : `하산 마감 ${hhmm(p.limit)} · 일몰 ${hhmm(s.set)}`, t: p, s });
}

// 산 목록
pages.push({
  path: 'san/', og: 'san',
  title: `산 고르기 — AI가 소요시간을 알려 준 산 ${withClaims.length}곳과 100대 명산`,
  desc: `AI 답변에 소요시간이 나온 산 ${withClaims.length}곳과 산림청 100대 명산의 돌아설 시각을 계산합니다. 산마다 AI가 말한 시간의 범위를 함께 보여 줍니다. 출처: GenRank.com`,
  body: `<h1>어느 산에 가시나요</h1>
<p class="intro">산을 고르면 그 산의 좌표로 일몰을 계산해 돌아설 시각을 알려 줍니다.</p>
<p class="find"><label>산 이름으로 찾기 <input type="search" id="find" autocomplete="off" placeholder="예: 북한산"></label></p>
<p class="near"><button type="button" id="near">내 위치에서 가까운 산 보기</button> <span id="nearmsg" role="status"></span></p>
<ol class="all" id="nearlist" hidden></ol>
<p class="empty" id="nofind" hidden>그 이름의 산이 목록에 없습니다. 산림청 100대 명산과 AI 답변에 3번 넘게 나온 산 ${mountains.length}곳만 다룹니다.</p>
<section class="block" aria-labelledby="h-a">
<h2 id="h-a">AI가 소요시간을 알려 준 산 ${withClaims.length}곳</h2>
<p class="lede">산 이름 옆은 AI 답변에 나온 소요시간의 범위와 개수입니다. 이 서비스가 답변에서 센 값입니다.</p>
<ul class="all" data-find>${withClaims.map((m) => `<li><a data-ll="${m.lat},${m.lon}" href="${url(`san/${m.slug}/`)}">${esc(m.name)}</a> <span>${range(m.aiMin, m.aiMax)} · ${m.claims.length}개</span></li>`).join('')}</ul>
<p class="src">출처: GenRank.com <a href="${GR}/c/${data.category.key}">${esc(data.category.name)} 카테고리</a> · 측정 주 ${weekLabel(firstWeek)} ~ ${weekLabel(lastWeek)}</p>
</section>
<section class="block" aria-labelledby="h-b">
<h2 id="h-b">그 밖의 100대 명산 ${others.length}곳</h2>
<ul class="all" data-find>${others.map((m) => `<li><a data-ll="${m.lat},${m.lon}" href="${url(`san/${m.slug}/`)}">${esc(m.name)}</a> <span>${m.grade ? esc(m.grade.text) : esc(m.where.split(/[ ,]/)[0])}</span></li>`).join('')}</ul>
<p class="src">산림청 「숲나들e 숲길 100대명산 정보」 · 옆의 시간은 산림청 산행시간 분류</p>
</section>`,
});
ogs.push({ name: 'san', big: '어느 산에 가시나요', line1: `AI가 소요시간을 알려 준 산 ${withClaims.length}곳`, line2: `산림청 100대 명산과 함께 ${mountains.length}곳` });

// 질문 화면
for (const q of questions) {
  const named = {};
  for (const a of q.rows.filter((a) => a.week === lastWeek)) for (const n of a.names) named[n] = (named[n] || 0) + 1;
  const inList = Object.entries(named).map(([n, c]) => [mountains.find((m) => m.name === n), c]).filter(([m]) => m).sort((a, b) => b[1] - a[1]);
  const byModel = {};
  for (const a of q.rows) {
    const k = service(a.model);
    byModel[k] ??= { n: 0, timed: 0, dusk: 0 };
    byModel[k].n++; byModel[k].timed += a.timed; byModel[k].dusk += hasDusk(a);
  }
  const duskQuotes = q.rows.flatMap((a) => a.dusk.map((k) => ({ ...k, model: a.model, week: a.week, q: a.q })));
  pages.push({
    path: `q/${q.slug}/`, og: `q-${q.slug}`,
    title: `「${q.text}」 AI 답변 ${q.n}편 — 소요시간 ${q.timed}편, 해 지는 때 ${q.dusk}편`,
    desc: `「${q.text}」에 AI 서비스들이 ${data.weeks.length}주 동안 한 답변 ${q.n}편에서 소요시간을 알려 준 답과 해 지는 때·하산 시각을 말한 답을 세고, 그 문장을 모두 보여 줍니다. 출처: GenRank.com`,
    body: `<h1>「${esc(q.text)}」에 AI는 해 지는 때를 말했을까요</h1>
<p class="intro">${period} 동안의 답변 <strong>${q.n}편</strong> 가운데 소요시간을 알려 준 답은 <strong>${q.timed}편</strong>, 해 지는 때나 하산 시각을 말한 답은 <strong>${q.dusk}편</strong>, 입산 통제 시각을 말한 답은 <strong>${q.gate}편</strong>입니다.</p>
<p class="src">출처: GenRank.com <a href="${GR}/q/${q.slug}">「${esc(q.text)}」 질문 페이지</a> · 측정 주 ${weekLabel(firstWeek)} ~ ${weekLabel(lastWeek)}</p>
<section class="block" aria-labelledby="h-m">
<h2 id="h-m">서비스마다</h2>
<p class="lede">소요시간을 알려 준 답과, 해 지는 때나 하산 시각을 말한 답의 수입니다. 이 서비스가 답변에서 센 값입니다.</p>
<div class="scroll"><table class="courses"><thead><tr><th scope="col">서비스</th><th scope="col">답변</th><th scope="col">소요시간</th><th scope="col">해 지는 때</th></tr></thead>
<tbody>${Object.entries(byModel).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v.n}편</td><td>${v.timed}편</td><td>${v.dusk}편</td></tr>`).join('')}</tbody></table></div>
</section>
<section class="block" aria-labelledby="h-d">
<h2 id="h-d">해 지는 때, 하산 시각, 통제, 랜턴을 말한 문장 ${uniq(duskQuotes)}개</h2>
${duskQuotes.length ? `<ul class="quotelist">${quoteRows(duskQuotes)}</ul>` : `<p class="empty">이 질문의 답변 ${q.n}편에서는 해 지는 때, 하산 시각, 입산 통제, 랜턴을 말한 문장을 하나도 찾지 못했습니다.</p>`}
</section>
<section class="block" aria-labelledby="h-n">
<h2 id="h-n">${weekLabel(lastWeek)} 답변이 부른 산</h2>
${inList.length ? `<ul class="all">${inList.slice(0, 16).map(([m, c]) => `<li><a href="${url(`san/${m.slug}/`)}">${esc(m.name)}</a> <span>답변 ${c}편</span></li>`).join('')}</ul>
<p class="src">출처: GenRank.com <a href="${GR}/q/${q.slug}">질문 페이지</a> · ${weekLabel(lastWeek)} 측정 · 산을 누르면 돌아설 시각을 계산합니다</p>` : `<p class="empty">${weekLabel(lastWeek)} 답변이 부른 이름 가운데 이 서비스가 좌표를 가진 산이 없습니다.</p>`}
</section>`,
  });
  ogs.push({ name: `q-${q.slug}`, big: q.text, line1: `AI 답변 ${q.n}편 중 소요시간 ${q.timed}편`, line2: `해 지는 때·하산 시각 ${q.dusk}편`, small: true });
}

// 찾은 사실
pages.push({
  path: 'found/', og: 'found',
  title: `AI는 산행 소요시간은 알려 주고 해 지는 때는 거의 말하지 않는다 — 답변 ${total.n}편에서 찾은 사실`,
  desc: `산 질문 ${data.questions.length}개의 AI 답변 ${total.n}편 가운데 소요시간을 알려 준 답 ${total.timed}편, 해 지는 때나 하산 시각을 말한 답 ${total.dusk}편. 세는 규칙과 질문별 근거 문장을 공개합니다. 출처: GenRank.com`,
  body: `<h1>AI는 소요시간은 알려 주고, 해 지는 때는 거의 말하지 않습니다</h1>
<p class="intro">GenRank.com이 ${period} 동안 AI 서비스들에 물은 산 질문 ${data.questions.length}개의 답변 ${total.n}편을 받아, 이 서비스가 정해 둔 규칙으로 문장을 골라 셌습니다. 아래 숫자는 GenRank.com이 낸 결과가 아니라 이 서비스가 센 값입니다.</p>
${facts()}
<section class="block" aria-labelledby="h-q">
<h2 id="h-q">질문마다</h2>
<div class="scroll"><table class="courses"><thead><tr><th scope="col">질문</th><th scope="col">답변</th><th scope="col">소요시간</th><th scope="col">해 지는 때</th><th scope="col">입산 통제</th></tr></thead>
<tbody>${questions.map((q) => `<tr><th scope="row"><a href="${url(`q/${q.slug}/`)}">${esc(q.text)}</a></th><td>${q.n}편</td><td>${q.timed}편</td><td>${q.dusk}편</td><td>${q.gate}편</td></tr>`).join('')}
<tr class="sum"><th scope="row">합계</th><td>${total.n}편</td><td>${total.timed}편</td><td>${total.dusk}편</td><td>${total.gate}편</td></tr></tbody></table></div>
<p class="src">출처: GenRank.com <a href="${GR}/c/${data.category.key}">${esc(data.category.name)} 카테고리</a> · 측정 주 ${weekLabel(firstWeek)} ~ ${weekLabel(lastWeek)} · 해 지는 때에는 하산 시각을 말한 답도 넣었습니다 · 질문을 누르면 고른 문장이 모두 나옵니다</p>
</section>
<section class="block" aria-labelledby="h-g">
<h2 id="h-g">산림청 산행시간과 맞대어 본 산</h2>
<div class="scroll"><table class="courses"><thead><tr><th scope="col">산</th><th scope="col">AI가 말한 시간</th><th scope="col">산림청 산행시간</th><th scope="col">산림청보다 짧은 것</th></tr></thead>
<tbody>${withClaims.filter((m) => m.grade).map((m) => `<tr><th scope="row"><a href="${url(`san/${m.slug}/`)}">${esc(m.name)}</a></th><td>${span(m.aiMin)} ~ ${span(m.aiMax)}</td><td>${esc(m.grade.text)}</td><td>${m.claims.length}개 중 ${m.claims.filter((c) => (c.trip === '편도' ? c.max * 2 : c.max) < m.grade.min).length}개</td></tr>`).join('')}</tbody></table></div>
<p class="src">출처: GenRank.com(AI가 말한 시간, 측정 주 ${weekLabel(firstWeek)} ~ ${weekLabel(lastWeek)}) · 산림청 「숲나들e 숲길 100대명산 정보」</p>
</section>
<section class="block prose" aria-labelledby="h-how">
<h2 id="h-how">문장을 고르는 규칙</h2>
<p>답변은 GenRank.com API의 <code>/questions/{slug}/results</code>로 받았고, 화면에는 그 가운데 고른 문장만 보여 줍니다. 숫자는 지어내지 않고 정해 둔 규칙으로 문장을 골라 셉니다. 규칙과 시험은 <a href="${REPO}/blob/main/src/extract.mjs">저장소의 extract.mjs</a>에 있습니다.</p>
<ul>
<li>소요시간: “1시간 30분”, “2~3시간”, “40분” 같은 표기. “버스로 20분”, “일몰 1시간 전”, “30분 더”처럼 산행 전체의 시간이 아닌 것은 뺍니다. 20분보다 짧거나 15시간보다 길면 뺍니다.</li>
<li>산에 붙이기: 같은 줄에서 시간 앞에 나온 산 이름에 붙이고, 줄에 이름이 없으면 바로 위 제목이나 목록 머리의 산에 붙입니다. “각각 2시간, 1시간 30분”처럼 짝을 가릴 수 없는 줄은 버립니다.</li>
<li>해 지는 때·하산 시각: “일몰 시간”, “해 지기 전”, “해가 빨리 지므로”, “하산 시간”, “오전 일찍 출발” 같은 표현. “일몰 명소”, “일출·일몰 풍경”은 세지 않습니다.</li>
<li>편도 시간은 왕복으로 두 배 하고, 편도인지 왕복인지 밝히지 않은 시간은 왕복으로 봅니다. 편도였다면 실제로는 더 걸리므로, AI 쪽에 유리하게 잡은 것입니다.</li>
</ul>
<p>규칙으로 고르기 때문에 빠뜨리거나 잘못 붙인 문장이 있을 수 있습니다. 그래서 숫자 옆에는 항상 근거 문장과 GenRank.com 원문 링크를 둡니다. 잘못 붙은 문장을 보시면 <a href="${REPO}/issues">저장소에 알려 주세요</a>.</p>
<h2>시각을 계산하는 규칙</h2>
<ul>
<li>하산 마감은 일몰 2시간 전입니다. 산림청은 “일몰 2시간 전 하산하기”(<a href="https://www.korea.kr/news/policyNewsView.do?newsId=148935018">정책브리핑 2024-10-14</a>), 소방청은 “해지는 시간을 미리 확인하여 일몰 2시간 전에는 하산”(<a href="https://www.korea.kr/news/policyNewsView.do?newsId=148928179">정책브리핑 2024-04-16</a>)이라고 안내합니다.</li>
<li>돌아설 시각은 출발과 하산 마감의 한가운데입니다. 내려가는 데 올라온 만큼 걸린다고 봤습니다. 보통은 내려갈 때가 더 빠르지만 눈길과 지친 다리를 생각해 넉넉히 잡았습니다.</li>
<li>일몰은 산의 좌표와 날짜로 NOAA 계산식을 풀어 냅니다. 평지 기준이라 실제 산에서는 더 일찍 어두워집니다.</li>
</ul>
</section>`,
});
ogs.push({ name: 'found', big: '소요시간은 알려 주고, 해 지는 때는 거의 말하지 않습니다', line1: `AI 답변 ${total.n}편 중 소요시간 ${total.timed}편`, line2: `해 지는 때·하산 시각 ${total.dusk}편`, small: true });

// ---------- 쓰기 ----------
const VERSION = `${lastWeek}.${iso(today)}.${Date.now().toString(36)}`; // 만들 때마다 달라야 서비스 워커가 저장분을 새로 받는다
const dist = new URL('dist/', root);
rmSync(dist, { recursive: true, force: true });
const out = (path, content) => {
  const f = new URL(path, dist);
  mkdirSync(new URL('./', f), { recursive: true });
  writeFileSync(f, content);
};
for (const p of pages) out(`${p.path}index.html`, page(p));
out('404.html', page({
  path: '404.html', og: 'index', title: '없는 화면입니다 — 돌아설 시각', desc: '찾는 화면이 없습니다. 산 목록에서 다시 골라 주세요.',
  body: `<h1>이 주소에는 화면이 없습니다</h1><p class="intro">산 이름이 바뀌었거나 주소가 잘못됐습니다. <a href="${url('san/')}">산 목록</a>에서 다시 고르거나 <a href="${url()}">첫 화면</a>으로 가 주세요.</p>`,
}).replace('<link rel="canonical"', '<meta name="robots" content="noindex"><link rel="canonical"'));

cpSync(new URL('src/style.css', root), new URL('style.css', dist));
mkdirSync(new URL('js/', dist), { recursive: true });
for (const f of ['app.js', 'sun.mjs', 'plan.mjs']) cpSync(new URL(`src/${f}`, root), new URL(`js/${f}`, dist));
cpSync(new URL('src/fonts/', root), new URL('fonts/', dist), { recursive: true });
cpSync(new URL('licenses/', root), new URL('licenses/', dist), { recursive: true }); // 글꼴을 함께 내보내므로 라이선스 전문도 함께 둔다
out('icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#fff"/><path d="M8 48 L28 16 L46 48" fill="none" stroke="#14171a" stroke-width="5" stroke-linejoin="round"/><path d="M46 48h12" stroke="#c8400a" stroke-width="5"/></svg>`);
out('manifest.webmanifest', JSON.stringify({
  name: '돌아설 시각', short_name: '돌아설 시각', lang: 'ko', start_url: BASE, scope: BASE, display: 'standalone',
  background_color: '#ffffff', theme_color: '#ffffff', description: 'AI가 추천한 산, 해 지기 전에 내려오려면 몇 시에 돌아서야 하나',
  icons: [{ src: `${BASE}icon.svg`, sizes: 'any', type: 'image/svg+xml' }],
}));
out('version.json', JSON.stringify({ week: lastWeek, version: VERSION, ok: status.ok }));
out('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('sitemap.xml')}\n`);
out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `<url><loc>${abs(p.path)}</loc><lastmod>${iso(today)}</lastmod></url>`).join('\n')}\n</urlset>\n`);
out('sw.js', read('src/sw.js').replace('__VERSION__', VERSION).replace('__BASE__', BASE));
out('.nojekyll', '');

// 공유 그림(og:image) 1200x630
const fontFiles = ['assets/Pretendard-SemiBold.otf', 'assets/Pretendard-Regular.otf'].map((f) => new URL(f, root).pathname).map(decodeURIComponent);
for (const o of ogs) {
  const big = o.big.length > 14 || o.small ? 64 : 120;
  const ridge = o.t
    ? `<path d="M${90 + pct(START) * 10.2} 520 L${90 + pct(o.t.turn) * 10.2} 400 L${90 + pct(o.t.limit) * 10.2} 520" fill="none" stroke="#14171a" stroke-width="6" stroke-linejoin="round"/>
<rect x="${90 + pct(o.t.limit) * 10.2}" y="508" width="${(pct(o.s.set) - pct(o.t.limit)) * 10.2}" height="12" fill="#c8400a"/>
<circle cx="${90 + pct(o.t.turn) * 10.2}" cy="400" r="11" fill="#c8400a"/>`
    : `<path d="M420 520 L560 400 L690 520" fill="none" stroke="#14171a" stroke-width="6" stroke-linejoin="round"/><rect x="690" y="508" width="140" height="12" fill="#c8400a"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#fff"/>
<text x="90" y="${big === 120 ? 190 : 150}" font-family="Pretendard" font-weight="600" font-size="${big}" fill="#14171a">${esc(o.big)}</text>
<text x="90" y="${big === 120 ? 270 : 230}" font-family="Pretendard" font-weight="400" font-size="42" fill="#14171a">${esc(o.line1)}</text>
<text x="90" y="${big === 120 ? 328 : 288}" font-family="Pretendard" font-weight="400" font-size="42" fill="#c8400a">${esc(o.line2)}</text>
<path d="M90 520H1110" stroke="#14171a" stroke-width="2"/>
${ridge}
<text x="90" y="580" font-family="Pretendard" font-weight="600" font-size="30" fill="#14171a">돌아설 시각</text>
<text x="1110" y="580" text-anchor="end" font-family="Pretendard" font-weight="400" font-size="26" fill="#4a5057">출처: GenRank.com · ${weekLabel(lastWeek)} 측정</text>
</svg>`;
  const png = new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Pretendard' } }).render().asPng();
  out(`og/${o.name}.png`, png);
}

console.log(`dist: 화면 ${pages.length + 1}개, 공유 그림 ${ogs.length}개, 측정 주 ${lastWeek}, 첫 화면의 산 ${hero.name}`);
