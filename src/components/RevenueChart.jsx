import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { formatVndCompact, formatVndFull, niceAxis } from '../utils/chartFormat';

const RANGES = [
  { days: 7, label: '7 ngày' },
  { days: 30, label: '30 ngày' },
];
const HEIGHT = 230;
const M = { top: 26, right: 10, bottom: 40, left: 64 }; // trục Y rộng cố định để không giật khi số đổi từ triệu lên tỷ
const BAR_MAX = 24;
const WEEKDAY_LONG = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const fullDate = (iso) => {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return `${WEEKDAY_LONG[d.getDay()]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
};
const sum = (list, key) => list.reduce((acc, p) => acc + (Number(p[key]) || 0), 0);

// Cột: bo 4px ở đầu dữ liệu, vuông ở đường đáy
function columnPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

function Delta({ current, previous, days }) {
  if (!previous) {
    return <span className="rc-delta is-flat"><Minus size={12} /> {current > 0 ? `Chưa có số liệu kỳ trước` : 'Chưa có doanh thu'}</span>;
  }
  const pct = ((current - previous) / previous) * 100;
  const up = pct >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`rc-delta ${up ? 'is-up' : 'is-down'}`} title={`${days} ngày trước: ${formatVndFull(previous)}`}>
      <Icon size={12} aria-label={up ? 'Tăng' : 'Giảm'} /> {up ? '+' : '−'}{Math.abs(pct).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% so với {days} ngày trước
    </span>
  );
}

/**
 * Doanh thu theo ngày: 7 ngày dạng cột, 30 ngày dạng vùng. Kèm số tóm tắt, trục Y vạch tròn
 * (k / tr / tỷ), tooltip số đầy đủ, và bảng dữ liệu ẩn cho trình đọc màn hình.
 * @param {{ daily: {date:string, day:string, amount:number, bookings:number, tickets:number|null}[] }} props
 *        daily sắp cũ → mới, phần tử cuối là hôm nay.
 */
export default function RevenueChart({ daily = [] }) {
  const [days, setDays] = useState(7);
  const [hover, setHover] = useState(null);
  const wrapRef = useRef(null);
  const width = useWidth(wrapRef);

  const canShow30 = daily.length >= 30;
  const range = canShow30 ? days : 7;
  const points = useMemo(() => daily.slice(-range), [daily, range]);
  const previous = useMemo(() => daily.slice(-2 * range, -range), [daily, range]);
  const hasPrevious = previous.length === range;
  const hasTickets = points.some(p => p.tickets != null);

  const total = sum(points, 'amount');
  const prevTotal = hasPrevious ? sum(previous, 'amount') : 0;
  const tickets = sum(points, 'tickets');
  const bookings = sum(points, 'bookings');
  const avg = points.length ? total / points.length : 0;

  const axis = niceAxis(Math.max(0, ...points.map(p => p.amount)));
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = HEIGHT - M.top - M.bottom;
  const band = points.length ? plotW / points.length : 0;
  const yOf = (v) => M.top + plotH - (v / axis.top) * plotH;
  const xMid = (i) => M.left + band * i + band / 2;
  const isBars = range <= 7;
  const lastIdx = points.length - 1;
  const barW = Math.min(BAR_MAX, band * 0.6);

  // 30 ngày: nhãn trục X thưa (mỗi 5 ngày, luôn có hôm nay)
  const showXLabel = (i) => isBars || (lastIdx - i) % 5 === 0;

  const linePts = points.map((p, i) => `${xMid(i).toFixed(1)},${yOf(p.amount).toFixed(1)}`);
  const areaPath = points.length
    ? `M${xMid(0)},${yOf(0)} L${linePts.join(' L')} L${xMid(lastIdx)},${yOf(0)} Z`
    : '';

  const hovered = hover != null ? points[hover] : null;
  // Tooltip đặt cạnh cột/điểm đang trỏ (bên phải, hoặc bên trái nếu ở nửa phải) để không che dữ liệu
  const tipOnLeft = hover != null && xMid(hover) > width / 2;
  const tipStyle = hover == null ? {} : tipOnLeft
    ? { left: xMid(hover) - (isBars ? barW / 2 : 0) - 12, transform: 'translateX(-100%)' }
    : { left: xMid(hover) + (isBars ? barW / 2 : 0) + 12 };

  return (
    <div className="chart-card rc-card">
      <div className="rc-header">
        <div>
          <h3 className="rc-title">Doanh thu {range} ngày gần nhất</h3>
          <p className="rc-sub">Đơn đã thanh toán (đã xác nhận hoặc đã dùng), tính theo ngày giờ Việt Nam</p>
        </div>
        <div className="rc-range" role="group" aria-label="Khoảng thời gian">
          {RANGES.map(r => (
            <button
              key={r.days}
              type="button"
              className={range === r.days ? 'is-active' : ''}
              aria-pressed={range === r.days}
              disabled={r.days === 30 && !canShow30}
              title={r.days === 30 && !canShow30 ? 'Máy chủ chưa trả đủ dữ liệu 30 ngày' : undefined}
              onClick={() => { setDays(r.days); setHover(null); }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rc-kpis">
        <div className="rc-kpi rc-kpi-main">
          <span className="rc-kpi-label">Tổng doanh thu</span>
          <strong title={formatVndFull(total)}>{formatVndCompact(total)}{total >= 1000 ? '' : ' đ'}</strong>
          <Delta current={total} previous={prevTotal} days={range} />
        </div>
        {hasTickets && (
          <div className="rc-kpi">
            <span className="rc-kpi-label">Vé đã bán</span>
            <strong>{tickets.toLocaleString('vi-VN')}</strong>
          </div>
        )}
        <div className="rc-kpi">
          <span className="rc-kpi-label">Số đơn</span>
          <strong>{bookings.toLocaleString('vi-VN')}</strong>
        </div>
        <div className="rc-kpi">
          <span className="rc-kpi-label">Trung bình / ngày</span>
          <strong title={formatVndFull(avg)}>{formatVndCompact(avg)}{avg >= 1000 ? '' : ' đ'}</strong>
        </div>
      </div>

      <div className="rc-plot" ref={wrapRef} onMouseLeave={() => setHover(null)}>
        {width > 0 && points.length > 0 && (
          <svg width={width} height={HEIGHT} role="img"
            aria-label={`Biểu đồ doanh thu ${range} ngày, tổng ${formatVndFull(total)}`}>
            <defs>
              <linearGradient id="rc-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#e11d48" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Lưới ngang mờ + nhãn trục Y */}
            {axis.ticks.map(t => (
              <g key={t}>
                <line x1={M.left} x2={M.left + plotW} y1={yOf(t)} y2={yOf(t)}
                  className={t === 0 ? 'rc-baseline' : 'rc-grid'} />
                <text x={M.left - 10} y={yOf(t)} className="rc-ylabel" textAnchor="end" dominantBaseline="middle">
                  {axis.label(t)}
                </text>
              </g>
            ))}

            {/* Dải nền khi rê chuột */}
            {hover != null && (
              <rect x={M.left + band * hover} y={M.top} width={band} height={plotH} className="rc-hoverband" />
            )}

            {isBars ? points.map((p, i) => {
              const x = xMid(i) - barW / 2;
              if (p.amount <= 0) {
                return <rect key={p.date} x={x} y={yOf(0) - 2} width={barW} height={2} rx={1} className="rc-zero" />;
              }
              const y = yOf(p.amount);
              return (
                <g key={p.date}>
                  <path d={columnPath(x, y, barW, yOf(0) - y)}
                    className={i === lastIdx ? 'rc-bar is-today' : 'rc-bar'}
                    opacity={hover == null || hover === i ? 1 : 0.55} />
                  <text x={xMid(i)} y={y - 8} className="rc-value" textAnchor="middle">{formatVndCompact(p.amount)}</text>
                </g>
              );
            }) : (
              <g>
                <path d={areaPath} fill="url(#rc-area)" />
                <polyline points={linePts.join(' ')} className="rc-line" />
                {hover != null && (
                  <line x1={xMid(hover)} x2={xMid(hover)} y1={M.top} y2={M.top + plotH} className="rc-crosshair" />
                )}
                {[hover ?? lastIdx].map(i => (
                  <circle key={i} cx={xMid(i)} cy={yOf(points[i].amount)} r={4.5} className="rc-dot" />
                ))}
              </g>
            )}

            {/* Nhãn trục X: thứ + ngày */}
            {points.map((p, i) => showXLabel(i) && (
              <text key={p.date} x={xMid(i)} y={M.top + plotH + 16} textAnchor="middle"
                className={i === lastIdx ? 'rc-xlabel is-today' : 'rc-xlabel'}>
                {isBars && <tspan x={xMid(i)}>{i === lastIdx ? 'Hôm nay' : p.day}</tspan>}
                <tspan x={xMid(i)} dy={isBars ? 14 : 0} className="rc-xdate">
                  {!isBars && i === lastIdx ? 'Hôm nay' : ddmm(p.date)}
                </tspan>
              </text>
            ))}

            {/* Vùng bắt rê chuột: cả dải cột, lớn hơn mark */}
            {points.map((p, i) => (
              <rect key={`hit-${p.date}`} x={M.left + band * i} y={M.top} width={band} height={plotH + M.bottom}
                fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} />
            ))}
          </svg>
        )}

        {hovered && (
          <div className="rc-tooltip" style={tipStyle} role="status">
            <div className="rc-tip-date">{fullDate(hovered.date)}{hover === lastIdx ? ' · Hôm nay' : ''}</div>
            <div className="rc-tip-row"><span>Doanh thu</span><b>{formatVndFull(hovered.amount)}</b></div>
            {hovered.tickets != null && <div className="rc-tip-row"><span>Vé</span><b>{hovered.tickets.toLocaleString('vi-VN')}</b></div>}
            <div className="rc-tip-row"><span>Đơn</span><b>{(hovered.bookings || 0).toLocaleString('vi-VN')}</b></div>
            {total > 0 && (
              <div className="rc-tip-row"><span>Tỷ trọng trong kỳ</span>
                <b>{((hovered.amount / total) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%</b>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bảng dữ liệu cho trình đọc màn hình */}
      <table className="rc-sr-only">
        <caption>Doanh thu {range} ngày gần nhất</caption>
        <thead><tr><th>Ngày</th><th>Doanh thu</th><th>Vé</th><th>Đơn</th></tr></thead>
        <tbody>
          {points.map(p => (
            <tr key={p.date}>
              <td>{fullDate(p.date)}</td><td>{formatVndFull(p.amount)}</td>
              <td>{p.tickets ?? '—'}</td><td>{p.bookings || 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
