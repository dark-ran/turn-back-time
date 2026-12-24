import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDurations, findClaims, duskMentions } from '../src/extract.mjs';

const NAMES = ['북한산 둘레길', '북한산', '함백산', '인왕산', '청계산', '아차산', '관악산', '태백산', '덕유산', '소백산', '선자령', '안산', '도봉산'];
const one = (s) => parseDurations(s).map((d) => [d.min, d.max, d.trip]);

// 아래 문장은 모두 GenRank.com API가 돌려준 실제 답변 원문에서 가져왔다(2026-10-25~12-20 측정).
test('시간 표기 읽기', () => {
  assert.deepEqual(one('* **소요 시간:** 왕복 약 1시간 30분 ~ 2시간'), [[90, 120, '왕복']]);
  assert.deepEqual(one('* **소요 시간:** 왕복 약 2시간 ~ 2시간 반'), [[120, 150, '왕복']]);
  assert.deepEqual(one('약 3km를 1 ~ 2시간에 걸쳐 오르는 초급 코스'), [[60, 120, '']]);
  assert.deepEqual(one('향적봉까지 왕복 약 1.2km, 40분 ~ 1시간 걸리는 코스'), [[40, 60, '왕복']]);
  assert.deepEqual(one('약 7.5km, 4~4시간 30분 코스이고'), [[240, 270, '']]);
  assert.deepEqual(one('(왕복 약 3.5~4시간)'), [[210, 240, '왕복']]);
  assert.deepEqual(one('편도 3.1km를 약 1시간 30분에 걷는'), [[90, 90, '편도']]);
  assert.deepEqual(one('순환 코스는 약 11km, 4 ~ 5시간 걸립니다'), [[240, 300, '왕복']]);
});

test('교통편 시간과 "몇 분 전"은 산행 시간이 아니다', () => {
  assert.deepEqual(one('수유역에서 버스로 20분이면 닿습니다'), []);
  assert.deepEqual(one('일몰 1시간 전에는 내려오세요'), []);
  assert.deepEqual(one('5분 간격 운행'), []);
});

test('같은 줄의 산 이름에 붙인다', () => {
  const c = findClaims('- **북한산, 도봉산, 관악산(서울):** 세 곳 모두 중급 코스이고 대중교통 접근이 좋습니다. 북한산 백운대 코스는 약 2시간 40분 정도 걸립니다.', NAMES);
  assert.deepEqual(c.map((x) => [x.mountain, x.min]), [['북한산', 160]]);
  assert.equal(c[0].quote, '북한산 백운대 코스는 약 2시간 40분 정도 걸립니다.');
});

test('표 한 줄, 쉼표로 늘어놓은 이름', () => {
  assert.deepEqual(findClaims('인왕산 | 338m | 약 2시간 내외 | 하~초중급 | 성곽길', NAMES).map((x) => [x.mountain, x.min, x.max]), [['인왕산', 120, 120]]);
  const c = findClaims('* **초보자라면:** 북한산 둘레길, 인왕산, 청계산 등 정비가 잘 되어 있고 소요 시간이 2시간 내외인 산.', NAMES);
  assert.deepEqual(c.map((x) => x.mountain).sort(), ['북한산 둘레길', '인왕산', '청계산']);
});

test('제목 줄의 산 이름을 아래 줄 시간에 붙이고, 이름 없는 제목에서 끊는다', () => {
  const text = '#### 태백산: 주목 군락지와 유일사 코스\n유일사 탐방지원센터에서 천제단으로 오르는 코스는 **왕복 약 4 ~ 5시간** 걸리는 중급 코스입니다.\n\n#### 어느 이름 모를 길\n약 3시간 코스입니다.';
  assert.deepEqual(findClaims(text, NAMES).map((x) => [x.mountain, x.min, x.max, x.trip]), [['태백산', 240, 300, '왕복']]);
});

test('목록 머리의 산을 들여쓴 줄이 이어받고, 다음 항목에서 바뀐다', () => {
  const text = '- 소백산 — 4.5★ \\(96 reviews\\) — 산봉우리 — 단양군\n  - 특징: 주목 군락지와 상고대가 장관입니다.\n- 함백산 — 4.4★ \\(208 reviews\\) — 산봉우리 — 정선군\n  - 특징: 주차장에서 출발하면 정상까지 약 1km\\(30\\~40분 소요\\)로 짧게 다녀올 수 있습니다.';
  assert.deepEqual(findClaims(text, NAMES).map((x) => [x.mountain, x.min, x.max]), [['함백산', 30, 40]]);
  const gemini = '* **인왕산**\n* **추천 코스:** 독립문역 출발 ~ 성곽길 ~ 정상\n* **소요 시간:** 왕복 약 1시간 30분 ~ 2시간';
  assert.deepEqual(findClaims(gemini, NAMES).map((x) => [x.mountain, x.min, x.max, x.trip]), [['인왕산', 90, 120, '왕복']]);
});

test('구간 일부의 시간은 뺀다', () => {
  assert.deepEqual(parseDurations('전망대에서 정상까지는 약 1km가 남고, 30분 정도 더 걸어야 합니다.'), []);
  assert.deepEqual(parseDurations('후반 약 15분만 바위 구간이 나오고'), []);
  // 아래 셋은 검토에서 찾은 경계: 문장 끝의 "더", 쉬는 시간, "에서"로 이은 범위
  assert.deepEqual(one('정상까지는 30분 더'), []);
  assert.deepEqual(one('정상에서 30분 휴식'), []);
  assert.deepEqual(one('1시간 30분에서 2시간 걸립니다'), [[90, 120, '']]);
});

test('"각각"으로 묶어 쓴 줄과 산 이름 없는 일반론은 건너뛴다', () => {
  assert.deepEqual(findClaims('아차산, 인왕산 코스는 각각 약 2시간, 1시간 30분입니다.', NAMES), []);
  assert.deepEqual(findClaims('한 안내서에서는 왕복 2~3시간 이내의 짧은 코스를 권합니다. 평소 운동량이 적다면 1~2시간 정도의 완만한 산책로부터 시작하셔도 좋습니다.', NAMES), []);
});

test('해 지는 시각을 말한 문장', () => {
  const d = duskMentions('- 땀이 식으면 급격히 추워지니 얇은 옷을 여러 겹 겹쳐 입고, 해 지기 전 하산 일정을 잡는 것이 안전합니다.\n- 신창풍차해안도로는 일몰 명소로 꼽힙니다.');
  assert.deepEqual(d.map((x) => x.type), ['sunset', 'descent']);
  assert.equal(duskMentions('운해·상고대·일출·일몰 풍경').length, 0);
  assert.equal(duskMentions('덕유산: 곤돌라를 이용해 짧게 걸을 수 있어요.').length, 0);
  assert.equal(duskMentions('해지기 전 하산 계획')[0].type, 'sunset');
  assert.equal(duskMentions('동절기 탐방 통제 시간과 사전 예약 여부를 미리 확인해야 합니다.')[0].type, 'gate');
});
