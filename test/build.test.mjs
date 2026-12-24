// 사이트를 실제로 만들어 보고, 화면마다 지켜야 할 것을 확인한다.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const dist = decodeURIComponent(join(root, 'dist'));
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
let files, html;

before(() => {
  execFileSync('node', ['scripts/build.mjs'], { cwd: decodeURIComponent(root), env: { ...process.env, GENRANK_API_KEY: '' } });
  files = walk(dist);
  html = files.filter((f) => f.endsWith('.html')).map((f) => [f.slice(dist.length), readFileSync(f, 'utf8')]);
});

test('화면이 산·질문·사실마다 따로 만들어진다', () => {
  const paths = html.map(([f]) => f);
  for (const p of ['/index.html', '/san/index.html', '/san/북한산/index.html', '/san/인왕산/index.html', '/found/index.html', '/q/mountain-trails-beginners-ko/index.html', '/404.html']) assert.ok(paths.includes(p), p);
  assert.ok(html.length > 120);
});

test('모든 화면: 출처 글자, 측정 주, 제목·설명·공유 그림, 색인 허용', () => {
  for (const [f, h] of html) {
    assert.match(h, /출처: GenRank\.com/, f);
    assert.match(h, /\d+월 \d+일 주/, f);
    assert.match(h, /<title>[^<]{10,}<\/title>/, f);
    assert.match(h, /<meta name="description" content="[^"]{30,}">/, f);
    const og = /<meta property="og:image" content="[^"]*\/(og\/[^"]+\.png)">/.exec(h);
    assert.ok(og && files.includes(join(dist, decodeURIComponent(og[1]))), `${f} og:image`);
    if (f !== '/404.html') assert.doesNotMatch(h, /noindex/, f);
    assert.doesNotMatch(h, /undefined|NaN|\[object/, f);
    assert.equal(JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(h)[1]).isBasedOn.url.startsWith('https://www.genrank.com/'), true, `${f} JSON-LD`);
  }
  assert.equal(new Set(html.map(([, h]) => /<title>([^<]*)/.exec(h)[1])).size, html.length, '제목이 화면마다 다르다');
});

test('AI 소요시간을 보여 주는 화면은 그 산·질문의 GenRank.com 페이지로 잇는다', () => {
  const page = (p) => html.find(([f]) => f === p)[1];
  assert.match(page('/san/북한산/index.html'), /href="https:\/\/www\.genrank\.com\/ko-kr\/e\/%EB%B6%81%ED%95%9C%EC%82%B0"/);
  assert.match(page('/san/북한산/index.html'), /href="https:\/\/www\.genrank\.com\/ko-kr\/q\/[a-z0-9-]+"/);
  assert.match(page('/q/mountain-trails-beginners-ko/index.html'), /href="https:\/\/www\.genrank\.com\/ko-kr\/q\/mountain-trails-beginners-ko"/);
  assert.match(page('/index.html'), /href="https:\/\/www\.genrank\.com\/ko-kr\/c\/places-travel-mountains"/);
});

test('AI 답변에 소요시간이 없는 산은 그 사실을 알린다', () => {
  const empty = html.find(([, h]) => h.includes('소요시간이 없습니다'));
  assert.ok(empty, '빈 결과 화면');
  assert.match(empty[1], /소요시간을 알려 준 문장을 찾지 못했습니다/);
});

test('순위는 첫 화면에 쓰는 20줄까지만 저장하고, 답 바로 아래에 AI 시간으로 낸 출발 마감이 있다', () => {
  assert.ok(JSON.parse(readFileSync(join(decodeURIComponent(root), 'data/genrank.json'), 'utf8')).ranking.rows.length <= 20);
  const home = html.find(([f]) => f === '/index.html')[1];
  assert.match(home, /id="turn"[^]*?<p class="gap">AI 답변에 나온[^]*?class="last" data-min="\d+">\d\d:\d\d<[^]*?<form class="ask"/);
});

test('API 키가 어디에도 없다', () => {
  for (const f of files.filter((x) => /\.(html|js|mjs|json|css|txt|xml|webmanifest)$/.test(x))) assert.doesNotMatch(readFileSync(f, 'utf8'), /grk_[0-9a-f]{8}/, f);
});

test('검색엔진: robots가 막지 않고 sitemap에 모든 화면이 있다', () => {
  assert.match(readFileSync(join(dist, 'robots.txt'), 'utf8'), /Allow: \/\n/);
  assert.equal(readFileSync(join(dist, 'sitemap.xml'), 'utf8').split('<loc>').length - 1, html.length - 1);
});
