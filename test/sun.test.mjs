import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunTimes, hhmm, span } from '../src/sun.mjs';
import { plan, judge, verdict, range } from '../src/plan.mjs';

const near = (a, b, tol = 3) => assert.ok(Math.abs(a - b) <= tol, `${hhmm(a)} != ${hhmm(b)}`);

test('서울 동지 무렵 일몰은 17:18 앞뒤, 하지는 19:57 앞뒤', () => {
  near(sunTimes(2026, 12, 24, 37.5665, 126.978).set, 17 * 60 + 18);
  near(sunTimes(2026, 6, 21, 37.5665, 126.978).set, 19 * 60 + 57);
  near(sunTimes(2026, 12, 24, 37.5665, 126.978).rise, 7 * 60 + 45);
});

test('한라산은 서울보다 겨울 해가 늦게 진다', () => {
  assert.ok(sunTimes(2026, 12, 24, 33.3617, 126.5292).set > sunTimes(2026, 12, 24, 37.5665, 126.978).set);
});

test('돌아설 시각은 출발과 하산 마감의 한가운데', () => {
  const p = plan(9 * 60, 17 * 60 + 18);
  assert.equal(hhmm(p.limit), '15:18');
  assert.equal(hhmm(p.turn), '12:09');
});

test('편도 시간은 두 배로 본다', () => {
  const j = judge(13 * 60, 17 * 60 + 18, 150, '편도');
  assert.equal(hhmm(j.down), '18:00');
  assert.equal(j.ok, false);
  assert.equal(j.dark, true);
  assert.equal(judge(9 * 60, 17 * 60 + 18, 150, '왕복').ok, true);
  assert.equal(hhmm(judge(9 * 60, 17 * 60 + 18, 240).lastStart), '11:18');
});

test('판정 문장 세 가지', () => {
  const set = 17 * 60 + 18;
  assert.deepEqual(verdict(9 * 60, set, 120), { level: 'ok', last: '13:18', note: '11:00 하산' });
  assert.deepEqual(verdict(12 * 60, set, 240), { level: 'late', last: '11:18', note: '16:00 하산 · 42분 늦음' });
  assert.deepEqual(verdict(12 * 60, set, 180, '편도'), { level: 'dark', last: '09:18', note: '18:00 하산 · 해 진 뒤' });
  assert.equal(verdict(9 * 60, set, 540, '편도').last, '당일 불가');
  assert.equal(range(90, 120), '1시간 30분 ~ 2시간');
  assert.equal(range(60, 60), '1시간');
});

test('시간 글자', () => {
  assert.equal(span(90), '1시간 30분');
  assert.equal(span(120), '2시간');
  assert.equal(span(40), '40분');
});
