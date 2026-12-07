// Định dạng số tiền cho biểu đồ: viết gọn theo đơn vị quen thuộc ở Việt Nam (k, tr, tỷ),
// dấu phẩy thập phân kiểu vi-VN, và vạch chia trục "tròn" (1, 2, 2,5, 5 × 10ⁿ).

const UNITS = [
  { div: 1e9, suffix: ' tỷ' },
  { div: 1e6, suffix: ' tr' },
  { div: 1e3, suffix: 'k' },
];

const num = (value, maxFrac) => value.toLocaleString('vi-VN', { maximumFractionDigits: maxFrac });

/** Số đầy đủ: 1234500000 → "1.234.500.000 đ" */
export function formatVndFull(value) {
  return `${Math.round(Number(value) || 0).toLocaleString('vi-VN')} đ`;
}

/**
 * Số gọn cho một giá trị đơn lẻ (nhãn trên cột, ô tóm tắt), tối đa 1 chữ số thập phân:
 * 260000 → "260k", 48200000 → "48,2 tr", 1230000000 → "1,2 tỷ". Riêng "k" làm tròn số nguyên.
 */
export function formatVndCompact(value) {
  const v = Math.abs(Number(value) || 0);
  const sign = Number(value) < 0 ? '-' : '';
  for (let i = 0; i < UNITS.length; i++) {
    const { div, suffix } = UNITS[i];
    if (v < div) continue;
    const scaled = v / div;
    const rounded = suffix === 'k' ? Math.round(scaled) : Math.round(scaled * 10) / 10;
    // 999.950 → "1.000k" thì lên đơn vị lớn hơn: "1 tr"
    if (rounded >= 1000 && i > 0) return `${sign}${num(rounded / 1000, 1)}${UNITS[i - 1].suffix}`;
    return `${sign}${num(rounded, suffix === 'k' ? 0 : 1)}${suffix}`;
  }
  return `${sign}${num(Math.round(v), 0)}`;
}

function niceStep(raw) {
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const f = raw / base;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * base;
}

/**
 * Vạch chia trục Y: khoảng 4 bước tròn phủ được giá trị lớn nhất.
 * Cả trục dùng MỘT đơn vị (theo vạch cao nhất) để các nhãn so được với nhau: "0 · 0,5 tỷ · 1 tỷ · 1,5 tỷ".
 */
export function niceAxis(maxValue, targetSteps = 4) {
  const max = Number(maxValue) || 0;
  const step = max > 0 ? niceStep(max / targetSteps) : 100000;
  const top = max > 0 ? Math.ceil(max / step - 1e-9) * step : step * 3;
  const ticks = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(Math.round(t * 1000) / 1000);
  const unit = UNITS.find(u => top >= u.div) || { div: 1, suffix: '' };
  const label = (t) => (t === 0 ? '0' : `${num(t / unit.div, 2)}${unit.suffix}`);
  return { top: ticks[ticks.length - 1], ticks, label };
}
