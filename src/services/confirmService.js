/**
 * confirmService.js
 * Hộp thoại xác nhận thay cho window.confirm. ConfirmDialogHost (đặt một lần trong App.jsx) hiển thị.
 *
 *   if (!(await confirmDialog({ title: 'Đăng xuất?', message: '...', confirmText: 'Đăng xuất' }))) return;
 */

let host = null;

/**
 * @param {string | { title?: string, message: string, confirmText?: string, cancelText?: string, danger?: boolean }} options
 * @returns {Promise<boolean>} true nếu người dùng bấm xác nhận
 */
export function confirmDialog(options) {
  const opts = typeof options === 'string' ? { message: options } : options;
  if (!host) {
    // Chưa có host (ví dụ trong test): dùng hộp thoại của trình duyệt
    return Promise.resolve(window.confirm(opts.message));
  }
  return new Promise((resolve) => host({ ...opts, resolve }));
}

/** Dùng nội bộ bởi ConfirmDialogHost. */
export function registerConfirmHost(fn) {
  host = fn;
  return () => {
    if (host === fn) host = null;
  };
}
