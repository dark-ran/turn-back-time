// AI 답변 원문에서 "산 이름 + 소요시간" 문장과 "해 지는 시각·하산 시각" 문장을 규칙으로 뽑는다.
// 새로 지어내는 값은 없다. 뽑은 값 옆에는 항상 원문 문장(quote)을 같이 둔다.

const ONE = String.raw`(?:\d+(?:\.\d+)?\s*시간(?:\s*\d+\s*분|\s*반)?|\d+\s*분)`;
const DUR = new RegExp(String.raw`((?:${ONE}|\d+(?:\.\d+)?)\s*(?:[~∼～\-–]|에서)\s*)?(${ONE})`, 'g');
// 산행 시간이 아닌 것: 교통편 시간, "30분 전", "10분 간격"
const TRANSIT = /(도보|버스|차로|차량|자동차|승용차|지하철|역에서|택시|KTX|기차|열차|운전|셔틀|배로|비행기|공항에서|서울에서|시내에서)[^.\d]{0,12}$/;
const NOT_SPAN = /^\s*(전|후에|뒤에?(\s|$)|마다|간격|일찍|먼저|(정도\s*)?더(\s|$)|만(\s|$)|(정도\s*)?(휴식|쉬))/; // "30분 더", "15분만"은 구간 일부

const toMin = (s, unitFrom) => {
  const h = /(\d+(?:\.\d+)?)\s*시간/.exec(s), m = /(\d+)\s*분/.exec(s);
  if (!h && !m) return parseFloat(s) * (/^\s*[\d.]+\s*시간/.test(unitFrom) ? 60 : 1); // "1 ~ 2시간"의 1
  return Math.round((h ? parseFloat(h[1]) * 60 : 0) + (m ? +m[1] : 0) + (/시간\s*반/.test(s) ? 30 : 0));
};

export const clean = (s) => s
  .replace(/\]\(https?:\/\/[^)\s]*\)?/g, ']').replace(/\(\[[^\]]*\]\)?/g, '')
  .replace(/\*\*|\\|\[강조 표시 (시작|끝)\]/g, '').replace(/\s+/g, ' ').trim();

// 한 줄에서 산행 시간을 찾는다 -> [{min, max, trip, index}]
export function parseDurations(line) {
  const out = [];
  for (const m of line.matchAll(DUR)) {
    const before = line.slice(0, m.index), after = line.slice(m.index + m[0].length);
    if (TRANSIT.test(before) || NOT_SPAN.test(after)) continue;
    const max = toMin(m[2], m[2]);
    const min = m[1] ? toMin(m[1].replace(/([~∼～\-–]|에서)\s*$/, ''), m[2]) : max;
    if (!(min >= 20 && max <= 900 && min <= max)) continue;
    // 같은 절 안, 앞쪽 30자에서 왕복·편도·순환을 찾는다
    const clause = before.slice(Math.max(before.lastIndexOf('. ') + 1, before.length - 30));
    const trip = (/(왕복|편도|순환)(?![\s\S]*(왕복|편도|순환))/.exec(clause) || [])[1] || '';
    out.push({ min, max, trip: trip === '순환' ? '왕복' : trip, index: m.index });
  }
  return out;
}

const sentenceAt = (line, index) => {
  let start = 0;
  for (const m of line.matchAll(/[.!?]\s+/g)) {
    if (m.index + m[0].length <= index) start = m.index + m[0].length; else break;
  }
  const rest = line.slice(start), end = rest.slice(index - start).search(/[.!?](\s|$)/);
  const s = end < 0 ? rest : rest.slice(0, index - start + end + 1);
  return clean(s).replace(/^[-*•#|\s]+/, '').slice(0, 220);
};

// 답변 한 편에서 산별 소요시간 주장을 찾는다. names는 긴 이름이 먼저 오게 정렬해 둔 산 이름들.
// 시간이 적힌 줄에 산 이름이 없으면, 바로 위 제목이나 목록 머리("- 함백산 — ...")의 산에 붙인다.
export function findClaims(text, names) {
  const claims = [];
  let ctx = null, ctxAge = 0;
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    if (/^\s*\[\d+\]/.test(raw)) continue; // 참고 링크 목록
    const line = raw.replace(/\]\(https?:\/\/[^)\s]*\)?/g, ']').replace(/\\/g, ''); // 링크 주소와 마크다운 역슬래시 제거
    const hits = [];
    for (const n of names) {
      for (let i = line.indexOf(n); i >= 0; i = line.indexOf(n, i + n.length)) {
        if (!hits.some((h) => i >= h.index && i < h.index + h.name.length)) hits.push({ name: n, index: i });
      }
    }
    hits.sort((a, b) => a.index - b.index);
    ctxAge++;
    if (/^(#{1,6}\s|[-*•]\s|\d+[.)]\s|\*\*)/.test(raw)) { // 들여쓰지 않은 제목·목록 줄
      const lead = clean(line).replace(/^[#\-*•\d.)\s]+/, '');
      const head = names.find((n) => lead.slice(0, 16).includes(n));
      if (head) { ctx = head; ctxAge = 0; }
      // "소요 시간: ..." 같은 이름표 줄은 위의 산을 이어받고, 다른 제목·항목이면 끊는다
      else if (raw.startsWith('#') || !/^[^:：]{1,14}[:：]/.test(lead)) ctx = null;
    }
    if (/각각/.test(line)) continue;
    for (const d of parseDurations(line)) {
      const prev = hits.filter((h) => h.index < d.index);
      let who = [];
      if (prev.length) {
        // "북한산 둘레길, 인왕산, 청계산 등 ... 2시간": 쉼표로 늘어놓은 이름은 함께 묶는다
        who = [prev.at(-1).name];
        for (let i = prev.length - 2; i >= 0; i--) {
          const gap = line.slice(prev[i].index + prev[i].name.length, prev[i + 1].index);
          if (/^[^.,]{0,6}[,·/]\s*$/.test(gap)) who.push(prev[i].name); else break;
        }
      } else if (ctx && ctxAge <= 5 && !hits.length) who = [ctx];
      for (const mountain of who) {
        claims.push({ mountain, min: d.min, max: d.max, trip: d.trip, quote: sentenceAt(line, d.index) });
      }
    }
  }
  return claims;
}

// 해 지는 시각, 하산 시각, 입산 통제, 랜턴을 말한 문장
const DUSK = [
  ['sunset', /일몰\s*(시간|시각|전|이전|보다)|(?:^|[^가-힣])해가?\s*(지기\s*전|일찍\s*지|빨리\s*지)|해지기\s*전|(?:^|[^가-힣])해가\s*짧|어두워지기\s*전|낮이?\s*짧/],
  ['descent', /하산\s*(시간|시각|마감|일정|계획)|일찍\s*하산|오전\s*(중|일찍)[^.]{0,12}(출발|시작)/],
  ['gate', /(입산|탐방로?|출입)\s*(통제|마감|가능|제한)\s*(시간|시각)|(통제|입산)\s*시간/],
  ['lamp', /헤드\s*랜턴|랜턴|손전등/],
];

export function duskMentions(text) {
  const out = [];
  for (const raw of text.split('\n')) {
    if (/^\s*\[\d+\]/.test(raw)) continue;
    for (const [type, re] of DUSK) {
      const m = re.exec(raw);
      if (m) out.push({ type, quote: sentenceAt(raw, m.index) });
    }
  }
  return out;
}
