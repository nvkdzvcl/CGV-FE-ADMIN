import React, { useState, useEffect } from 'react';
import {
  DollarSign, Ticket, Calendar, Users, TrendingUp, TrendingDown, Wallet, Film,
  Flame, RefreshCw, CheckCircle, RotateCcw, AlertOctagon, CheckSquare, Download
} from 'lucide-react';
import { AdminApi, bookingStatusInfo } from '../services/adminApi';
import { exportDashboardReport } from '../services/exportExcel';

const formatVnd = (n) => `${Number(n || 0).toLocaleString('vi-VN')} đ`;

// 1.250.000 -> "1,25 Tr" ; 950.000 -> "950k"
function formatCompactVnd(n) {
  const v = Number(n || 0);
  if (v >= 1e9) return `${(v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} Tỷ`;
  if (v >= 1e6) return `${(v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} Tr`;
  if (v >= 1e3) return `${Math.round(v / 1e3)}k`;
  return `${v}`;
}

function Sparkline({ values, color, label }) {
  if (!values || values.length < 2 || values.every(v => v === 0)) return null;
  const w = 96;
  const h = 32;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * w,
    h - 3 - ((v - min) / span) * (h - 6),
  ]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const gid = `spark-${color.replace('#', '')}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${h} ${line} ${w},${h}`} fill={`url(#${gid})`} />
      <polyline points={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.6" fill={color} />
    </svg>
  );
}

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [recentBookings, setRecentBookings] = useState([]);
  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [exportError, setExportError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setLoadError('');
    // Mỗi phần tải độc lập: một service lỗi không làm cả trang kẹt ở trạng thái đang tải
    const [statsRes, bookingsRes, moviesRes] = await Promise.allSettled([
      AdminApi.getDashboardStats(),
      AdminApi.searchBookings('', 0, 8),
      AdminApi.getMovies()
    ]);
    if (statsRes.status === 'fulfilled') {
      setStats(statsRes.value);
    } else {
      setLoadError(statsRes.reason?.message || 'Không tải được số liệu thống kê.');
    }
    if (bookingsRes.status === 'fulfilled') setRecentBookings(bookingsRes.value.slice(0, 8));
    if (moviesRes.status === 'fulfilled') setMovies(moviesRes.value.slice(0, 4));
    setLoading(false);
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (!stats) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--admin-text-muted)' }}>
        {loadError ? (
          <>
            <div style={{ color: '#f87171', marginBottom: 12 }}>
              Không tải được số liệu thống kê: {loadError}
            </div>
            <button className="btn-admin-secondary" onClick={loadDashboard} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> Thử lại
            </button>
          </>
        ) : 'Đang nạp dữ liệu thống kê tổng quan từ Backend Service...'}
      </div>
    );
  }

  const breakdown = stats.statusBreakdown || {};
  const weekAmounts = (stats.weeklyRevenue || []).map(w => Number(w.amount || 0));
  // Dữ liệu tuần sắp theo ngày tăng dần, phần tử cuối là hôm nay (giờ VN)
  const todayAmt = weekAmounts.length ? weekAmounts[weekAmounts.length - 1] : 0;
  const yesterdayAmt = weekAmounts.length > 1 ? weekAmounts[weekAmounts.length - 2] : 0;
  const dayChange = yesterdayAmt > 0 ? ((todayAmt - yesterdayAmt) / yesterdayAmt) * 100 : null;
  const occupancyPct = stats.occupancySeats?.total
    ? (stats.occupancySeats.sold / stats.occupancySeats.total) * 100
    : null;
  const weekMax = Math.max(1, ...weekAmounts);

  const handleExportReport = async () => {
    setExportError('');
    try {
      await exportDashboardReport(stats);
    } catch (err) {
      setExportError('Không thể xuất báo cáo: ' + (err.message || 'Lỗi không xác định'));
    }
  };

  return (
    <div className="dashboard-page">
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        {exportError && (
          <span role="alert" style={{ color: '#f87171', fontSize: '0.85rem' }}>{exportError}</span>
        )}
        <button className="btn-admin-secondary" onClick={handleExportReport} title="Xuất báo cáo thống kê ra Excel">
          <Download size={14} /> Xuất báo cáo Excel
        </button>
      </div>
      {/* KPI Cards Grid */}
      <div className="dashboard-kpi-grid">
        <div className="kpi-card kpi-card-v2">
          <div className="kpi-top">
            <span className="kpi-label">Doanh thu hôm nay</span>
            <span className="kpi-icon-box" style={{ background: 'rgba(225, 29, 72, 0.15)', color: '#f43f5e' }}><DollarSign size={18} /></span>
          </div>
          <div className="kpi-value">{formatVnd(stats.revenueToday)}</div>
          <div className="kpi-bottom">
            <span className="kpi-sub">
              {dayChange === null ? 'Hôm qua chưa có doanh thu' : (
                <>
                  <span className={`kpi-delta ${dayChange >= 0 ? 'up' : 'down'}`}>
                    {dayChange >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                    {dayChange >= 0 ? '+' : ''}{dayChange.toFixed(1)}%
                  </span>
                  so với hôm qua
                </>
              )}
            </span>
            <Sparkline values={weekAmounts} color="#f43f5e" label="Doanh thu 7 ngày" />
          </div>
        </div>

        <div className="kpi-card kpi-card-v2">
          <div className="kpi-top">
            <span className="kpi-label">Tổng doanh thu hệ thống</span>
            <span className="kpi-icon-box" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}><Wallet size={18} /></span>
          </div>
          <div className="kpi-value">{formatVnd(stats.revenueTotal)}</div>
          <div className="kpi-bottom">
            <span className="kpi-sub">
              7 ngày qua: <strong>{formatCompactVnd(stats.revenueThisWeek)}</strong> · {Number(stats.ticketsSoldTotal || 0).toLocaleString('vi-VN')} vé đã bán
            </span>
          </div>
        </div>

        <div className="kpi-card kpi-card-v2">
          <div className="kpi-top">
            <span className="kpi-label">Suất chiếu hôm nay</span>
            <span className="kpi-icon-box" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#34d399' }}><Calendar size={18} /></span>
          </div>
          <div className="kpi-value">{Number(stats.activeShowtimes ?? 0).toLocaleString('vi-VN')} <span className="kpi-unit">suất</span></div>
          <div className="kpi-bottom">
            <span className="kpi-sub">
              <Ticket size={13} /> {Number(stats.ticketsSoldToday || 0).toLocaleString('vi-VN')} vé bán hôm nay
            </span>
          </div>
        </div>

        <div className="kpi-card kpi-card-v2">
          <div className="kpi-top">
            <span className="kpi-label">Tỷ lệ lấp đầy ghế hôm nay</span>
            <span className="kpi-icon-box" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}><Users size={18} /></span>
          </div>
          <div className="kpi-value">{occupancyPct === null ? '—' : `${occupancyPct.toFixed(1)}%`}</div>
          <div className="kpi-bottom" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
            <div className="kpi-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={occupancyPct ?? 0} aria-label="Tỷ lệ lấp đầy">
              <div style={{ width: `${Math.min(100, occupancyPct ?? 0)}%` }} />
            </div>
            <span className="kpi-sub">
              {stats.occupancySeats?.total
                ? `${stats.occupancySeats.sold.toLocaleString('vi-VN')} / ${stats.occupancySeats.total.toLocaleString('vi-VN')} ghế đã bán`
                : 'Chưa có suất chiếu hôm nay'}
            </span>
          </div>
        </div>
      </div>

      {/* Booking Status Distribution Bar */}
      <div style={{
        background: 'var(--admin-bg-card)', border: '1px solid var(--admin-border)',
        borderRadius: 'var(--radius-lg)', padding: '14px 20px', marginBottom: 24,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12
      }}>
        <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff' }}>
          Phân bố trạng thái đơn vé thực tế:
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <span className="status-pill success" style={{ gap: 6 }}>
            <CheckCircle size={14} /> ĐÃ XÁC NHẬN: <strong>{breakdown.CONFIRMED || 0}</strong>
          </span>
          <span className="status-pill info" style={{ gap: 6 }}>
            <CheckSquare size={14} /> ĐÃ SOÁT VÉ (USED): <strong>{breakdown.USED || 0}</strong>
          </span>
          <span className="status-pill danger" style={{ gap: 6 }}>
            <RotateCcw size={14} /> ĐÃ HOÀN VÉ: <strong>{breakdown.REFUNDED || 0}</strong>
          </span>
          <span className="status-pill warning" style={{ gap: 6 }}>
            <AlertOctagon size={14} /> HẾT HẠN / HỦY: <strong>{breakdown.CANCELLED || 0}</strong>
          </span>
        </div>
      </div>

      {/* 2-Column: Revenue Chart + Top Movies */}
      <div className="dashboard-2col">
        {/* Weekly Revenue Bar Graph */}
        <div className="chart-card">
          <div className="chart-card-header">
            <div>
              <h3 style={{ fontSize: '1.1rem', color: '#fff' }}>Doanh Thu 7 Ngày Gần Nhất</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)' }}>
                Đồng bộ trực tiếp từ Database PostgreSQL của BookingService
              </p>
            </div>
            <span className="status-pill success">API Live Analytics</span>
          </div>

          <div className="revenue-bars">
            {stats.weeklyRevenue?.map((item, idx) => {
              const amt = Number(item.amount || 0);
              const pct = amt > 0 ? Math.max(4, (amt / weekMax) * 100) : 0;
              return (
                <div key={idx} className="bar-col">
                  <span className="bar-amount">
                    {item.amount > 0 ? formatCompactVnd(item.amount) : '0'}
                  </span>
                  <div
                    className="bar-fill"
                    style={{ height: `${pct}%` }}
                    title={`Doanh thu: ${Number(item.amount || 0).toLocaleString('vi-VN')} đ (${item.count || 0} đơn)`}
                  />
                  <span className="bar-day">{item.day}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Grossing Movies */}
        <div className="chart-card">
          <div className="chart-card-header">
            <h3 style={{ fontSize: '1.1rem', color: '#fff', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Flame size={18} color="var(--admin-primary)" />
              Top Phim Doanh Thu Cao Nhất
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {stats.topMovies && stats.topMovies.length > 0 ? (
              stats.topMovies.map((m, idx) => (
                <div key={m.movieId || idx} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {m.posterUrl ? (
                    <img src={m.posterUrl} alt={m.movieTitle} style={{ width: 38, height: 50, borderRadius: 6, objectFit: 'cover' }} />
                  ) : (
                    <span style={{ width: 38, height: 50, borderRadius: 6, background: 'var(--admin-bg-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--admin-text-muted)' }}>
                      <Film size={16} />
                    </span>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {m.movieTitle}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--admin-primary-hover)', fontWeight: 600, marginTop: 2 }}>
                      {Number(m.totalAmount || 0).toLocaleString('vi-VN')} đ • {m.bookingCount} vé
                    </div>
                  </div>
                  <span className="status-pill info">#{idx + 1}</span>
                </div>
              ))
            ) : (
              movies.map((m, idx) => (
                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {m.posterUrl ? (
                    <img src={m.posterUrl} alt={m.title} style={{ width: 38, height: 50, borderRadius: 6, objectFit: 'cover' }} />
                  ) : (
                    <span style={{ width: 38, height: 50, borderRadius: 6, background: 'var(--admin-bg-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--admin-text-muted)' }}>
                      <Film size={16} />
                    </span>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {m.title}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--admin-text-muted)', marginTop: 2 }}>
                      {m.genre} • {m.duration}p
                    </div>
                  </div>
                  <span className="status-pill info">#{idx + 1}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Bookings Feed */}
      <div className="table-panel">
        <div className="table-toolbar">
          <h3 style={{ fontSize: '1.05rem', color: '#fff' }}>Đơn Đặt Vé Gần Đây (Real-time Stream)</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)' }}>
              Đồng bộ trực tiếp qua Kong API Gateway / Booking Service
            </span>
            <button className="btn-admin-secondary" onClick={loadDashboard} title="Làm mới">
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
            </button>
          </div>
        </div>

        <div className="table-responsive">
          <table className="admin-data-table">
            <thead>
              <tr>
                <th>Mã Đơn</th>
                <th>Khách Hàng (Tên/SĐT/Email)</th>
                <th>Phim</th>
                <th>Rạp & Phòng</th>
                <th>Ghế</th>
                <th>Tổng Tiền</th>
                <th>Trạng Thái</th>
              </tr>
            </thead>
            <tbody>
              {recentBookings.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '24px 0', color: 'var(--admin-text-muted)' }}>
                    Chưa có đơn vé gần đây.
                  </td>
                </tr>
              ) : (
                recentBookings.map(b => (
                  <tr key={b.id}>
                    <td>
                      <code style={{ fontSize: '0.82rem', color: '#e2e8f0', fontWeight: 600 }}>
                        {String(b.id).length > 10 ? `${String(b.id).substring(0, 8)}...` : b.id}
                      </code>
                    </td>
                    <td>
                      <strong style={{ color: '#fff' }}>{b.userName || b.userEmail || 'Thành viên'}</strong>
                      {b.userPhone && <div style={{ fontSize: '0.75rem', color: 'var(--admin-primary-hover)' }}>{b.userPhone}</div>}
                      {b.userName && b.userEmail && <div style={{ fontSize: '0.72rem', color: 'var(--admin-text-muted)' }}>{b.userEmail}</div>}
                      {!b.userEmail && b.userId && <div style={{ fontSize: '0.72rem', color: 'var(--admin-text-muted)' }}>ID: {b.userId}</div>}
                    </td>
                    <td><strong style={{ color: '#fff' }}>{b.movieTitle}</strong></td>
                    <td>{b.cinemaName} • {b.roomName}</td>
                    <td><span className="badge-tag">{Array.isArray(b.seats) ? b.seats.join(', ') : b.seats}</span></td>
                    <td>{Number(b.totalAmount || 0).toLocaleString('vi-VN')}đ</td>
                    <td>
                      <span className={`status-pill ${bookingStatusInfo(b.rawStatus).tone}`}>
                        {bookingStatusInfo(b.rawStatus).label}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}