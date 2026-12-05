import React, { useState } from 'react';
import { X, Gift, Check } from 'lucide-react';

// promotion = null: tạo mới; promotion = voucher đang có: chỉnh sửa (PUT /promotions/{id})
export default function PromotionModal({ onClose, onSave, promotion = null }) {
  const isEdit = Boolean(promotion);
  const [code, setCode] = useState(promotion?.code || '');
  const [name, setName] = useState(promotion?.name || '');
  const [description, setDescription] = useState(promotion?.description || '');
  const [discountType, setDiscountType] = useState(promotion?.discountType || 'FIXED');
  const [discountValue, setDiscountValue] = useState(promotion?.discountValue ?? 50000);
  const [maxDiscountAmount, setMaxDiscountAmount] = useState(promotion?.maxDiscountAmount ?? '');
  const [minOrderValue, setMinOrderValue] = useState(promotion?.minOrderValue ?? 150000);
  const [applicableTier, setApplicableTier] = useState(promotion?.applicableTier || 'ALL');
  const [usageLimit, setUsageLimit] = useState(promotion?.usageLimit ?? 1000);
  const [maxUsesPerUser, setMaxUsesPerUser] = useState(promotion?.maxUsesPerUser ?? 1);
  const [isActive, setIsActive] = useState(promotion ? promotion.isActive !== false : true);
  const [validFrom, setValidFrom] = useState(promotion?.validFrom || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()));
  const [validTo, setValidTo] = useState(promotion?.validTo || '2026-12-31');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (validTo < validFrom) {
      setError('Ngày hết hạn phải sau hoặc bằng ngày bắt đầu.');
      return;
    }
    if (discountType === 'PERCENT' && (Number(discountValue) <= 0 || Number(discountValue) > 100)) {
      setError('Giảm theo phần trăm phải trong khoảng 1–100%.');
      return;
    }

    const fromIso = new Date(`${validFrom}T00:00:00+07:00`).toISOString();
    const toIso = new Date(`${validTo}T23:59:59+07:00`).toISOString();

    const promoPayload = {
      code: code.toUpperCase().trim(),
      name: name || `Khuyến mãi ${code.toUpperCase().trim()}`,
      description: description || 'Áp dụng giảm giá khi đặt vé tại CGV',
      discountType,
      discountValue: Number(discountValue),
      maxDiscountAmount: discountType === 'PERCENT' && maxDiscountAmount !== '' ? Number(maxDiscountAmount) : null,
      minOrderValue: Number(minOrderValue),
      applicableTier,
      usageLimit: Number(usageLimit),
      maxUsesPerUser: Number(maxUsesPerUser) || 1,
      validFrom: fromIso,
      validTo: toIso,
      isActive
    };

    setSubmitting(true);
    try {
      await onSave(promoPayload);
      onClose();
    } catch (err) {
      setError(err.message || (isEdit ? 'Lỗi khi cập nhật khuyến mãi.' : 'Lỗi khi tạo khuyến mãi.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-admin-overlay" onClick={onClose}>
      <div className="modal-admin-window" onClick={e => e.stopPropagation()}>
        <div className="modal-admin-header">
          <h3 style={{ fontSize: '1.2rem', color: '#fff' }}>
            {isEdit ? `Chỉnh Sửa Voucher ${promotion.code}` : 'Tạo Mã Giảm Giá / Voucher Mới'}
          </h3>
          <button onClick={onClose} style={{ color: 'var(--admin-text-muted)' }}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-admin-body">
            {error && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)',
                padding: '10px 14px', borderRadius: 8, color: '#f87171', fontSize: '0.85rem'
              }}>
                {error}
              </div>
            )}

            <div className="form-row">
              <div className="form-field">
                <label>Mã Voucher (Code)</label>
                <input
                  type="text"
                  required
                  placeholder="VD: CGVSUMMER50K"
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  disabled={isEdit}
                  title={isEdit ? 'Không đổi mã voucher sau khi tạo' : undefined}
                  style={{ textTransform: 'uppercase' }}
                />
              </div>
              <div className="form-field">
                <label>Tên chương trình khuyến mãi</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Giảm 50K Chào Hè CGV"
                  value={name}
                  onChange={e => setName(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label>Hình thức giảm</label>
                <select value={discountType} onChange={e => setDiscountType(e.target.value)}>
                  <option value="FIXED">Giảm tiền mặt cố định (VNĐ)</option>
                  <option value="PERCENT">Giảm theo phần trăm (%)</option>
                </select>
              </div>
              <div className="form-field">
                <label>Giá trị giảm ({discountType === 'FIXED' ? 'VNĐ' : '%'})</label>
                <input
                  type="number"
                  required
                  value={discountValue}
                  onChange={e => setDiscountValue(e.target.value)}
                />
              </div>
            </div>

            {discountType === 'PERCENT' && (
              <div className="form-field">
                <label>Giảm tối đa (VNĐ, để trống = không giới hạn)</label>
                <input
                  type="number"
                  min="0"
                  value={maxDiscountAmount}
                  onChange={e => setMaxDiscountAmount(e.target.value)}
                />
              </div>
            )}

            <div className="form-field">
              <label>Mô tả / điều kiện áp dụng</label>
              <input
                type="text"
                placeholder="VD: Áp dụng cho suất chiếu 2D từ thứ 2 đến thứ 5"
                value={description}
                onChange={e => setDescription(e.target.value)}
              />
            </div>

            <div className="form-row">
              <div className="form-field">
                <label>Đơn tối thiểu (VNĐ)</label>
                <input
                  type="number"
                  value={minOrderValue}
                  onChange={e => setMinOrderValue(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label>Áp dụng cho Hạng Thành Viên</label>
                <select value={applicableTier} onChange={e => setApplicableTier(e.target.value)}>
                  <option value="ALL">Tất cả khách hàng</option>
                  <option value="MEMBER">Từ hạng Thành viên (MEMBER) trở lên</option>
                  <option value="SILVER">Từ hạng Bạc (SILVER) trở lên</option>
                  <option value="GOLD">Từ hạng Vàng (GOLD) trở lên</option>
                  <option value="PLATINUM">Chỉ hạng Bạch Kim (PLATINUM)</option>
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label>Giới hạn số lượng (usage_limit)</label>
                <input
                  type="number"
                  required
                  value={usageLimit}
                  onChange={e => setUsageLimit(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label>Ngày bắt đầu</label>
                <input
                  type="date"
                  required
                  value={validFrom}
                  onChange={e => setValidFrom(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label>Ngày hết hạn</label>
                <input
                  type="date"
                  required
                  value={validTo}
                  onChange={e => setValidTo(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label>Số lần dùng tối đa / khách</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={maxUsesPerUser}
                  onChange={e => setMaxUsesPerUser(e.target.value)}
                />
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', fontSize: '0.85rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={isActive} onChange={e => setIsActive(e.target.checked)} />
              Đang hoạt động (bỏ chọn để tạm khóa voucher)
            </label>
          </div>

          <div className="modal-admin-footer">
            <button type="button" className="btn-admin-secondary" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="btn-admin-primary" disabled={submitting}>
              <Check size={16} /> {submitting ? 'Đang lưu...' : (isEdit ? 'Cập nhật voucher' : 'Lưu voucher')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}