export const MODE_CONFIGS = {
  rainfall: {
    title: '降雨量 (mm)',
    unit: 'mm',
    stops: [
      { v: 0, c: [110, 140, 115] },   // Dry terrain natural olive-green
      { v: 0.5, c: [120, 210, 255] }, // Light rain
      { v: 5, c: [38, 166, 255] },    // Moderate
      { v: 15, c: [255, 225, 45] },   // Heavy
      { v: 35, c: [255, 136, 0] },    // Very heavy
      { v: 65, c: [239, 35, 60] },    // Torrential
      { v: 100, c: [190, 30, 210] },  // Extreme
    ],
    labels: ['0', '5', '15', '35', '65', '100+'],
    level(v) {
      if (v < 0.5) return { label: '無雨 / 多雲', bg: 'rgba(148,163,184,0.22)', fg: '#cbd5e1' };
      if (v < 5) return { label: '小雨', bg: 'rgba(56,189,248,0.25)', fg: '#7dd3fc' };
      if (v < 15) return { label: '中雨', bg: 'rgba(250,204,21,0.25)', fg: '#fde047' };
      if (v < 35) return { label: '大雨', bg: 'rgba(251,146,60,0.28)', fg: '#fdba74' };
      if (v < 65) return { label: '豪雨', bg: 'rgba(239,68,68,0.28)', fg: '#fca5a5' };
      return { label: '大豪雨以上', bg: 'rgba(192,38,211,0.32)', fg: '#f0abfc' };
    },
  },
  temperature: {
    title: '氣溫 (°C)',
    unit: '°C',
    stops: [
      { v: 0, c: [75, 85, 240] },
      { v: 10, c: [45, 185, 250] },
      { v: 18, c: [52, 211, 153] },
      { v: 24, c: [250, 204, 21] },
      { v: 30, c: [249, 115, 22] },
      { v: 36, c: [220, 38, 38] },
    ],
    labels: ['0°', '10°', '18°', '24°', '30°', '36°+'],
    level(v) {
      if (v < 10) return { label: '寒冷', bg: 'rgba(99,102,241,0.28)', fg: '#a5b4fc' };
      if (v < 18) return { label: '偏涼', bg: 'rgba(56,189,248,0.25)', fg: '#7dd3fc' };
      if (v < 26) return { label: '舒適', bg: 'rgba(52,211,153,0.25)', fg: '#6ee7b7' };
      if (v < 31) return { label: '偏暖', bg: 'rgba(250,204,21,0.25)', fg: '#fde047' };
      return { label: '炎熱', bg: 'rgba(239,68,68,0.28)', fg: '#fca5a5' };
    },
  },
  aqi: {
    title: '空氣品質 (AQI)',
    unit: 'AQI',
    stops: [
      { v: 0, c: [0, 228, 0] },
      { v: 50, c: [170, 235, 30] },
      { v: 100, c: [255, 225, 0] },
      { v: 150, c: [255, 126, 0] },
      { v: 200, c: [235, 30, 30] },
      { v: 300, c: [143, 63, 151] },
    ],
    labels: ['0', '50', '100', '150', '200', '300+'],
    level(v) {
      if (v <= 50) return { label: '良好', bg: 'rgba(34,197,94,0.25)', fg: '#86efac' };
      if (v <= 100) return { label: '普通', bg: 'rgba(250,204,21,0.25)', fg: '#fde047' };
      if (v <= 150) return { label: '對敏感族群不健康', bg: 'rgba(249,115,22,0.28)', fg: '#fdba74' };
      if (v <= 200) return { label: '對所有族群不健康', bg: 'rgba(239,68,68,0.28)', fg: '#fca5a5' };
      if (v <= 300) return { label: '非常不健康', bg: 'rgba(168,85,247,0.28)', fg: '#d8b4fe' };
      return { label: '危害', bg: 'rgba(153,27,27,0.35)', fg: '#fca5a5' };
    },
  },
  uv: {
    title: '紫外線指數 (UVI)',
    unit: 'UVI',
    stops: [
      { v: 0, c: [45, 195, 110] },
      { v: 3, c: [250, 215, 25] },
      { v: 6, c: [255, 130, 20] },
      { v: 8, c: [235, 35, 45] },
      { v: 11, c: [160, 50, 220] },
    ],
    labels: ['0', '3', '6', '8', '11+'],
    level(v) {
      if (v < 3) return { label: '低量級', bg: 'rgba(34,197,94,0.25)', fg: '#86efac' };
      if (v < 6) return { label: '中量級', bg: 'rgba(250,204,21,0.25)', fg: '#fde047' };
      if (v < 8) return { label: '高量級', bg: 'rgba(249,115,22,0.28)', fg: '#fdba74' };
      if (v < 11) return { label: '過量級', bg: 'rgba(239,68,68,0.28)', fg: '#fca5a5' };
      return { label: '危險級', bg: 'rgba(168,85,247,0.3)', fg: '#d8b4fe' };
    },
  },
};

export function sampleModeColor(mode, value) {
  const cfg = MODE_CONFIGS[mode];
  const stops = cfg.stops;
  if (value <= stops[0].v) return stops[0].c;
  const last = stops[stops.length - 1];
  if (value >= last.v) return last.c;

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (value >= a.v && value <= b.v) {
      const t = (value - a.v) / (b.v - a.v);
      return [
        Math.round(a.c[0] + (b.c[0] - a.c[0]) * t),
        Math.round(a.c[1] + (b.c[1] - a.c[1]) * t),
        Math.round(a.c[2] + (b.c[2] - a.c[2]) * t),
      ];
    }
  }
  return last.c;
}

export function getLegendGradientCSS(mode) {
  const stops = MODE_CONFIGS[mode].stops;
  const minV = stops[0].v;
  const maxV = stops[stops.length - 1].v;
  const parts = stops.map((s) => {
    const pct = ((s.v - minV) / (maxV - minV)) * 100;
    return `rgb(${s.c[0]}, ${s.c[1]}, ${s.c[2]}) ${pct.toFixed(1)}%`;
  });
  return `linear-gradient(to right, ${parts.join(', ')})`;
}
