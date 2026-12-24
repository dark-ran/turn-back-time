import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMountains, parseGrade, parseCsv } from '../src/mountains.mjs';

test('CSV: 따옴표 안의 쉼표와 줄바꿈', () => {
  assert.deepEqual(parseCsv('a,b\n"1,2","x\ny"\n3,4\n'), [{ a: '1,2', b: 'x\ny' }, { a: '3', b: '4' }]);
});

test('산행시간 등급', () => {
  assert.deepEqual(parseGrade('산행시간 : 4시간30분~5시간미만산높이 : 800m'), { text: '4시간 30분 ~ 5시간 미만', min: 270, max: 300 });
  assert.equal(parseGrade('산행시간 : 5시간이상산높이 : 1500m 이상').max, null);
  assert.equal(parseGrade('산행시간 : -산높이 : 600m'), null);
});

test('산 목록: 좌표가 한국 안에 있고 이름이 겹치지 않는다', () => {
  const { list, keys } = loadMountains();
  assert.equal(list.length, 118);
  assert.equal(new Set(list.map((m) => m.slug)).size, list.length);
  for (const m of list) assert.ok(m.lat > 33 && m.lat < 38.7 && m.lon > 124.9 && m.lon < 131, m.name);
  const bukhan = list.find((m) => m.name === '북한산');
  assert.equal(bukhan.grade.min, 270);
  assert.ok(bukhan.courses.some((c) => c.name === '백운대코스' && c.min === 90));
  assert.ok(list.find((m) => m.name === '계방산').courses.length === 2);
  assert.equal(keys['공룡능선'], '설악산');
  assert.ok(Math.abs(list.find((m) => m.name === '남산').lat - 37.55) < 0.01);
});
