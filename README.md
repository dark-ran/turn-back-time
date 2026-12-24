# 돌아설 시각

AI가 권한 산에 갈 때, 해 지기 전에 내려오려면 몇 시에 돌아서야 하는지 알려 주는 웹 서비스입니다.

- 서비스: https://dark-ran.github.io/turn-back-time/
- 출처: GenRank.com ([산 및 등산로 카테고리](https://www.genrank.com/ko-kr/c/places-travel-mountains))

## 누가 언제 쓰나

토요일 산행을 이끄는 사람이 전날 밤 단톡방에 집결 시각을 올릴 때, 그리고 산 위에서 "정상까지 더 갈까"를 정해야 할 때 씁니다.

산과 날짜, 출발 시각을 고르면 세 가지가 나옵니다.

1. **돌아설 시각.** 정상에 닿지 못했어도 이 시각에는 내려가기 시작합니다.
2. **하산 마감.** 일몰 2시간 전입니다. 산림청과 소방청의 산행 안전수칙을 따랐습니다.
3. **AI가 적은 소요시간을 믿을 때의 출발 마감.** 같은 산에 적힌 시간이 서비스마다 달라서, 시간마다 따로 계산해 나란히 보여 줍니다.

결과는 단톡방 공지 한 줄로 복사하거나, 달력 알림 파일(.ics)로 받거나, 산행 중 화면을 켜 둔 채 남은 시간을 볼 수 있습니다. 한 번 연 화면은 전파가 없어도 열립니다.

## 데이터에서 찾은 것

GenRank.com이 AI 서비스들에 매주 묻는 산 질문 5개의 답변을 9주치(2026년 10월 25일 주 ~ 12월 20일 주, 329편) 읽었습니다. 아래 숫자는 2026-12-24에 만든 화면의 값이고, 새 측정 주가 들어오면 화면의 숫자는 다시 계산됩니다.

- 소요시간을 적은 답은 329편 중 133편인데, 해 지는 때나 하산 시각을 말한 답은 31편입니다. 초보자 코스를 물은 질문에서는 66편 중 58편과 8편입니다.
- 같은 산에 적힌 시간이 몇 배씩 다릅니다. 인왕산은 30분에서 4시간까지 적혔습니다. 산 이름과 함께 적힌 소요시간 369개 가운데 편도인지 왕복인지 밝힌 것은 186개입니다.
- 산림청이 산행시간을 분류한 산에 적힌 소요시간 89개 가운데 59개가 그 분류의 가장 짧은 값보다 짧습니다. 짧은 코스를 말한 답도 섞여 있어 틀렸다는 뜻은 아니지만, 어느 코스의 시간인지 모르면 긴 쪽으로 계획해야 합니다.

세는 규칙과 근거 문장은 서비스의 [찾은 사실](https://dark-ran.github.io/turn-back-time/found/) 화면과 `src/extract.mjs`, `test/extract.test.mjs`에 있습니다.

## 실행

Node.js 20 이상이 필요합니다.

```sh
npm ci            # 공유 그림(og:image)을 만드는 @resvg/resvg-js 하나만 설치합니다
npm test          # 추출 규칙, 일몰 계산, 만들어진 화면 검사
npm start         # dist/를 만들고 http://localhost:4173/turn-back-time/ 에 띄웁니다
```

GenRank.com에서 새 자료를 받으려면 키가 필요합니다. 키는 환경 변수로만 읽고 저장소와 화면에는 넣지 않습니다.

```sh
GENRANK_API_KEY=grk_... npm run refresh   # 새 측정 주만 더 받아 data/genrank.json에 저장
npm run build                             # dist/ 다시 만들기
```

키 없이도 `npm start`와 `npm test`는 저장소에 들어 있는 `data/genrank.json`으로 돌아갑니다.

## 쓴 GenRank.com API v2 경로

| 경로 | 쓰는 곳 |
|---|---|
| `GET /runs` | 측정이 끝난(completed) 주 목록. 새 주가 생겼는지 확인합니다 |
| `GET /categories/places-travel-mountains/questions` | 산 및 등산로 카테고리의 질문 5개 |
| `GET /questions/{slug}/results?week=` | 질문·주마다 서비스별 답변 원문(`response_text`)과 답변이 부른 이름(`entities`) |
| `GET /categories/places-travel-mountains/rankings` | 이번 주 AI가 많이 부른 산 순서 |
| `GET /models` | 서비스 이름 |

`scripts/refresh.mjs`가 이 경로들을 부릅니다. 이미 받은 (질문, 주)는 다시 받지 않고, 분당 한도에 맞춰 요청 사이를 띄우며, 429와 503에는 `Retry-After`만큼 기다립니다. 답변 원문 전체는 저장하지 않고, 소요시간과 해 지는 때를 말한 문장만 골라 `data/genrank.json`에 둡니다.

## 자료가 흐르는 길

```
GenRank.com API ──refresh.mjs──▶ data/genrank.json ─┐
산림청·국립공원공단 CSV, 좌표 ─▶ data/external/     ─┼─build.mjs──▶ dist/ (정적 HTML 127장, 공유 그림, sitemap)
                                                    │
src/sun.mjs, src/plan.mjs ──────────────────────────┴─▶ 브라우저도 같은 파일로 다시 계산
```

- `.github/workflows/deploy.yml`이 매일 새벽 새 측정 주가 있는지 묻고, 있으면 받아 저장한 뒤 다시 만들어 GitHub Pages에 올립니다.
- 갱신이 실패하면 받아 둔 자료로 화면을 만들고, 화면 위쪽에 실패한 사실과 사유를 적습니다.
- 화면 주소: `/`(계산기), `/san/{산}/`(산마다), `/q/{질문}/`(질문마다), `/found/`(찾은 사실), `/san/`(산 목록).

## 계산 규칙

- 일몰: 산의 좌표와 날짜로 NOAA 계산식을 풉니다(`src/sun.mjs`). 평지 기준이라 능선 그늘이나 골짜기는 더 일찍 어두워집니다.
- 하산 마감 = 일몰 − 2시간. 산림청 "일몰 2시간 전 하산하기"([정책브리핑 2024-10-14](https://www.korea.kr/news/policyNewsView.do?newsId=148935018)), 소방청 "해지는 시간을 미리 확인하여 일몰 2시간 전에는 하산"([정책브리핑 2024-04-16](https://www.korea.kr/news/policyNewsView.do?newsId=148928179)).
- 돌아설 시각 = 출발과 하산 마감의 한가운데. 내려가는 데 올라온 만큼 걸린다고 본 넉넉한 가정입니다.
- AI가 적은 시간: 편도는 두 배로, 편도인지 왕복인지 밝히지 않은 시간은 적힌 그대로 계산합니다.

## 바깥 자료

| 자료 | 쓰는 곳 | 조건 |
|---|---|---|
| 산림청 국립자연휴양림관리소 「숲나들e 숲길 100대명산 정보」 ([공공데이터포털 15112801](https://www.data.go.kr/data/15112801/fileData.do)) | 산 100곳의 좌표, 높이, 산행시간 분류 | 이용허락범위 제한 없음 |
| 국립공원공단 「탐방코스 정보」 ([공공데이터포털 15165516](https://www.data.go.kr/data/15165516/fileData.do)) | 코스별 거리, 난이도, 소요시간 | 이용허락범위 제한 없음 |
| OpenStreetMap(Nominatim), Wikidata | 100대 명산에 없는 산 18곳의 좌표 (`data/external/extra-mountains.json`에 지점 번호) | ODbL(© OpenStreetMap 기여자), CC0 |
| NOAA Solar Calculator 계산식 | 일몰 | 공개 계산식 |
| Pretendard, Barlow Condensed | 글꼴 | SIL Open Font License |

## 화면을 만든 규칙

`src/style.css` 맨 위에 적어 두었습니다. 흰 바탕과 먹색 글자, 해 질 녘 주황 하나만 쓰고, 그림은 하루 선 하나뿐입니다. 검은 산의 꼭대기가 돌아설 시각이고 빗금이 일몰 전 두 시간입니다. 휴대폰 폭별로 잰 값은 `docs/phone-check.md`에 있습니다.

## 한계

- 문장을 규칙으로 고르기 때문에 빠뜨리거나 산을 잘못 붙인 문장이 있을 수 있습니다. 그래서 숫자 옆에 근거 문장과 GenRank.com 원문 링크를 둡니다.
- 날씨, 적설, 그날의 탐방로 통제는 반영하지 않습니다. 입산 통제 시각은 국립공원공단과 한라산국립공원 안내가 먼저입니다.
- GenRank.com 순위는 AI가 얼마나 자주 부르는지를 센 것이고, 산의 좋고 나쁨을 뜻하지 않습니다.

## 라이선스

코드는 MIT입니다. GenRank.com 데이터는 GenRank.com 이용약관을 따르며 출처는 GenRank.com입니다.
