// 일출·일몰 계산. NOAA Solar Calculator의 근사식(평지 지평선, 대기 굴절 0.833도).
// 돌려주는 값은 한국 표준시(UTC+9) 자정부터 센 분. 산 능선이나 골짜기에서는 더 일찍 어두워진다.
const RAD = Math.PI / 180;

export function dayOfYear(y, m, d) {
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 864e5);
}

export function sunTimes(y, m, d, lat, lon) {
  const g = (2 * Math.PI / 365) * (dayOfYear(y, m, d) - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl))
    - Math.tan(lat * RAD) * Math.tan(decl)) / RAD;
  const KST = 540;
  return {
    rise: Math.round(720 - 4 * (lon + ha) - eq + KST),
    set: Math.round(720 - 4 * (lon - ha) - eq + KST),
  };
}

export const hhmm = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.round(min) % 60).padStart(2, '0')}`;

// 90 -> "1시간 30분"
export const span = (min) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h && m ? `${h}시간 ${m}분` : h ? `${h}시간` : `${m}분`;
};
