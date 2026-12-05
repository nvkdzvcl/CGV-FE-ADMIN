import React, { useState, useEffect } from 'react';
import { Shield, Plus, Trash2, Pencil, RefreshCw, CheckCircle, AlertCircle, X, Check, Users, Key, Search, Crown, Building, Ticket, Megaphone, UserRound } from 'lucide-react';
import '../styles/admin-roles.css';
import { AdminApi } from '../services/adminApi';

// Role nghiệp vụ có sẵn trong realm cgv-realm (không cho xóa); mô tả tiếng Việt để hiển thị
const SYSTEM_ROLE_DESCRIPTIONS = {
  SUPER_ADMIN: 'Ban giám đốc, CTO, quản trị hệ thống — toàn quyền',
  CINEMA_MANAGER: 'Quản lý cụm rạp — phòng chiếu, suất chiếu, hoàn vé, báo cáo',
  TICKET_STAFF: 'Nhân viên quầy vé — bán vé và soát vé QR',
  CONTENT_MANAGER: 'Quản lý nội dung — phim, banner, tin tức và khuyến mãi',
  MEMBER_USER: 'Thành viên CGV — role mặc định khi đăng ký tài khoản',
};

// Tên hiển thị + biểu tượng cho thẻ vai trò
const ROLE_META = {
  SUPER_ADMIN: { title: 'Quản trị tối cao', icon: Crown, color: '#f43f5e' },
  ADMIN: { title: 'Quản trị viên', icon: Shield, color: '#f43f5e' },
  CINEMA_MANAGER: { title: 'Quản lý cụm rạp', icon: Building, color: '#f59e0b' },
  TICKET_STAFF: { title: 'Nhân viên quầy vé', icon: Ticket, color: '#38bdf8' },
  CONTENT_MANAGER: { title: 'Quản lý nội dung', icon: Megaphone, color: '#a78bfa' },
  MARKETING: { title: 'Marketing', icon: Megaphone, color: '#a78bfa' },
  MEMBER_USER: { title: 'Thành viên CGV', icon: UserRound, color: '#34d399' },
};

// Mô tả tiếng Việt cho các quyền chi tiết (Keycloak đang lưu mô tả không dấu)
const PERMISSION_DESCRIPTIONS = {
  'ticket:view': 'Xem danh sách, chi tiết vé đã đặt và soát vé QR',
  'ticket:book': 'Đặt vé, giữ ghế và thanh toán vé xem phim',
  'ticket:refund': 'Hủy vé và xử lý hoàn tiền cho khách hàng',
  'showtime:manage': 'Tạo và xếp lịch chiếu, điều phối giờ chiếu',
  'cinema:manage': 'Quản lý cụm rạp, phòng chiếu, ma trận ghế và tiện ích rạp',
  'movie:manage': 'Thêm, sửa, xóa thông tin phim, thể loại, diễn viên',
  'content:manage': 'Quản lý banner, quảng cáo, tin tức và sự kiện',
  'promotion:manage': 'Quản lý mã giảm giá, voucher và chiến dịch marketing',
  'user:manage': 'Khóa, mở khóa và quản lý tài khoản người dùng',
  'report:view': 'Xem báo cáo thống kê doanh thu và tỷ lệ lấp đầy rạp',
};

// Role kỹ thuật do Keycloak tự tạo — không phải role nghiệp vụ
const isKeycloakBuiltin = (name = '') =>
  name === 'offline_access' || name === 'uma_authorization' || name.startsWith('default-roles-');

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

export default function RolesAdminPage() {
  const [roles, setRoles] = useState([]);
  const [permsByRole, setPermsByRole] = useState({});
  const [loading, setLoading] = useState(false);
  const [notification, setNotification] = useState(null);
  const [addModal, setAddModal] = useState(false);
  const [assignModal, setAssignModal] = useState(null); // null | role object
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [editRole, setEditRole] = useState(null);
  const [editDescription, setEditDescription] = useState('');
  const [newRole, setNewRole] = useState({ name: '', description: '' });
  const [assignUserId, setAssignUserId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState('');

  const showNotice = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 5000);
  };

  const loadRoles = async () => {
    setLoading(true);
    try {
      const list = (await AdminApi.getRoles()) || [];
      const apiRoles = list
        .filter(r => !isKeycloakBuiltin(r.name))
        .map(r => ({
          ...r,
          // Quyền chi tiết được backend dùng để kiểm tra quyền API nên cũng không cho xóa
          isSystem: Boolean(SYSTEM_ROLE_DESCRIPTIONS[r.name] || PERMISSION_DESCRIPTIONS[r.name]),
          description: SYSTEM_ROLE_DESCRIPTIONS[r.name] || PERMISSION_DESCRIPTIONS[r.name] || r.description,
        }))
        // Role nghiệp vụ lên trước, quyền chi tiết (dạng "x:y") phía sau
        .sort((a, b) => Number(b.isSystem) - Number(a.isSystem) || a.name.localeCompare(b.name));
      setRoles(apiRoles);

      // Quyền con thật của các role tổng hợp (Keycloak composite roles)
      const composites = await Promise.all(apiRoles
        .filter(r => r.composite)
        .map(r => AdminApi.getRoleComposites(r.name)
          .then(names => [r.name, (names || []).filter(n => !isKeycloakBuiltin(n))])
          .catch(() => [r.name, []])));
      setPermsByRole(Object.fromEntries(composites));
    } catch (err) {
      setRoles([]);
      showNotice('error', 'Không tải được vai trò: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadRoles(); }, []);

  const handleCreateRole = async () => {
    if (!newRole.name.trim()) return;
    try {
      await AdminApi.createRole({ name: newRole.name.toUpperCase().replace(/\s/g, '_'), description: newRole.description });
      showNotice('success', `Đã tạo role "${newRole.name}" thành công.`);
      setAddModal(false);
      setNewRole({ name: '', description: '' });
      loadRoles();
    } catch (err) {
      showNotice('error', 'Lỗi tạo role: ' + err.message);
    }
  };

  const handleDeleteRole = async (role) => {
    if (role.isSystem) { showNotice('error', 'Không thể xóa system role!'); return; }
    try {
      await AdminApi.deleteRole(role.name);
      showNotice('success', `Đã xóa role "${role.name}".`);
      setConfirmDelete(null);
      loadRoles();
    } catch (err) {
      showNotice('error', 'Lỗi xóa role: ' + err.message);
    }
  };

  const handleUpdateRole = async () => {
    if (!editRole) return;
    try {
      await AdminApi.updateRole(editRole.name, editDescription.trim());
      showNotice('success', `Đã cập nhật role "${editRole.name}".`);
      setEditRole(null);
      loadRoles();
    } catch (err) {
      showNotice('error', 'Lỗi cập nhật role: ' + err.message);
    }
  };

  // Gán qua AdminApi: đúng gateway theo VITE_API_GATEWAY_URL và tự làm mới token
  // (trước đây gọi cứng địa chỉ gateway local nên bản deploy luôn lỗi)
  const assignToUser = async (userId, roleName) => {
    const id = String(userId || '').trim();
    if (!id) { showNotice('error', 'Vui lòng nhập User ID!'); return false; }
    setAssigning(true);
    try {
      await AdminApi.assignRole(id, roleName);
      showNotice('success', `Đã gán vai trò ${ROLE_META[roleName]?.title || roleName} cho user ${id}.`);
      return true;
    } catch (err) {
      showNotice('error', 'Lỗi gán role: ' + err.message);
      return false;
    } finally {
      setAssigning(false);
    }
  };

  const handleAssignRole = async () => {
    if (!assignModal) return;
    if (await assignToUser(assignUserId, assignModal.name)) {
      setAssignModal(null);
      setAssignUserId('');
    }
  };

  const matchesSearch = (r) => {
    const q = searchKeyword.toLowerCase().trim();
    if (!q) return true;
    return r.name?.toLowerCase().includes(q) || r.description?.toLowerCase().includes(q)
      || ROLE_META[r.name]?.title.toLowerCase().includes(q);
  };
  const isPermission = (r) => r.name.includes(':');
  const roleOrder = (name) => { const i = Object.keys(ROLE_META).indexOf(name); return i < 0 ? 99 : i; };
  const businessRolesAll = roles.filter(r => !isPermission(r))
    .sort((a, b) => roleOrder(a.name) - roleOrder(b.name) || a.name.localeCompare(b.name));
  const businessRoles = businessRolesAll.filter(matchesSearch);
  const permissionRoles = roles.filter(r => isPermission(r) && matchesSearch(r));

  return (
    <div style={{ padding: '0' }}>
      <Toast notification={notification} />

      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h2 style={{ color: '#fff', fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>
              <Key size={20} style={{ display: 'inline', marginRight: 8 }} />
              Quản Lý Vai Trò &amp; Phân Quyền
            </h2>
            <p style={{ color: 'var(--admin-text-muted)', fontSize: '0.85rem', marginTop: 4 }}>
              Tạo role tùy chỉnh, gán role cho người dùng, quản lý quyền hạn hệ thống
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-admin-secondary" onClick={loadRoles} aria-label="Tải lại">
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
            </button>
            <button className="btn-admin-primary" onClick={() => setAddModal(true)}>
              <Plus size={15} /> Tạo Role Mới
            </button>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div style={{
        marginBottom: 20,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        maxWidth: 420,
        position: 'relative'
      }}>
        <Search size={15} style={{
          position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
          color: 'var(--admin-text-muted)'
        }} />
        <input
          type="text"
          className="table-search-input"
          style={{ width: '100%', paddingLeft: 36, paddingRight: 32 }}
          placeholder="Tìm kiếm vai trò theo tên, mô tả..."
          value={searchKeyword}
          onChange={e => setSearchKeyword(e.target.value)}
        />
        {searchKeyword && (
          <button
            type="button"
            onClick={() => setSearchKeyword('')}
            style={{
              position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
              background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 2
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Vai trò nghiệp vụ */}
      <div className="roles-grid">
        {businessRoles.map(role => {
          const perms = permsByRole[role.name] || [];
          const meta = ROLE_META[role.name] || { title: role.name, icon: Shield, color: '#60a5fa' };
          const Icon = meta.icon;
          return (
            <article key={role.name} className="role-card">
              <header className="role-card-head">
                <span className="role-icon" style={{ color: meta.color, background: `${meta.color}22`, borderColor: `${meta.color}55` }}>
                  <Icon size={18} />
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="role-title">{meta.title}</div>
                  <code className="role-code">{role.name}</code>
                </div>
                {role.isSystem ? (
                  <span className="role-system" title="Vai trò có sẵn của hệ thống, không xóa được">Hệ thống</span>
                ) : (
                  <div style={{ display: 'flex', gap: 2 }}>
                    <button className="role-icon-btn" aria-label={`Sửa role ${role.name}`} onClick={() => { setEditRole(role); setEditDescription(role.description || ''); }}>
                      <Pencil size={14} />
                    </button>
                    <button className="role-icon-btn danger" aria-label={`Xóa role ${role.name}`} onClick={() => setConfirmDelete(role)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </header>
              <p className="role-desc">{role.description || 'Không có mô tả'}</p>
              <div className="role-perms">
                <span className="role-perms-label">Quyền hạn ({perms.length})</span>
                {perms.length ? (
                  <div className="role-perm-chips">
                    {perms.map(p => (
                      <span key={p} className="role-perm-chip" title={PERMISSION_DESCRIPTIONS[p] || p}>{p}</span>
                    ))}
                  </div>
                ) : <span className="role-perms-empty">Không có quyền con</span>}
              </div>
              <button className="btn-admin-secondary role-assign" onClick={() => setAssignModal(role)}>
                <Users size={13} /> Gán cho người dùng
              </button>
            </article>
          );
        })}
        {!loading && businessRoles.length === 0 && (
          <div className="roles-empty">Không có vai trò nào khớp tìm kiếm.</div>
        )}
      </div>

      {/* Quyền chi tiết (role dạng "nhóm:hành động") */}
      {permissionRoles.length > 0 && (
        <div className="table-panel" style={{ marginBottom: 24 }}>
          <div className="table-toolbar">
            <h3 style={{ color: '#fff', fontSize: '1rem', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Key size={16} /> Quyền chi tiết ({permissionRoles.length})
            </h3>
            <span style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted)' }}>
              Các quyền này được gộp vào vai trò nghiệp vụ ở trên
            </span>
          </div>
          <table className="admin-data-table compact">
            <thead>
              <tr><th>Mã quyền</th><th>Ý nghĩa</th><th>Thuộc vai trò</th><th style={{ width: 120 }} /></tr>
            </thead>
            <tbody>
              {permissionRoles.map(role => (
                <tr key={role.name}>
                  <td><code className="role-code">{role.name}</code></td>
                  <td>{role.description || '—'}</td>
                  <td>
                    {businessRolesAll.filter(r => (permsByRole[r.name] || []).includes(role.name))
                      .map(r => ROLE_META[r.name]?.title || r.name).join(', ') || '—'}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {!role.isSystem && (
                      <>
                        <button className="role-icon-btn" aria-label={`Sửa ${role.name}`} onClick={() => { setEditRole(role); setEditDescription(role.description || ''); }}><Pencil size={14} /></button>
                        <button className="role-icon-btn danger" aria-label={`Xóa ${role.name}`} onClick={() => setConfirmDelete(role)}><Trash2 size={14} /></button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Gán nhanh theo User ID */}
      <div className="table-panel" style={{ padding: 20 }}>
        <h3 style={{ color: '#fff', fontSize: '1rem', marginBottom: 4 }}>Gán quyền nhanh</h3>
        <p style={{ color: 'var(--admin-text-muted)', fontSize: '0.8rem', margin: '0 0 12px' }}>
          Nhập User ID (xem ở trang Người dùng) rồi chọn vai trò cần gán.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <input
            type="text"
            className="table-search-input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="User ID cần phân quyền..."
            value={assignUserId}
            onChange={e => setAssignUserId(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {businessRolesAll.map(r => (
              <button key={r.name} className="btn-admin-secondary" style={{ fontSize: '0.8rem' }} disabled={assigning}
                onClick={() => assignToUser(assignUserId, r.name)}>
                <Shield size={12} /> {ROLE_META[r.name]?.title || r.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Create Role Modal */}
      {addModal && (
        <div className="modal-admin-overlay" onClick={() => setAddModal(false)}>
          <div className="modal-admin-window" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-admin-header">
              <h3 style={{ color: '#fff' }}>Tạo Role Mới</h3>
              <button onClick={() => setAddModal(false)} style={{ color: 'var(--admin-text-muted)' }}><X size={20} /></button>
            </div>
            <div className="modal-admin-body">
              <div className="form-field">
                <label>Tên Role * (sẽ tự động IN HOA, không dấu cách)</label>
                <input value={newRole.name}
                  onChange={e => setNewRole(p => ({ ...p, name: e.target.value.toUpperCase().replace(/\s/g, '_') }))}
                  placeholder="VD: MARKETING_MANAGER" />
              </div>
              <div className="form-field">
                <label>Mô tả</label>
                <input value={newRole.description}
                  onChange={e => setNewRole(p => ({ ...p, description: e.target.value }))}
                  placeholder="Mô tả quyền hạn của role này" />
              </div>
              <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', fontSize: '0.8rem', color: '#fbbf24' }}>
                ⚠️ Sau khi tạo role, bạn cần cấu hình quyền tương ứng trong Keycloak Admin Console để role có hiệu lực.
              </div>
            </div>
            <div className="modal-admin-footer">
              <button className="btn-admin-secondary" onClick={() => setAddModal(false)}>Hủy</button>
              <button className="btn-admin-primary" onClick={handleCreateRole}><Check size={16} /> Tạo Role</button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Role Modal */}
      {assignModal && (
        <div className="modal-admin-overlay" onClick={() => setAssignModal(null)}>
          <div className="modal-admin-window" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="modal-admin-header">
              <h3 style={{ color: '#fff' }}>Gán Role: {assignModal.name}</h3>
              <button onClick={() => setAssignModal(null)} style={{ color: 'var(--admin-text-muted)' }}><X size={20} /></button>
            </div>
            <div className="modal-admin-body">
              <div className="form-field">
                <label>User ID hoặc Username cần gán quyền</label>
                <input value={assignUserId}
                  onChange={e => setAssignUserId(e.target.value)}
                  placeholder="UUID hoặc username" />
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted)' }}>
                Role sẽ được gán: <strong style={{ color: '#fff' }}>{assignModal.name}</strong>
              </div>
            </div>
            <div className="modal-admin-footer">
              <button className="btn-admin-secondary" onClick={() => setAssignModal(null)}>Hủy</button>
              <button className="btn-admin-primary" onClick={handleAssignRole}><Check size={16} /> Xác nhận gán quyền</button>
            </div>
          </div>
        </div>
      )}

      {editRole && (
        <div className="modal-admin-overlay" onClick={() => setEditRole(null)}>
          <div className="modal-admin-window" onClick={event => event.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="modal-admin-header">
              <h3 style={{ color: '#fff' }}>Sửa mô tả role: {editRole.name}</h3>
              <button aria-label="Đóng" onClick={() => setEditRole(null)}><X size={20} /></button>
            </div>
            <div className="modal-admin-body form-field">
              <label htmlFor="role-description">Mô tả</label>
              <input id="role-description" value={editDescription} onChange={event => setEditDescription(event.target.value)} />
            </div>
            <div className="modal-admin-footer">
              <button className="btn-admin-secondary" onClick={() => setEditRole(null)}>Hủy</button>
              <button className="btn-admin-primary" onClick={handleUpdateRole}>Lưu</button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete */}
      {confirmDelete && (
        <div className="modal-admin-overlay" onClick={() => setConfirmDelete(null)}>
          <div className="modal-admin-window" onClick={e => e.stopPropagation()} style={{ maxWidth: 380 }}>
            <div className="modal-admin-header">
              <h3 style={{ color: '#f87171' }}>Xác nhận xóa Role</h3>
              <button onClick={() => setConfirmDelete(null)} style={{ color: 'var(--admin-text-muted)' }}><X size={20} /></button>
            </div>
            <div className="modal-admin-body">
              <p style={{ color: '#cbd5e1' }}>Bạn có chắc muốn xóa role <strong style={{ color: '#fff' }}>"{confirmDelete.name}"</strong>?</p>
            </div>
            <div className="modal-admin-footer">
              <button className="btn-admin-secondary" onClick={() => setConfirmDelete(null)}>Hủy</button>
              <button className="btn-admin-primary" style={{ background: '#dc2626' }}
                onClick={() => handleDeleteRole(confirmDelete)}>
                <Trash2 size={14} /> Xóa Role
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
