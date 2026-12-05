/**
 * ConfirmDialogHost.jsx
 * Hiển thị hộp thoại do confirmDialog() yêu cầu (thay cho window.confirm). Đặt một lần trong App.jsx.
 */

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { registerConfirmHost } from '../services/confirmService';

export default function ConfirmDialogHost() {
  const [request, setRequest] = useState(null);
  const requestRef = useRef(null);

  useEffect(() => registerConfirmHost((next) => {
    // Hộp thoại cũ chưa trả lời thì coi như hủy
    requestRef.current?.resolve(false);
    requestRef.current = next;
    setRequest(next);
  }), []);

  const close = (answer) => {
    requestRef.current?.resolve(answer);
    requestRef.current = null;
    setRequest(null);
  };

  useEffect(() => {
    if (!request) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request]);

  if (!request) return null;

  const danger = request.danger !== false;

  return (
    // Cao hơn các modal khác (ví dụ sơ đồ ghế) vì có thể mở từ bên trong chúng
    <div className="modal-admin-overlay" style={{ zIndex: 3000 }} onClick={() => close(false)}>
      <div
        className="modal-admin-window"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 440 }}
      >
        <div className="modal-admin-header">
          <h3 id="confirm-dialog-title" style={{ color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} style={{ color: danger ? '#f87171' : '#fbbf24' }} />
            {request.title || 'Xác nhận'}
          </h3>
          <button onClick={() => close(false)} style={{ color: 'var(--admin-text-muted)' }} aria-label="Đóng">
            <X size={20} />
          </button>
        </div>
        <div className="modal-admin-body">
          <p id="confirm-dialog-message" style={{ margin: 0, color: 'var(--admin-text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
            {request.message}
          </p>
        </div>
        <div className="modal-admin-footer">
          <button className="btn-admin-secondary" onClick={() => close(false)}>
            {request.cancelText || 'Hủy'}
          </button>
          <button
            className="btn-admin-primary"
            onClick={() => close(true)}
            autoFocus
            style={danger ? { background: '#dc2626' } : undefined}
          >
            {request.confirmText || 'Đồng ý'}
          </button>
        </div>
      </div>
    </div>
  );
}
