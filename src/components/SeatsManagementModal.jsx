/**
 * SeatsManagementModal.jsx
 * Sơ đồ ghế phòng chiếu: panel thao tác bên trái (chú giải, thao tác hàng loạt, thêm ghế theo vùng)
 * và sơ đồ lớn bên phải. Ghế đặt đúng cột theo số ghế nên chỗ trống (lối đi) hiện đúng vị trí.
 * Chọn ghế: bấm, kéo chuột qua nhiều ghế, hoặc bấm nhãn hàng để chọn cả hàng.
 * Mọi thao tác lưu ngay lên backend; chỉ ghế backend xác nhận mới được cập nhật trên sơ đồ.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X, Plus, Trash2, CheckCircle, AlertCircle, Download, RefreshCw, Wrench, Lock, Check, Power,
} from 'lucide-react';
import { AdminApi } from '../services/adminApi';
import { exportSeatsToExcel } from '../services/exportExcel';
import { confirmDialog } from '../services/confirmService';
import '../styles/admin-seatmap.css';

const DEFAULT_SEAT_TYPES = [
  { name: 'NORMAL', surcharge: 0 },
  { name: 'VIP', surcharge: 15000 },
  { name: 'SWEETBOX', surcharge: 30000 },
];

const TYPE_LABEL = { NORMAL: 'Ghế thường', VIP: 'Ghế VIP', SWEETBOX: 'Ghế Sweetbox (đôi)' };
const KNOWN_TYPES = new Set(['NORMAL', 'VIP', 'SWEETBOX']);
const SWATCH = {
  NORMAL: { border: '#475569', bg: 'rgba(71,85,105,0.35)' },
  VIP: { border: '#f59e0b', bg: 'rgba(245,158,11,0.28)' },
  SWEETBOX: { border: '#ec4899', bg: 'rgba(236,72,153,0.28)' },
  OTHER: { border: '#22d3ee', bg: 'rgba(34,211,238,0.2)' },
};
const MAX_BULK_SEATS = 400;

const formatVnd = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
const typeClass = (t) => (KNOWN_TYPES.has(t) ? t : 'OTHER');
const typeLabel = (t) => TYPE_LABEL[t] || `Loại ${t}`;
const isBooked = (s) => s.status === 'BOOKED' || s.bookingCount > 0;
const isMaintenance = (s) => s.status === 'MAINTENANCE' || s.status === 'BROKEN' || s.isActive === false;

function matchesFilter(seat, filter) {
  if (filter === 'ALL') return true;
  if (filter === 'MAINTENANCE') return isMaintenance(seat);
  if (filter === 'BOOKED') return isBooked(seat);
  return (seat.seatType || 'NORMAL') === filter;
}

export default function SeatsManagementModal({ room, cinemaName, onClose }) {
  const [seats, setSeats] = useState([]);
  const [seatTypes, setSeatTypes] = useState(DEFAULT_SEAT_TYPES);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [filter, setFilter] = useState('ALL');
  const [targetType, setTargetType] = useState('VIP');
  const [region, setRegion] = useState({ rowFrom: 'A', rowTo: 'A', colFrom: 1, colTo: 12, seatType: 'NORMAL' });
  const dragRef = useRef(null);
  const noticeTimer = useRef(null);

  const showNotice = useCallback((type, message) => {
    clearTimeout(noticeTimer.current);
    setNotice({ type, message });
    noticeTimer.current = setTimeout(() => setNotice(null), type === 'error' ? 7000 : 4000);
  }, []);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  const roomId = room?.id;
  const loadSeats = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    try {
      const data = await AdminApi.getRoomSeats(roomId);
      setSeats(Array.isArray(data) ? data : (data?.data || []));
      setSelected(new Set());
    } catch (err) {
      showNotice('error', 'Lỗi tải sơ đồ ghế: ' + err.message);
    } finally {
      setLoading(false);
    }
  }, [roomId, showNotice]);

  useEffect(() => { loadSeats(); }, [loadSeats]);

  useEffect(() => {
    let cancelled = false;
    AdminApi.getSeatTypes()
      .then((list) => { if (!cancelled && Array.isArray(list) && list.length) setSeatTypes(list); })
      .catch(() => { /* giữ danh mục mặc định */ });
    return () => { cancelled = true; };
  }, []);

  // Kết thúc kéo chọn khi thả chuột ở bất kỳ đâu
  useEffect(() => {
    const stop = () => { dragRef.current = null; };
    window.addEventListener('mouseup', stop);
    return () => window.removeEventListener('mouseup', stop);
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  // ── Bố cục lưới ──
  const layout = useMemo(() => {
    const rowLabels = [...new Set(seats.map(s => s.rowLabel || 'A'))].sort((a, b) => a.localeCompare(b));
    const maxCol = Math.max(1, ...seats.map(s => Number(s.columnNumber) || 1));
    return { rowLabels, maxCol };
  }, [seats]);

  const stats = useMemo(() => {
    const byType = {};
    let maintenance = 0;
    let booked = 0;
    seats.forEach(s => {
      const t = s.seatType || 'NORMAL';
      byType[t] = (byType[t] || 0) + 1;
      if (isMaintenance(s)) maintenance += 1;
      if (isBooked(s)) booked += 1;
    });
    return { byType, maintenance, booked };
  }, [seats]);

  const legendTypes = useMemo(() => {
    const names = new Set([...seatTypes.map(t => t.name), ...Object.keys(stats.byType)]);
    return [...names];
  }, [seatTypes, stats.byType]);

  // ── Chọn ghế ──
  const selectable = (s) => !isBooked(s);

  const setSeatSelected = (id, on) => {
    setSelected(prev => {
      if (prev.has(id) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  };

  const onSeatMouseDown = (seat, e) => {
    if (e.button !== 0 || !selectable(seat) || saving) return;
    const mode = !selected.has(seat.id);
    dragRef.current = { mode };
    setSeatSelected(seat.id, mode);
  };

  const onSeatMouseEnter = (seat) => {
    if (dragRef.current && selectable(seat)) setSeatSelected(seat.id, dragRef.current.mode);
  };

  // Bàn phím (Enter/Space) tạo click với detail = 0; chuột đã xử lý ở mousedown
  const onSeatClick = (seat, e) => {
    if (e.detail === 0 && selectable(seat)) setSeatSelected(seat.id, !selected.has(seat.id));
  };

  const toggleRow = (rowLabel) => {
    const ids = seats.filter(s => s.rowLabel === rowLabel && selectable(s) && matchesFilter(s, filter)).map(s => s.id);
    if (!ids.length) return;
    const allOn = ids.every(id => selected.has(id));
    setSelected(prev => {
      const next = new Set(prev);
      ids.forEach(id => (allOn ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelected(new Set(seats.filter(s => selectable(s) && matchesFilter(s, filter)).map(s => s.id)));
  };

  // ── Thao tác hàng loạt: chỉ cập nhật ghế backend đã nhận ──
  const runBulk = async (actionLabel, call, applyLocal) => {
    const ids = [...selected];
    if (!ids.length) return;
    setSaving(true);
    const okIds = new Set();
    let lastError = '';
    for (const id of ids) {
      try {
        await call(id);
        okIds.add(id);
      } catch (err) {
        lastError = err?.message || 'Lỗi không xác định';
      }
    }
    if (okIds.size) setSeats(prev => applyLocal(prev, okIds));
    const failed = ids.length - okIds.size;
    if (failed === 0) {
      showNotice('success', `${actionLabel}: ${okIds.size} ghế.`);
      setSelected(new Set());
    } else {
      // Giữ lại các ghế lỗi trong vùng chọn để thử lại
      setSelected(new Set(ids.filter(id => !okIds.has(id))));
      showNotice('error', `${actionLabel}: ${okIds.size} ghế thành công, ${failed} ghế lỗi — ${lastError}`);
    }
    setSaving(false);
  };

  const handleChangeType = () => runBulk(
    `Đổi sang ${typeLabel(targetType)}`,
    (id) => AdminApi.updateSeat(id, { seatType: targetType }),
    (prev, ok) => prev.map(s => (ok.has(s.id) ? { ...s, seatType: targetType } : s)),
  );

  const handleSetMaintenance = () => runBulk(
    'Đặt bảo trì (tạm ngừng bán)',
    (id) => AdminApi.updateSeatStatus(id, false),
    (prev, ok) => prev.map(s => (ok.has(s.id) ? { ...s, status: 'MAINTENANCE', isActive: false } : s)),
  );

  const handleSetActive = () => runBulk(
    'Mở bán lại',
    (id) => AdminApi.updateSeatStatus(id, true),
    (prev, ok) => prev.map(s => (ok.has(s.id) ? { ...s, status: 'ACTIVE', isActive: true } : s)),
  );

  const handleDelete = async () => {
    if (!selected.size) return;
    const ok = await confirmDialog({
      title: 'Gỡ ghế khỏi sơ đồ',
      message: `Gỡ ${selected.size} ghế khỏi sơ đồ phòng chiếu? Chỉ dùng khi tháo ghế để tạo lối đi. Muốn tạm ngừng bán thì dùng "Bảo trì".`,
      confirmText: 'Gỡ ghế',
    });
    if (!ok) return;
    await runBulk(
      'Gỡ ghế khỏi sơ đồ',
      (id) => AdminApi.deleteSeat(id),
      (prev, okIds) => prev.filter(s => !okIds.has(s.id)),
    );
  };

  // ── Thêm ghế theo vùng ──
  const regionPlan = useMemo(() => {
    const rf = (region.rowFrom || '').toUpperCase();
    const rt = (region.rowTo || '').toUpperCase();
    const cf = Number(region.colFrom);
    const ct = Number(region.colTo);
    if (!/^[A-Z]$/.test(rf) || !/^[A-Z]$/.test(rt)) return { error: 'Hàng phải là một chữ cái A–Z.' };
    if (rf > rt) return { error: 'Hàng bắt đầu phải đứng trước hàng kết thúc.' };
    if (!Number.isInteger(cf) || !Number.isInteger(ct) || cf < 1 || ct > 99) return { error: 'Số ghế trong khoảng 1–99.' };
    if (cf > ct) return { error: 'Số ghế bắt đầu phải nhỏ hơn hoặc bằng số kết thúc.' };
    const existing = new Set(seats.map(s => `${s.rowLabel}${s.columnNumber}`));
    const toCreate = [];
    let skipped = 0;
    for (let r = rf.charCodeAt(0); r <= rt.charCodeAt(0); r++) {
      const rowLabel = String.fromCharCode(r);
      for (let c = cf; c <= ct; c++) {
        if (existing.has(`${rowLabel}${c}`)) { skipped += 1; continue; }
        toCreate.push({ rowLabel, columnNumber: c, label: `${rowLabel}${c}`, seatType: region.seatType, status: 'ACTIVE' });
      }
    }
    if (toCreate.length > MAX_BULK_SEATS) return { error: `Tối đa ${MAX_BULK_SEATS} ghế mỗi lần.` };
    return { toCreate, skipped };
  }, [region, seats]);

  const handleAddRegion = async () => {
    if (regionPlan.error || !regionPlan.toCreate.length) return;
    setSaving(true);
    try {
      const results = await AdminApi.addSeats(room.id, regionPlan.toCreate);
      const failed = (results || []).filter(r => r && r.error);
      const created = regionPlan.toCreate.length - failed.length;
      await loadSeats();
      if (failed.length) {
        showNotice('error', `Đã thêm ${created} ghế, ${failed.length} ghế lỗi — ${failed[0].error}`);
      } else {
        showNotice('success', `Đã thêm ${created} ghế${regionPlan.skipped ? ` (bỏ qua ${regionPlan.skipped} ghế đã có)` : ''}.`);
      }
    } catch (err) {
      showNotice('error', 'Lỗi thêm ghế: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const setRegionField = (key, value) => setRegion(prev => ({ ...prev, [key]: value }));
  const nothingSelected = selected.size === 0 || saving;

  return (
    <div className="modal-admin-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <div className="modal-admin-window seatmap-window" role="dialog" aria-modal="true" aria-labelledby="seatmap-title">
        <div className="modal-admin-header">
          <div>
            <h3 id="seatmap-title" style={{ color: '#fff', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 10 }}>
              Sơ đồ ghế — {room?.name}
              {room?.format && (
                <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: 999, background: 'var(--admin-primary-light)', color: '#fda4af', fontWeight: 700 }}>
                  {room.format}
                </span>
              )}
            </h3>
            <p style={{ color: 'var(--admin-text-muted)', fontSize: '0.8rem', marginTop: 3 }}>
              {cinemaName ? `${cinemaName} · ` : ''}{seats.length} ghế · {layout.rowLabels.length} hàng
            </p>
          </div>
          <button onClick={onClose} disabled={saving} style={{ color: 'var(--admin-text-muted)' }} aria-label="Đóng">
            <X size={20} />
          </button>
        </div>

        <div className="seatmap-body">
          {/* ── Panel trái ── */}
          <aside className="seatmap-panel">
            <section className="seatmap-section">
              <div className="seatmap-section-title">
                Chú giải
                {filter !== 'ALL' && (
                  <button className="seatmap-btn" style={{ padding: '2px 8px', fontSize: '0.7rem' }} onClick={() => setFilter('ALL')}>
                    Hiện tất cả
                  </button>
                )}
              </div>
              {legendTypes.map(name => {
                const sw = SWATCH[typeClass(name)];
                return (
                  <button key={name} type="button"
                    className={`seatmap-legend-item ${filter === name ? 'active' : ''}`}
                    onClick={() => setFilter(f => (f === name ? 'ALL' : name))}
                    title="Bấm để làm nổi bật loại ghế này">
                    <span className="seatmap-swatch" style={{ border: `1.5px solid ${sw.border}`, background: sw.bg }} />
                    {typeLabel(name)}
                    <span className="count">{stats.byType[name] || 0}</span>
                  </button>
                );
              })}
              <button type="button" className={`seatmap-legend-item ${filter === 'MAINTENANCE' ? 'active' : ''}`}
                onClick={() => setFilter(f => (f === 'MAINTENANCE' ? 'ALL' : 'MAINTENANCE'))}>
                <span className="seatmap-swatch" style={{ border: '1.5px dashed #f59e0b', color: '#fbbf24' }}><Wrench size={10} /></span>
                Bảo trì / tạm ngừng bán
                <span className="count">{stats.maintenance}</span>
              </button>
              <button type="button" className={`seatmap-legend-item ${filter === 'BOOKED' ? 'active' : ''}`}
                onClick={() => setFilter(f => (f === 'BOOKED' ? 'ALL' : 'BOOKED'))}>
                <span className="seatmap-swatch" style={{ border: '1.5px solid #ef4444', color: '#f87171' }}><Lock size={10} /></span>
                Đã có vé (không sửa được)
                <span className="count">{stats.booked}</span>
              </button>
            </section>

            <section className="seatmap-section">
              <div className="seatmap-section-title">
                Thao tác hàng loạt
                <span className="seatmap-selected-count">{selected.size} đang chọn</span>
              </div>
              <div className="seatmap-hint">Bấm hoặc kéo chuột qua các ghế; bấm nhãn hàng để chọn cả hàng.</div>
              <div className="seatmap-btn-row">
                <button className="seatmap-btn" onClick={selectAllVisible} disabled={saving || !seats.length}>Chọn tất cả</button>
                <button className="seatmap-btn" onClick={() => setSelected(new Set())} disabled={nothingSelected}>Bỏ chọn</button>
              </div>
              <div className="seatmap-field">
                <label htmlFor="seatmap-target-type">Đổi sang loại ghế</label>
                <select id="seatmap-target-type" value={targetType} onChange={e => setTargetType(e.target.value)}>
                  {seatTypes.map(t => (
                    <option key={t.name} value={t.name}>
                      {typeLabel(t.name)}{t.surcharge ? ` (+${formatVnd(t.surcharge)})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <button className="seatmap-btn primary block" onClick={handleChangeType} disabled={nothingSelected}>
                <Check size={14} /> Áp dụng cho ghế đang chọn
              </button>
              <div className="seatmap-btn-row">
                <button className="seatmap-btn warn" onClick={handleSetMaintenance} disabled={nothingSelected}
                  title="Giữ ô ghế trên sơ đồ nhưng tạm ngừng bán vé">
                  <Wrench size={13} /> Bảo trì
                </button>
                <button className="seatmap-btn ok" onClick={handleSetActive} disabled={nothingSelected}
                  title="Mở bán lại ghế đang bảo trì">
                  <Power size={13} /> Mở bán lại
                </button>
              </div>
              <button className="seatmap-btn danger block" onClick={handleDelete} disabled={nothingSelected}
                title="Gỡ hẳn ghế khỏi sơ đồ (tạo lối đi)">
                <Trash2 size={13} /> Gỡ ghế khỏi sơ đồ
              </button>
            </section>

            <section className="seatmap-section">
              <div className="seatmap-section-title">Thêm ghế theo vùng</div>
              <div className="seatmap-field">
                <label>Hàng</label>
                <div className="seatmap-range">
                  <input aria-label="Hàng từ" maxLength={1} value={region.rowFrom}
                    onChange={e => setRegionField('rowFrom', e.target.value.toUpperCase())} />
                  <span>đến</span>
                  <input aria-label="Hàng đến" maxLength={1} value={region.rowTo}
                    onChange={e => setRegionField('rowTo', e.target.value.toUpperCase())} />
                </div>
              </div>
              <div className="seatmap-field">
                <label>Số ghế</label>
                <div className="seatmap-range">
                  <input aria-label="Số ghế từ" type="number" min={1} max={99} value={region.colFrom}
                    onChange={e => setRegionField('colFrom', e.target.value)} />
                  <span>đến</span>
                  <input aria-label="Số ghế đến" type="number" min={1} max={99} value={region.colTo}
                    onChange={e => setRegionField('colTo', e.target.value)} />
                </div>
              </div>
              <div className="seatmap-field">
                <label htmlFor="seatmap-region-type">Loại ghế</label>
                <select id="seatmap-region-type" value={region.seatType} onChange={e => setRegionField('seatType', e.target.value)}>
                  {seatTypes.map(t => <option key={t.name} value={t.name}>{typeLabel(t.name)}</option>)}
                </select>
              </div>
              <div className="seatmap-hint" style={{ color: regionPlan.error ? '#f87171' : undefined }}>
                {regionPlan.error
                  || (regionPlan.toCreate.length
                    ? `Sẽ tạo ${regionPlan.toCreate.length} ghế${regionPlan.skipped ? `, bỏ qua ${regionPlan.skipped} ghế đã có` : ''}.`
                    : 'Tất cả ghế trong vùng này đã có.')}
              </div>
              <button className="seatmap-btn block" style={{ borderStyle: 'dashed' }} onClick={handleAddRegion}
                disabled={saving || !!regionPlan.error || !regionPlan.toCreate?.length}>
                <Plus size={14} /> Thêm vùng ghế
              </button>
            </section>

            <div className="seatmap-btn-row" style={{ marginTop: 'auto' }}>
              <button className="seatmap-btn" onClick={() => exportSeatsToExcel(seats, room?.name)} disabled={!seats.length}>
                <Download size={14} /> Xuất Excel
              </button>
              <button className="seatmap-btn" onClick={loadSeats} disabled={loading || saving}>
                <RefreshCw size={14} className={loading ? 'spin' : ''} /> Tải lại
              </button>
            </div>
          </aside>

          {/* ── Sơ đồ ── */}
          <div className="seatmap-stage">
            {notice && (
              <div className={`seatmap-notice ${notice.type}`} role="status">
                {notice.type === 'success' ? <CheckCircle size={15} /> : <AlertCircle size={15} />}
                {notice.message}
              </div>
            )}

            {loading && !seats.length ? (
              <div className="seatmap-empty">Đang tải sơ đồ ghế...</div>
            ) : !seats.length ? (
              <div className="seatmap-empty">
                Phòng chưa có ghế.<br />Dùng "Thêm ghế theo vùng" ở bên trái để tạo sơ đồ.
              </div>
            ) : (
              <div className="seatmap-inner">
                <div className="seatmap-screen">MÀN HÌNH</div>
                <div className="seatmap-grid"
                  style={{ gridTemplateColumns: `30px repeat(${layout.maxCol}, 42px) 30px` }}>
                  {layout.rowLabels.map((rowLabel, ri) => (
                    <React.Fragment key={rowLabel}>
                      <button type="button" className="seatmap-rowlabel" style={{ gridColumn: 1, gridRow: ri + 1 }}
                        onClick={() => toggleRow(rowLabel)} title={`Chọn cả hàng ${rowLabel}`}>
                        {rowLabel}
                      </button>
                      <button type="button" className="seatmap-rowlabel" style={{ gridColumn: layout.maxCol + 2, gridRow: ri + 1 }}
                        onClick={() => toggleRow(rowLabel)} title={`Chọn cả hàng ${rowLabel}`}>
                        {rowLabel}
                      </button>
                    </React.Fragment>
                  ))}
                  {seats.map(seat => {
                    const booked = isBooked(seat);
                    const maint = isMaintenance(seat);
                    const on = selected.has(seat.id);
                    const sType = seat.seatType || 'NORMAL';
                    const classes = ['seat', `type-${typeClass(sType)}`];
                    if (maint) classes.push('maintenance');
                    if (booked) classes.push('booked');
                    if (on) classes.push('selected');
                    if (!matchesFilter(seat, filter)) classes.push('dimmed');
                    return (
                      <button
                        key={seat.id}
                        type="button"
                        className={classes.join(' ')}
                        style={{
                          gridColumn: (Number(seat.columnNumber) || 1) + 1,
                          gridRow: layout.rowLabels.indexOf(seat.rowLabel || 'A') + 1,
                        }}
                        aria-pressed={on}
                        title={`${seat.label} · ${typeLabel(sType)}${maint ? ' · Bảo trì' : ''}${booked ? ' · Đã có vé, không sửa được' : ''}`}
                        onMouseDown={(e) => onSeatMouseDown(seat, e)}
                        onMouseEnter={() => onSeatMouseEnter(seat)}
                        onClick={(e) => onSeatClick(seat, e)}
                      >
                        {seat.label}
                        {maint && <Wrench size={9} />}
                        {booked && <span className="seat-badge" style={{ background: '#dc2626' }}><Lock size={8} /></span>}
                        {on && <span className="seat-badge" style={{ background: '#2563eb' }}><Check size={9} /></span>}
                      </button>
                    );
                  })}
                </div>
                <div className="seatmap-footer-summary">
                  <span>Tổng <strong>{seats.length}</strong> ghế</span>
                  {Object.entries(stats.byType).map(([t, n]) => (
                    <span key={t}>{typeLabel(t)}: <strong>{n}</strong></span>
                  ))}
                  {stats.maintenance > 0 && <span>Bảo trì: <strong>{stats.maintenance}</strong></span>}
                  {stats.booked > 0 && <span style={{ color: '#f87171' }}>Đã có vé: <strong>{stats.booked}</strong></span>}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
