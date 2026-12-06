import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  CreditCard, CheckCircle, RefreshCw, Search, X, Filter,
  Calendar, RotateCcw, ChevronLeft, ChevronRight, Eye, ShieldCheck,
  AlertCircle, Check, ArrowUpRight, DollarSign, Wallet
} from 'lucide-react';
import { AdminApi } from '../services/adminApi';
import { realtime, REALTIME_EVENTS } from '../services/realtimeService';

function Toast({ notification }) {
  if (!notification) return null;
  return (
    <div style={{
      position: 'fixed', top: 24, right: 24, zIndex: 9999,
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '12px 20px', borderRadius: 8,
      background: notification.type === 'success' ? '#065f46' : '#991b1b',
      color: '#fff', boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
      border: `1px solid ${notification.type === 'success' ? '#10b981' : '#ef4444'}`
    }}>
      {notification.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
      <span style={{ fontSize: '0.9rem', fontWeight: 500 }}>{notification.message}</span>
    </div>
  );
}

export default function PaymentsAdminPage() {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notification, setNotification] = useState(null);

  // Filters & Search state
  const [keyword, setKeyword] = useState('');
  const [providerFilter, setProviderFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Detail Modal state
  const [selectedPayment, setSelectedPayment] = useState(null);

  const showNotice = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  // Detail / reconcile state
  const [detailLoading, setDetailLoading] = useState(false);
  const [reconcileResult, setReconcileResult] = useState(null);
  const [reconciling, setReconciling] = useState(false);
  const [failFormOpen, setFailFormOpen] = useState(false);
  const [failReason, setFailReason] = useState('');
  const [markingFailed, setMarkingFailed] = useState(false);

  const loadPaymentsData = useCallback(async () => {
    setLoading(true);
    try {
      // Lọc trạng thái / cổng / ngày ngay trên payment-service
      const data = await AdminApi.getPayments({
        status: statusFilter === 'ALL' ? null : statusFilter,
        provider: providerFilter === 'ALL' ? null : providerFilter,
        fromDate: dateFilter || null,
        toDate: dateFilter || null,
      });
      setPayments(Array.isArray(data) ? data : []);
    } catch (err) {
      showNotice('error', 'Lỗi tải danh sách giao dịch: ' + err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, providerFilter, dateFilter]);

  const openDetail = async (payment) => {
    setSelectedPayment(payment);
    setReconcileResult(null);
    setFailFormOpen(false);
    setFailReason('');
    setDetailLoading(true);
    try {
      const detail = await AdminApi.getPaymentDetail(payment.id);
      setSelectedPayment(detail);
    } catch (err) {
      showNotice('error', 'Không tải được chi tiết giao dịch: ' + err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleReconcileOne = async () => {
    if (!selectedPayment) return;
    setReconciling(true);
    try {
      const result = await AdminApi.reconcilePayment(selectedPayment.id);
      setReconcileResult(result);
      showNotice(result?.matched ? 'success' : 'error', result?.message || 'Đã đối soát');
      const detail = await AdminApi.getPaymentDetail(selectedPayment.id);
      setSelectedPayment(detail);
    } catch (err) {
      showNotice('error', 'Đối soát thất bại: ' + err.message);
    } finally {
      setReconciling(false);
    }
  };

  const handleMarkFailed = async () => {
    if (!selectedPayment) return;
    const reason = failReason.trim();
    if (reason.length < 10) {
      showNotice('error', 'Nhập lý do ít nhất 10 ký tự (VD: đã kiểm tra Merchant Admin VNPay, khách chưa bị trừ tiền)');
      return;
    }
    setMarkingFailed(true);
    try {
      const updated = await AdminApi.markPaymentFailed(selectedPayment.id, reason);
      setSelectedPayment(updated);
      setFailFormOpen(false);
      setFailReason('');
      showNotice('success', 'Đã chuyển giao dịch sang thất bại; ghế của đơn sẽ được nhả trong khoảng 30 giây');
      loadPaymentsData();
    } catch (err) {
      showNotice('error', 'Không đánh dấu thất bại được: ' + err.message);
    } finally {
      setMarkingFailed(false);
    }
  };

  const canMarkFailed = selectedPayment?.provider === 'VNPAY' && selectedPayment?.status === 'PENDING';

  useEffect(() => {
    loadPaymentsData();

    // Realtime listeners
    const unsubscribe = realtime.subscribe((msg) => {
      if (msg.type === REALTIME_EVENTS.PAYMENT_CONFIRMED) {
        loadPaymentsData();
        if (msg.payload?.bookingId) {
          showNotice('success', `Realtime: Giao dịch đơn #${msg.payload.bookingId} đã thanh toán thành công!`);
        }
      }
    });

    const handleWindowPayment = (e) => {
      const { bookingId } = e.detail || {};
      if (bookingId) {
        setPayments(prev => prev.map(p => p.bookingId === bookingId ? { ...p, status: 'SUCCESS' } : p));
      }
    };
    window.addEventListener('cgv_realtime_payment_confirmed', handleWindowPayment);

    return () => {
      unsubscribe();
      window.removeEventListener('cgv_realtime_payment_confirmed', handleWindowPayment);
    };
  }, [loadPaymentsData]);

  // Filtered payments
  const filteredPayments = useMemo(() => {
    return payments.filter(p => {
      // Keyword
      if (keyword.trim()) {
        const kw = keyword.toLowerCase().trim();
        const matchBooking = String(p.bookingId || '').toLowerCase().includes(kw);
        const matchTxn = String(p.transactionId || '').toLowerCase().includes(kw);
        const matchCustomer = String(p.customerName || '').toLowerCase().includes(kw);
        const matchMovie = String(p.movieTitle || '').toLowerCase().includes(kw);
        if (!matchBooking && !matchTxn && !matchCustomer && !matchMovie) return false;
      }
      // Provider
      if (providerFilter !== 'ALL' && p.provider !== providerFilter) {
        return false;
      }
      // Status
      if (statusFilter !== 'ALL') {
        const pStatus = String(p.status || '').toUpperCase();
        if (statusFilter === 'SUCCESS' && pStatus !== 'SUCCESS' && pStatus !== 'PAID') return false;
        if (statusFilter === 'PENDING' && pStatus !== 'PENDING') return false;
        if (statusFilter === 'FAILED' && pStatus !== 'FAILED') return false;
        if (statusFilter === 'REFUNDED' && pStatus !== 'REFUNDED') return false;
        if (statusFilter === 'REFUND_PENDING' && pStatus !== 'REFUND_PENDING') return false;
      }
      // Date
      if (dateFilter) {
        const itemDate = String(p.createdAt || '');
        if (!itemDate.includes(dateFilter)) return false;
      }
      return true;
    });
  }, [payments, keyword, providerFilter, statusFilter, dateFilter]);

  // Đối soát hàng loạt các giao dịch VNPay chưa chốt (PENDING / REFUND_PENDING) đang hiển thị
  const handleSyncWebhook = async () => {
    const targets = filteredPayments
      .filter(p => p.provider === 'VNPAY' && (p.status === 'PENDING' || p.status === 'REFUND_PENDING'))
      .slice(0, 20);
    if (targets.length === 0) {
      showNotice('success', 'Không có giao dịch VNPay nào đang chờ cần đối soát.');
      return;
    }
    setSyncing(true);
    let matched = 0;
    let mismatched = 0;
    let failed = 0;
    for (const p of targets) {
      try {
        const r = await AdminApi.reconcilePayment(p.id);
        if (r?.matched) matched++; else mismatched++;
      } catch {
        failed++;
      }
    }
    setSyncing(false);
    await loadPaymentsData();
    const summary = `Đối soát ${targets.length} giao dịch: ${matched} khớp, ${mismatched} lệch, ${failed} lỗi gọi VNPay.`;
    showNotice(mismatched + failed > 0 ? 'error' : 'success', summary);
  };

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [keyword, providerFilter, statusFilter, dateFilter, pageSize]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / pageSize));
  const paginatedPayments = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredPayments.slice(start, start + pageSize);
  }, [filteredPayments, currentPage, pageSize]);

  // Statistics calculation
  const stats = useMemo(() => {
    const totalCount = payments.length;
    const successPayments = payments.filter(p => p.status === 'SUCCESS' || p.status === 'PAID');
    const successCount = successPayments.length;
    const pendingCount = payments.filter(p => p.status === 'PENDING').length;
    const totalSuccessRevenue = successPayments.reduce((acc, cur) => acc + (Number(cur.amount) || 0), 0);
    const successRate = totalCount > 0 ? Math.round((successCount / totalCount) * 100) : 100;
    return { totalCount, successCount, pendingCount, totalSuccessRevenue, successRate };
  }, [payments]);

  const hasActiveFilters = Boolean(keyword) || providerFilter !== 'ALL' || statusFilter !== 'ALL' || Boolean(dateFilter);

  const resetFilters = () => {
    setKeyword('');
    setProviderFilter('ALL');
    setStatusFilter('ALL');
    setDateFilter('');
    setCurrentPage(1);
  };

  return (
    <div className="payments-admin-page">
      <Toast notification={notification} />

      {/* Metric Summary Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: 16,
        marginBottom: 20
      }}>
        <div style={{
          background: 'var(--admin-bg-panel)',
          border: '1px solid var(--admin-border)',
          borderRadius: 12,
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 10,
            background: 'rgba(59, 130, 246, 0.15)',
            color: '#3b82f6',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <CreditCard size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)' }}>Tổng số giao dịch</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#fff' }}>{stats.totalCount}</div>
          </div>
        </div>

        <div style={{
          background: 'var(--admin-bg-panel)',
          border: '1px solid var(--admin-border)',
          borderRadius: 12,
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 10,
            background: 'rgba(16, 185, 129, 0.15)',
            color: '#10b981',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <DollarSign size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)' }}>Doanh thu đối soát thành công</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#10b981' }}>
              {stats.totalSuccessRevenue.toLocaleString('vi-VN')} đ
            </div>
          </div>
        </div>

        <div style={{
          background: 'var(--admin-bg-panel)',
          border: '1px solid var(--admin-border)',
          borderRadius: 12,
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 10,
            background: 'rgba(245, 158, 11, 0.15)',
            color: '#f59e0b',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <Wallet size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)' }}>Giao dịch chờ thanh toán</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#f59e0b' }}>{stats.pendingCount}</div>
          </div>
        </div>

        <div style={{
          background: 'var(--admin-bg-panel)',
          border: '1px solid var(--admin-border)',
          borderRadius: 12,
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 10,
            background: 'rgba(139, 92, 246, 0.15)',
            color: '#8b5cf6',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <ShieldCheck size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)' }}>Tỷ lệ thanh toán chuẩn xác</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#8b5cf6' }}>{stats.successRate}%</div>
          </div>
        </div>
      </div>

      <div className="table-panel">
        {/* Table Toolbar */}
        <div className="table-toolbar">
          <div>
            <h3 style={{ fontSize: '1.05rem', color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
              <CreditCard size={18} color="var(--admin-primary-hover)" />
              Đối Soát Giao Dịch & Cổng Thanh Toán
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)', marginTop: 2 }}>
              Giao dịch VNPay sandbox • Đối soát trạng thái bằng API querydr của VNPay
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              className="btn-admin-secondary"
              onClick={handleSyncWebhook}
              disabled={syncing || loading}
              title="Tra cứu VNPay (querydr) cho các giao dịch đang chờ trong danh sách"
            >
              <RefreshCw size={14} className={syncing || loading ? 'spin' : ''} />
              {syncing ? 'Đang đối soát...' : 'Đối Soát Giao Dịch Chờ'}
            </button>
          </div>
        </div>

        {/* Search & Advanced Filters Bar */}
        <div style={{
          padding: '14px 16px',
          borderBottom: '1px solid var(--admin-border)',
          background: 'rgba(255,255,255,0.015)',
          display: 'grid',
          gridTemplateColumns: '2fr 1fr 1fr 1fr auto',
          gap: 12,
          alignItems: 'center'
        }}>
          {/* Keyword Search */}
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{
              position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
              color: 'var(--admin-text-muted)'
            }} />
            <input
              type="text"
              className="table-search-input"
              style={{ width: '100%', paddingLeft: 36, paddingRight: 32 }}
              placeholder="Tìm theo mã đơn vé, mã giao dịch, khách hàng..."
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword('')}
                style={{
                  position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 2
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Provider Filter */}
          <div>
            <select
              value={providerFilter}
              onChange={e => setProviderFilter(e.target.value)}
              style={{
                width: '100%',
                background: 'var(--admin-bg-input)', border: '1px solid var(--admin-border)',
                color: '#cbd5e1', padding: '8px 12px', borderRadius: 8, fontSize: '0.82rem', cursor: 'pointer'
              }}
            >
              <option value="ALL">🌐 Tất cả cổng thanh toán</option>
              <option value="VNPAY">Cổng VNPAY (QR / ATM)</option>
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              style={{
                width: '100%',
                background: 'var(--admin-bg-input)', border: '1px solid var(--admin-border)',
                color: '#cbd5e1', padding: '8px 12px', borderRadius: 8, fontSize: '0.82rem', cursor: 'pointer'
              }}
            >
              <option value="ALL">📋 Mọi trạng thái đối soát</option>
              <option value="SUCCESS">Thành công (SUCCESS / PAID)</option>
              <option value="PENDING">Chờ thanh toán (PENDING)</option>
              <option value="FAILED">Thất bại (FAILED)</option>
              <option value="REFUNDED">Đã hoàn tiền (REFUNDED)</option>
              <option value="REFUND_PENDING">Chờ hoàn tiền (REFUND_PENDING)</option>
            </select>
          </div>

          {/* Date Filter */}
          <div style={{ position: 'relative' }}>
            <Calendar size={14} style={{
              position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
              color: 'var(--admin-text-muted)', pointerEvents: 'none'
            }} />
            <input
              type="date"
              value={dateFilter}
              onChange={e => setDateFilter(e.target.value)}
              style={{
                width: '100%',
                background: 'var(--admin-bg-input)', border: '1px solid var(--admin-border)',
                color: '#cbd5e1', padding: '8px 10px 8px 30px', borderRadius: 8, fontSize: '0.82rem', cursor: 'pointer'
              }}
            />
          </div>

          {/* Reset Filters Button */}
          {hasActiveFilters ? (
            <button
              className="btn-admin-secondary"
              onClick={resetFilters}
              title="Đặt lại bộ lọc"
              style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
            >
              <RotateCcw size={14} /> Xóa lọc
            </button>
          ) : (
            <div />
          )}
        </div>

        {/* Data Table */}
        <div className="table-responsive">
          <table className="admin-data-table">
            <thead>
              <tr>
                <th>Mã Đơn Vé</th>
                <th>Cổng Thanh Toán</th>
                <th>Mã Giao Dịch (vnp_TxnRef)</th>
                <th>Số Tiền</th>
                <th>Thời Gian Giao Dịch</th>
                <th>Trạng Thái Đối Soát</th>
                <th>Hành Động</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '36px', color: 'var(--admin-text-muted)' }}>
                    <RefreshCw size={24} className="spin" style={{ margin: '0 auto 8px', display: 'block' }} />
                    Đang nạp dữ liệu đối soát từ hệ thống...
                  </td>
                </tr>
              ) : paginatedPayments.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '36px', color: 'var(--admin-text-muted)' }}>
                    Không có giao dịch nào khớp với bộ lọc tìm kiếm.
                  </td>
                </tr>
              ) : (
                paginatedPayments.map(p => {
                  const isSuccess = p.status === 'SUCCESS' || p.status === 'PAID';
                  const isPending = p.status === 'PENDING';
                  const isRefunded = p.status === 'REFUNDED';
                  const providerUpper = String(p.provider || '').toUpperCase();

                  return (
                    <tr key={p.id}>
                      <td>
                        <strong style={{ color: '#fff', letterSpacing: '0.5px' }}>{p.bookingId}</strong>
                        {p.customerName && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--admin-text-muted)' }}>
                            {p.customerName}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`status-pill ${
                          providerUpper === 'VNPAY' ? 'info' : (providerUpper === 'MOMO' ? 'danger' : 'warning')
                        }`} style={{ fontWeight: 600 }}>
                          {providerUpper || 'VNPAY'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <code style={{ color: 'var(--admin-primary-hover)', fontSize: '0.82rem' }}>
                            {p.transactionId}
                          </code>
                        </div>
                      </td>
                      <td>
                        <strong style={{ color: '#fff', fontSize: '0.95rem' }}>
                          {(Number(p.amount) || 0).toLocaleString('vi-VN')} đ
                        </strong>
                      </td>
                      <td>
                        <span style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
                          {p.createdAt}
                        </span>
                      </td>
                      <td>
                        <span className={`status-pill ${isSuccess ? 'success' : (isPending ? 'warning' : 'danger')}`}>
                          {isSuccess ? 'Thành công' : (isPending ? 'Chờ thanh toán' : (isRefunded ? 'Đã hoàn tiền' : 'Thất bại'))}
                        </span>
                      </td>
                      <td>
                        <button
                          className="btn-admin-secondary btn-admin-sm"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          onClick={() => openDetail(p)}
                        >
                          <Eye size={13} /> Chi tiết
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 18px',
          borderTop: '1px solid var(--admin-border)',
          background: 'rgba(255,255,255,0.015)',
          fontSize: '0.82rem',
          color: 'var(--admin-text-secondary)',
          flexWrap: 'wrap',
          gap: 12
        }}>
          <div>
            Hiển thị <strong style={{ color: '#fff' }}>
              {filteredPayments.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
            </strong> đến <strong style={{ color: '#fff' }}>
              {Math.min(currentPage * pageSize, filteredPayments.length)}
            </strong> trong số <strong style={{ color: '#fff' }}>{filteredPayments.length}</strong> giao dịch
            {filteredPayments.length !== payments.length && (
              <span style={{ marginLeft: 6, color: 'var(--admin-text-muted)' }}>
                (lọc từ {payments.length} bản ghi)
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Hiển thị:</span>
              <select
                value={pageSize}
                onChange={e => setPageSize(Number(e.target.value))}
                style={{
                  background: 'var(--admin-bg-input)', border: '1px solid var(--admin-border)',
                  color: '#cbd5e1', padding: '4px 8px', borderRadius: 6, fontSize: '0.8rem', cursor: 'pointer'
                }}
              >
                <option value={5}>5 / trang</option>
                <option value={10}>10 / trang</option>
                <option value={15}>15 / trang</option>
                <option value={20}>20 / trang</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="btn-admin-secondary"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                style={{ padding: '6px 10px', fontSize: '0.78rem' }}
              >
                <ChevronLeft size={14} /> Trước
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCurrentPage(p)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    background: currentPage === p ? 'var(--admin-primary)' : 'var(--admin-bg-input)',
                    borderColor: currentPage === p ? 'var(--admin-primary)' : 'var(--admin-border)',
                    color: '#fff',
                    fontWeight: currentPage === p ? 700 : 400
                  }}
                >
                  {p}
                </button>
              ))}

              <button
                type="button"
                className="btn-admin-secondary"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                style={{ padding: '6px 10px', fontSize: '0.78rem' }}
              >
                Sau <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Transaction Details Modal */}
      {selectedPayment && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div style={{
            background: 'var(--admin-bg-panel)',
            border: '1px solid var(--admin-border)',
            borderRadius: 14,
            width: '100%', maxWidth: 540,
            overflow: 'hidden',
            boxShadow: '0 20px 40px rgba(0,0,0,0.6)'
          }}>
            {/* Modal Header */}
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '16px 20px', borderBottom: '1px solid var(--admin-border)',
              background: 'rgba(255,255,255,0.02)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CreditCard size={18} color="var(--admin-primary-hover)" />
                <h4 style={{ margin: 0, color: '#fff', fontSize: '1.05rem', fontWeight: 700 }}>
                  Chi Tiết Giao Dịch & Đối Soát
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPayment(null)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{
                background: 'rgba(255,255,255,0.03)',
                padding: '12px 14px', borderRadius: 8, border: '1px solid var(--admin-border)'
              }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted)' }}>Mã Đơn Đặt Vé:</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', marginTop: 2 }}>
                  {selectedPayment.bookingId}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{
                  background: 'rgba(255,255,255,0.03)',
                  padding: '12px 14px', borderRadius: 8, border: '1px solid var(--admin-border)'
                }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted)' }}>Cổng Thanh Toán:</div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#3b82f6', marginTop: 2 }}>
                    {selectedPayment.provider}
                  </div>
                </div>

                <div style={{
                  background: 'rgba(255,255,255,0.03)',
                  padding: '12px 14px', borderRadius: 8, border: '1px solid var(--admin-border)'
                }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted)' }}>Số Tiền Thanh Toán:</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#10b981', marginTop: 2 }}>
                    {(Number(selectedPayment.amount) || 0).toLocaleString('vi-VN')} đ
                  </div>
                </div>
              </div>

              <div style={{
                background: 'rgba(255,255,255,0.03)',
                padding: '12px 14px', borderRadius: 8, border: '1px solid var(--admin-border)'
              }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted)' }}>Mã giao dịch (vnp_TxnRef):</div>
                <code style={{ fontSize: '0.85rem', color: 'var(--admin-primary-hover)', wordBreak: 'break-all', marginTop: 2, display: 'block' }}>
                  {selectedPayment.transactionId}
                </code>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '0.82rem' }}>
                <div>
                  <div style={{ color: 'var(--admin-text-muted)' }}>Trạng thái:</div>
                  <div style={{ color: '#fff', fontWeight: 600 }}>{selectedPayment.status}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--admin-text-muted)' }}>Mã GD phía VNPay:</div>
                  <div style={{ color: '#fff' }}>{selectedPayment.gatewayTransactionNo || '—'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--admin-text-muted)' }}>Thanh toán lúc:</div>
                  <div style={{ color: '#fff' }}>{selectedPayment.paidAt || '—'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--admin-text-muted)' }}>Hoàn tiền:</div>
                  <div style={{ color: '#fff' }}>
                    {selectedPayment.refundAmount != null
                      ? `${Number(selectedPayment.refundAmount).toLocaleString('vi-VN')} đ · ${selectedPayment.refundedAt || ''}`
                      : '—'}
                  </div>
                </div>
              </div>

              {reconcileResult && (
                <div style={{
                  background: reconcileResult.matched ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                  border: `1px solid ${reconcileResult.matched ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.35)'}`,
                  padding: '12px 14px', borderRadius: 8
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: reconcileResult.matched ? '#10b981' : '#f87171', fontWeight: 600, fontSize: '0.85rem' }}>
                    {reconcileResult.matched ? <ShieldCheck size={16} /> : <AlertCircle size={16} />}
                    {reconcileResult.message}
                  </div>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.76rem', color: '#94a3b8' }}>
                    VNPay: mã phản hồi {reconcileResult.gatewayResponseCode || '—'}, trạng thái GD {reconcileResult.gatewayTransactionStatus || '—'}
                    {reconcileResult.gatewayAmount != null && `, số tiền ${Number(reconcileResult.gatewayAmount).toLocaleString('vi-VN')} đ`}
                  </p>
                </div>
              )}

              {canMarkFailed && failFormOpen && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.35)',
                  padding: '12px 14px', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 8
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#f87171', fontWeight: 600, fontSize: '0.85rem' }}>
                    <AlertCircle size={16} /> Đánh dấu giao dịch thất bại
                  </div>
                  <p style={{ margin: 0, fontSize: '0.76rem', color: '#94a3b8', lineHeight: 1.5 }}>
                    Chỉ dùng khi đơn đã quá hạn thanh toán và bạn đã kiểm tra trên Merchant Admin của VNPay rằng khách
                    chưa bị trừ tiền. Ghế của đơn sẽ được nhả cho khách khác. Nếu sau đó VNPay vẫn báo đã thu tiền,
                    giao dịch chuyển sang "Chờ hoàn tiền".
                  </p>
                  <textarea
                    value={failReason}
                    onChange={e => setFailReason(e.target.value)}
                    rows={2}
                    maxLength={500}
                    placeholder="Lý do (ít nhất 10 ký tự), VD: Đã kiểm tra Merchant Admin, khách chưa thanh toán"
                    aria-label="Lý do đánh dấu thất bại"
                    style={{
                      width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '8px 10px', borderRadius: 6,
                      background: 'var(--admin-bg-input)', border: '1px solid var(--admin-border)', color: '#fff',
                      fontSize: '0.82rem', fontFamily: 'inherit'
                    }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button
                      type="button"
                      className="btn-admin-secondary"
                      onClick={() => { setFailFormOpen(false); setFailReason(''); }}
                      disabled={markingFailed}
                    >
                      Huỷ
                    </button>
                    <button
                      type="button"
                      className="btn-admin-primary"
                      onClick={handleMarkFailed}
                      disabled={markingFailed || failReason.trim().length < 10}
                      style={{ background: '#dc2626', borderColor: '#dc2626' }}
                    >
                      {markingFailed ? 'Đang xử lý...' : 'Xác nhận thất bại'}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted)', marginBottom: 6 }}>
                  Lịch sử xử lý {detailLoading && '(đang tải...)'}
                </div>
                <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(selectedPayment.logs || []).length === 0 && !detailLoading && (
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Chưa có log.</div>
                  )}
                  {(selectedPayment.logs || []).map(log => (
                    <div key={log.id} style={{
                      fontSize: '0.76rem', padding: '6px 10px', borderRadius: 6,
                      background: 'rgba(255,255,255,0.03)', border: '1px solid var(--admin-border)'
                    }}>
                      <div style={{ color: '#e2e8f0' }}>{log.description}</div>
                      <div style={{ color: '#64748b' }}>{log.createdAt}{log.ipAddress ? ` · ${log.ipAddress}` : ''}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{
                display: 'flex', justifyContent: 'space-between',
                fontSize: '0.82rem', color: 'var(--admin-text-muted)', paddingTop: 6
              }}>
                <span>Thời gian ghi nhận:</span>
                <span style={{ color: '#fff' }}>{selectedPayment.createdAt}</span>
              </div>
            </div>

            {/* Modal Footer */}
            <div style={{
              display: 'flex', justifyContent: 'flex-end',
              padding: '14px 20px', borderTop: '1px solid var(--admin-border)',
              background: 'rgba(255,255,255,0.02)'
            }}>
              {selectedPayment.provider === 'VNPAY' && (
                <button
                  type="button"
                  className="btn-admin-secondary"
                  onClick={handleReconcileOne}
                  disabled={reconciling}
                  style={{ marginRight: 8 }}
                >
                  <RefreshCw size={14} className={reconciling ? 'spin' : ''} />
                  {reconciling ? 'Đang đối soát...' : 'Đối soát với VNPay'}
                </button>
              )}
              {canMarkFailed && !failFormOpen && (
                <button
                  type="button"
                  className="btn-admin-secondary"
                  onClick={() => setFailFormOpen(true)}
                  style={{ marginRight: 8, color: '#f87171', borderColor: 'rgba(239, 68, 68, 0.45)' }}
                >
                  <X size={14} /> Đánh dấu thất bại
                </button>
              )}
              <button
                type="button"
                className="btn-admin-primary"
                onClick={() => setSelectedPayment(null)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}