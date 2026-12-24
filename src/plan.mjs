// 산행 시각 계산. 모든 값은 자정부터 센 분.
import { hhmm, span } from './sun.mjs';

// 산림청·소방청 안전수칙: "일몰 2시간 전 하산하기" (정책브리핑 2024-10-14, 2024-04-16)
export const MARGIN = 120;

// 하산 마감 = 일몰 - 2시간. 돌아설 시각 = 출발과 하산 마감의 한가운데
// (내려가는 데 올라온 만큼 걸린다고 보는, 눈길과 지친 다리에 맞춘 넉넉한 가정).
export function plan(start, sunset) {
  const limit = sunset - MARGIN;
  return { limit, turn: Math.floor((start + limit) / 2), window: limit - start };
}

// 누군가 적어 둔 산행 시간(분)대로 걸었을 때 언제 내려오나.
// trip이 '편도'면 왕복으로 두 배, 밝히지 않았으면 적힌 그대로(가장 유리한 해석)로 본다.
export function judge(start, sunset, minutes, trip = '') {
  const total = trip === '편도' ? minutes * 2 : minutes;
  const down = start + total, limit = sunset - MARGIN;
  return { total, down, over: down - limit, lastStart: limit - total, ok: down <= limit, dark: down > sunset };
}

// 그 산행 시간을 믿을 때 늦어도 출발해야 하는 시각. 하루 안에 안 되면 그렇게 적는다.
export const lastStart = (sunset, total) => (sunset - MARGIN - total < 0 ? '당일 불가' : hhmm(sunset - MARGIN - total));

// 화면에 쓰는 판정: 그 시간을 믿을 때의 출발 마감(last)과, 지금 고른 출발 시각으로 걸었을 때의 결과(note)
export function verdict(start, sunset, minutes, trip = '') {
  const j = judge(start, sunset, minutes, trip);
  const last = lastStart(sunset, j.total);
  if (j.dark) return { level: 'dark', last, note: `${hhmm(j.down)} 하산 · 해 진 뒤` };
  if (!j.ok) return { level: 'late', last, note: `${hhmm(j.down)} 하산 · ${span(j.over)} 늦음` };
  return { level: 'ok', last, note: `${hhmm(j.down)} 하산` };
}

// "1시간 30분 ~ 2시간"
export const range = (min, max) => (min === max ? span(max) : `${span(min)} ~ ${span(max)}`);
