// GenRank.com API v2에서 산 질문의 답변을 받아 data/genrank.json에 저장한다.
// 이미 저장한 (질문, 주)는 다시 받지 않는다. 새 주 측정이 completed가 되면 그 주만 더 받는다.
// 키는 환경 변수 GENRANK_API_KEY로만 읽는다. 저장소와 화면에는 넣지 않는다.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { findClaims, duskMentions, parseDurations } from '../src/extract.mjs';
import { loadMountains } from '../src/mountains.mjs';

const BASE = 'https://www.genrank.com/api/v2';
const CATEGORY = 'places-travel-mountains';
const FIRST_WEEK = '2026-10-25'; // 한국어 지수가 주마다 전체 질문을 재기 시작한 주
const root = new URL('../', import.meta.url);
const dataFile = new URL('data/genrank.json', root);
const statusFile = new URL('data/status.json', root);
const cacheDir = new URL('.cache/', root);
const now = () => new Date().toISOString();

const key = process.env.GENRANK_API_KEY;
// 일요일(KST)은 분당 10건, 다른 날은 30건
const gap = new Date(Date.now() + 9 * 36e5).getUTCDay() === 0 ? 6500 : 2200;
let last = 0;

async function api(path, params = {}) {
  const qs = new URLSearchParams({ language: 'ko', ...params }).toString();
  const file = new URL(createHash('sha1').update(`${path}?${qs}`).digest('hex').slice(0, 16) + '.json', cacheDir);
  const fixed = 'week' in params; // 끝난 주의 답변은 바뀌지 않으므로 받아 둔 것을 쓴다
  if (fixed && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  if (!key) throw new Error('GENRANK_API_KEY 환경 변수가 없습니다');
  for (let attempt = 0; ; attempt++) {
    await new Promise((r) => setTimeout(r, Math.max(0, last + gap - Date.now())));
    last = Date.now();
    const res = await fetch(`${BASE}${path}?${qs}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) });
    if (res.ok) {
      const body = await res.json();
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(file, JSON.stringify(body));
      return body;
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 404 && body.code === 'WEEK_NOT_MEASURED') return null;
    const wait = +res.headers.get('retry-after') || 0;
    // 분당 한도나 잠깐의 503이면 기다렸다 다시, 하루·한 달 한도면 그만둔다
    if ((body.code === 'RATE_LIMITED' || res.status === 503) && attempt < 3 && wait <= 90) {
      await new Promise((r) => setTimeout(r, (wait || 5) * 1000));
      continue;
    }
    throw new Error(`GenRank.com API ${res.status} ${body.code || ''} (${path})`);
  }
}

async function main() {
  const { names, keys, list } = loadMountains();
  const ours = new Set(list.map((m) => m.name)); // 이 서비스가 다루는 산만 남긴다. 순위와 이름 전체를 다시 싣지 않기 위해서다.
  const old = existsSync(dataFile) ? JSON.parse(readFileSync(dataFile, 'utf8')) : { answers: [] };
  const reextract = process.argv.includes('--reextract'); // 추출 규칙을 고친 뒤 .cache의 원문으로 다시 뽑기

  const runs = (await api('/runs', { weeks: 26 })).runs;
  const weeks = [...new Set(runs.filter((r) => r.status === 'completed' && r.language === 'ko' && r.week_start >= FIRST_WEEK)
    .map((r) => r.week_start))].sort();
  if (!weeks.length) throw new Error('완료된 측정 주가 0개로 왔습니다. 받아 둔 자료를 그대로 둡니다.');
  const questions = (await api(`/categories/${CATEGORY}/questions`)).questions
    .filter((q) => q.status === 'active' && !q.region_id).map((q) => ({ slug: q.slug, text: q.text }));
  // 지난 주 답변에만 나오는 모델 이름은 /models에 없으므로 먼저 받아 둔 이름을 이어 쓴다
  const models = { ...old.models, ...Object.fromEntries((await api('/models')).models.map((m) => [m.model_id, m.name])) };

  const answers = reextract ? [] : old.answers.filter((a) => weeks.includes(a.week));
  const have = new Set(answers.map((a) => `${a.q} ${a.week}`));
  const entities = Object.fromEntries(Object.entries(old.entities || {}).filter(([n]) => ours.has(n)));
  let fetched = 0;
  for (const week of weeks) {
    for (const q of questions) {
      if (have.has(`${q.slug} ${week}`)) continue;
      const res = await api(`/questions/${q.slug}/results`, { week });
      fetched++;
      for (const r of res?.responses || []) {
        const text = r.status === 'ok' ? r.response_text || '' : '';
        for (const m of res.models || []) models[m.model_id] ??= m.name;
        for (const e of r.entities || []) if (ours.has(e.name)) entities[e.name] = e.slug;
        const body = text.split('\n').filter((l) => !/^\s*\[\d+\]/.test(l));
        answers.push({
          q: q.slug, week, model: r.model_id, ok: !!text,
          names: (r.entities || []).map((e) => e.name).filter((n) => ours.has(n)),
          timed: body.some((l) => parseDurations(l).length > 0),
          claims: findClaims(text, names).map((c) => ({ ...c, mountain: keys[c.mountain] })),
          dusk: duskMentions(text),
        });
      }
    }
  }
  const ranking = await api(`/categories/${CATEGORY}/rankings`, { limit: 20 }); // 첫 화면 목록에 쓰는 만큼만
  const data = {
    source: 'GenRank.com API v2', category: { key: CATEGORY, name: ranking.category.name_ko },
    weeks, latest_week: weeks.at(-1), methodology_version: ranking.methodology_version,
    questions, models, entities,
    ranking: { week: ranking.week_start, rows: ranking.rankings.map((r) => ({ name: r.name, slug: r.slug, rank: r.rank })) },
    answers,
  };
  writeFileSync(dataFile, JSON.stringify(data, null, 1) + '\n');
  return `${weeks.length}주, 답변 ${answers.length}편 (이번에 받은 질문·주 ${fetched}건)`;
}

// 실패해도 받아 둔 자료로 화면을 만들 수 있게, 결과를 status.json에 남기고 화면이 그 사실을 알린다
try {
  const summary = await main();
  writeFileSync(statusFile, JSON.stringify({ ok: true, checked_at: now(), summary }, null, 1) + '\n');
  console.log(summary);
} catch (e) {
  const message = String(e.message || e).replace(/grk_\w+/g, 'grk_***');
  writeFileSync(statusFile, JSON.stringify({ ok: false, checked_at: now(), error: message }, null, 1) + '\n');
  console.error('갱신 실패:', message);
  process.exitCode = existsSync(dataFile) ? 0 : 1; // 받아 둔 자료가 있으면 빌드는 계속한다
}
