import React, { useEffect, useState } from 'react';
import { Edit2, Trash2, Plus, Check, X } from 'lucide-react';
import { AdminApi } from '../services/adminApi';
import { confirmDialog } from '../services/confirmService';

// Danh mục loại ghế của catalog-service (enum SeatTypeName: NORMAL / VIP / SWEETBOX).
const SEAT_TYPE_LABELS = {
  NORMAL: { label: 'Ghế Thường', tone: 'info' },
  VIP: { label: 'Ghế VIP', tone: 'warning' },
  SWEETBOX: { label: 'Ghế Sweetbox (Đôi)', tone: 'success' },
};
const ALL_TYPES = Object.keys(SEAT_TYPE_LABELS);

const formatVnd = (v) => `+ ${Number(v || 0).toLocaleString('vi-VN')} đ`;

export default function SeatTypesPanel({ onNotice }) {
  const [seatTypes, setSeatTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // { name, surcharge, description, isNew }
  const [saving, setSaving] = useState(false);

  const notify = (type, message) => onNotice && onNotice(type, message);

  const load = async () => {
    setLoading(true);
    try {
      const list = await AdminApi.getSeatTypes();
      setSeatTypes([...list].sort((a, b) => ALL_TYPES.indexOf(a.name) - ALL_TYPES.indexOf(b.name)));
    } catch (err) {
      notify('error', 'Không tải được danh mục loại ghế: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const missingTypes = ALL_TYPES.filter(t => !seatTypes.some(s => s.name === t));

  const handleSave = async (e) => {
    e.preventDefault();
    const surcharge = Number(editing.surcharge);
    if (!Number.isFinite(surcharge) || surcharge < 0) {
      notify('error', 'Phụ thu phải là số không âm.');
      return;
    }
    setSaving(true);
    try {
      const payload = { surcharge, description: editing.description?.trim() || null };
      if (editing.isNew) {
        await AdminApi.createSeatType({ name: editing.name, ...payload });
        notify('success', `Đã thêm loại ghế ${editing.name}.`);
      } else {
        await AdminApi.updateSeatType(editing.name, payload);
        notify('success', `Đã cập nhật phụ thu loại ghế ${editing.name}. Giá áp dụng cho các lượt đặt vé mới.`);
      }
      setEditing(null);
      load();
    } catch (err) {
      notify('error', 'Không lưu được loại ghế: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (type) => {
    if (!(await confirmDialog({
      title: 'Xóa loại ghế',
      message: `Xóa loại ghế ${type.name}? Chỉ xóa được khi không còn ghế nào dùng loại này.`,
      confirmText: 'Xóa',
    }))) return;
    try {
      await AdminApi.deleteSeatType(type.name);
      notify('success', `Đã xóa loại ghế ${type.name}.`);
      load();
    } catch (err) {
      notify('error', 'Không xóa được loại ghế: ' + err.message);
    }
  };

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <h3 style={{ fontSize: '1rem', color: '#fff', margin: 0 }}>Danh mục loại ghế & phụ thu</h3>
        {missingTypes.length > 0 && (
          <button
            className="btn-admin-secondary"
            onClick={() => setEditing({ name: missingTypes[0], surcharge: 0, description: '', isNew: true })}
          >
            <Plus size={14} /> Thêm loại ghế
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        {loading && seatTypes.length === 0 && (
          <div className="kpi-card" style={{ padding: 16, color: 'var(--admin-text-muted)' }}>Đang tải loại ghế...</div>
        )}
        {seatTypes.map(t => {
          const info = SEAT_TYPE_LABELS[t.name] || { label: t.name, tone: 'info' };
          return (
            <div key={t.name} className="kpi-card" style={{ padding: 16, alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                <div className="kpi-label">{info.label} ({t.name})</div>
                <div className="kpi-value" style={{ fontSize: '1.2rem' }}>{formatVnd(t.surcharge)}</div>
                {t.description && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--admin-text-muted)', marginTop: 4 }}>{t.description}</div>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                <span className={`status-pill ${info.tone}`}>Phụ thu</span>
                <div className="table-action-btns">
                  <button
                    className="btn-table-icon"
                    title="Sửa phụ thu"
                    onClick={() => setEditing({ name: t.name, surcharge: t.surcharge ?? 0, description: t.description || '', isNew: false })}
                  >
                    <Edit2 size={14} />
                  </button>
                  <button className="btn-table-icon delete" title="Xóa loại ghế" onClick={() => handleDelete(t)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <div className="modal-admin-overlay" onClick={() => setEditing(null)}>
          <div className="modal-admin-window" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="modal-admin-header">
              <h3 style={{ fontSize: '1.1rem', color: '#fff' }}>
                {editing.isNew ? 'Thêm loại ghế' : `Sửa loại ghế ${editing.name}`}
              </h3>
              <button onClick={() => setEditing(null)} style={{ color: 'var(--admin-text-muted)' }}><X size={20} /></button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-admin-body">
                {editing.isNew && (
                  <div className="form-field">
                    <label>Loại ghế</label>
                    <select value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })}>
                      {missingTypes.map(t => (
                        <option key={t} value={t}>{SEAT_TYPE_LABELS[t].label} ({t})</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="form-field">
                  <label>Phụ thu so với giá vé gốc (VNĐ)</label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    required
                    value={editing.surcharge}
                    onChange={e => setEditing({ ...editing, surcharge: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label>Mô tả</label>
                  <input
                    type="text"
                    maxLength={500}
                    placeholder="VD: Ghế đôi dành cho cặp đôi, hàng cuối phòng"
                    value={editing.description}
                    onChange={e => setEditing({ ...editing, description: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-admin-footer">
                <button type="button" className="btn-admin-secondary" onClick={() => setEditing(null)}>Hủy</button>
                <button type="submit" className="btn-admin-primary" disabled={saving}>
                  <Check size={16} /> {saving ? 'Đang lưu...' : 'Lưu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
