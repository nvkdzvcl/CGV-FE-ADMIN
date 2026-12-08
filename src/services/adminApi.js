import {
  DASHBOARD_STATS, INITIAL_MOVIES, INITIAL_CINEMAS,
  INITIAL_SHOWTIMES, INITIAL_BOOKINGS,
  INITIAL_PROMOTIONS
} from '../data/adminMockData';
import { realtime, REALTIME_EVENTS } from './realtimeService';

const ADMIN_MOCK_ENABLED = import.meta.env.VITE_ENABLE_MOCK_FALLBACK === 'true';

const API_BASE = import.meta.env.VITE_API_GATEWAY_URL || 'https://d2z63drupmmdh8.cloudfront.net';

const TOKEN_KEY = 'cgv_admin_token';
const REFRESH_TOKEN_KEY = 'cgv_admin_refresh_token';
const USER_KEY = 'cgv_admin_user';

export const getAdminToken = () => localStorage.getItem(TOKEN_KEY);
export const saveAdminToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const getAdminRefreshToken = () => localStorage.getItem(REFRESH_TOKEN_KEY);
export const saveAdminRefreshToken = (token) => localStorage.setItem(REFRESH_TOKEN_KEY, token);
export const clearAdminSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

export const getAdminUser = () => {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const saveAdminUser = (user) => {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
};

let refreshPromise = null;

export async function doRefreshToken() {
  if (refreshPromise) {
    return refreshPromise;
  }

  const refreshToken = getAdminRefreshToken();
  if (!refreshToken) {
    clearAdminSession();
    window.dispatchEvent(new CustomEvent('cgv-admin-session-expired'));
    throw new Error('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.');
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || (json && json.status && json.status !== 200)) {
        throw new Error(json?.message || 'Làm mới phiên làm việc thất bại');
      }
      const data = json?.data || json;
      const newAccessToken = data?.accessToken || data?.access_token;
      const newRefreshToken = data?.refreshToken || data?.refresh_token;

      if (newAccessToken) {
        saveAdminToken(newAccessToken);
        if (newRefreshToken) saveAdminRefreshToken(newRefreshToken);
        console.log('[Admin Auth] Làm mới Access Token thành công.');
        return newAccessToken;
      }
      throw new Error('Không nhận được token mới từ máy chủ');
    } catch (err) {
      console.warn('[Admin Auth] Lỗi Refresh Token:', err.message);
      clearAdminSession();
      window.dispatchEvent(new CustomEvent('cgv-admin-session-expired'));
      throw err;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function getValidAdminToken() {
  let token = getAdminToken();
  if (!token) return null;

  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      const expTime = (payload.exp || 0) * 1000;
      // Nếu token hết hạn hoặc còn dưới 45 giây là hết hạn -> tự động refresh trước
      if (Date.now() >= expTime - 45000) {
        console.log('[Admin Auth] Token sắp hoặc đã hết hạn. Tự động làm mới qua Refresh Token...');
        token = await doRefreshToken();
      }
    }
  } catch (err) {
    console.warn('[Admin Auth] Lỗi kiểm tra thời hạn token:', err.message);
  }

  return token;
}

async function adminFetch(path, options = {}, fallbackData = null) {
  let token = await getValidAdminToken();

  const isFormData = options.body instanceof FormData || options.isFormData;

  const buildHeaders = (accessToken) => {
    const h = { ...(options.headers || {}) };
    if (!isFormData && !h['Content-Type']) {
      h['Content-Type'] = 'application/json';
    }
    if (accessToken) {
      h['Authorization'] = `Bearer ${accessToken}`;
    }
    return h;
  };

  const controller = new AbortController();
  const timeoutMs = isFormData ? 60000 : 15000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const doRequest = async (accessToken) => {
    return await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: buildHeaders(accessToken),
      signal: options.signal || controller.signal
    });
  };

  try {
    let res = await doRequest(token);

    // Xử lý 401: Thử làm mới token và gửi lại request
    if (res.status === 401) {
      console.warn(`[adminFetch] 401 Unauthorized tại ${path}. Đang thử refresh token...`);
      try {
        const newToken = await doRefreshToken();
        res = await doRequest(newToken);
      } catch (refreshErr) {
        clearAdminSession();
        window.dispatchEvent(new CustomEvent('cgv-admin-session-expired'));
        throw new Error('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.');
      }
    }

    const json = await res.json().catch(() => null);

    if (!res.ok) {
      const errMsg = json?.message || json?.error || `HTTP ${res.status}`;
      if (res.status === 401 || errMsg.toLowerCase().includes('unauthenticated')) {
        clearAdminSession();
        window.dispatchEvent(new CustomEvent('cgv-admin-session-expired'));
        throw new Error('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.');
      }
      throw new Error(errMsg);
    }

    return json?.data !== undefined ? json.data : json;
  } catch (err) {
    const isEmptyFallback = Array.isArray(fallbackData) && fallbackData.length === 0;
    if (fallbackData !== null && (ADMIN_MOCK_ENABLED || isEmptyFallback)
        && !err.message?.includes('Phiên làm việc đã hết hạn')) {
      console.warn(`[Admin API Fallback] ${path} -> ${isEmptyFallback ? 'empty list' : 'mock data'}:`, err.message);
      return typeof fallbackData === 'function' ? fallbackData() : fallbackData;
    }
    // Mặc định (VITE_ENABLE_MOCK_FALLBACK=false): báo lỗi thật thay vì hiển thị dữ liệu mẫu như thật
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

// Nhãn tiếng Việt cho trạng thái đơn của booking-service
export const BOOKING_STATUS_INFO = {
  SEAT_RESERVED: { label: 'Đang giữ ghế', tone: 'warning' },
  PAYMENT_PENDING: { label: 'Chờ thanh toán', tone: 'warning' },
  CONFIRMED: { label: 'Đã thanh toán', tone: 'success' },
  USED: { label: 'Đã soát vé', tone: 'info' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
  CANCELLED_DUE_TO_MAINTENANCE: { label: 'Hủy do bảo trì', tone: 'danger' },
  REFUNDED: { label: 'Đã hoàn tiền', tone: 'danger' },
};

export function bookingStatusInfo(status) {
  return BOOKING_STATUS_INFO[status] || { label: status || '—', tone: 'warning' };
}

/** Ngày (yyyy-mm-dd) của một thời điểm ISO theo giờ Việt Nam. */
function vietnamDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso).substring(0, 10)
    : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
}

/** Ngày hôm nay theo giờ Việt Nam (yyyy-mm-dd), không dùng toISOString (UTC). */
export function vietnamToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

/** Số suất chiếu hôm nay và tỷ lệ lấp đầy = ghế đã bán / tổng ghế của các suất hôm nay. */
function todayShowtimeStats(showtimesRes, showtimesList) {
  const total = showtimesRes.status === 'fulfilled' ? Number(showtimesRes.value?.totalElements ?? showtimesList.length) : 0;
  let seats = 0;
  let free = 0;
  (Array.isArray(showtimesList) ? showtimesList : []).forEach(st => {
    if (st.status === 'CANCELLED') return;
    const capacity = Number(st.roomResponse?.totalSeats || 0);
    if (capacity <= 0) return;
    seats += capacity;
    free += Math.min(Number(st.availableSeats ?? capacity), capacity);
  });
  return {
    activeShowtimes: total,
    occupancyRate: seats > 0 ? `${(((seats - free) / seats) * 100).toFixed(1)}%` : '—',
    occupancySeats: { sold: seats - free, total: seats }
  };
}

export function formatVnDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  // "yyyy-mm-dd HH:mm" theo giờ VN để bộ lọc ngày (yyyy-mm-dd) so khớp được
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).format(d);
  return parts.replace('T', ' ');
}

function mapPayment(p) {
  if (!p) return p;
  return {
    id: p.id,
    bookingId: p.bookingId,
    userId: p.userId,
    customerName: p.userId,
    provider: p.provider || 'VNPAY',
    paymentMethod: p.paymentMethod,
    transactionId: p.transactionId,
    gatewayTransactionNo: p.gatewayTransactionNo,
    amount: Number(p.amount || 0),
    status: p.status,
    createdAt: formatVnDateTime(p.createdAt),
    paidAt: formatVnDateTime(p.paidAt),
    refundAmount: p.refundAmount != null ? Number(p.refundAmount) : null,
    refundedAt: formatVnDateTime(p.refundedAt),
    logs: Array.isArray(p.logs) ? p.logs.map(l => ({ ...l, createdAt: formatVnDateTime(l.createdAt) })) : undefined,
  };
}

export const AdminApi = {
  // ─── AUTHENTICATION ───
  login: async (username, password) => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password: password.trim() })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || (json && json.status && json.status !== 200)) {
        throw new Error(json?.message || 'Đăng nhập quản trị viên thất bại. Sai tài khoản hoặc mật khẩu.');
      }
      const data = json?.data || json;
      const accessToken = data?.accessToken || data?.access_token;
      const refreshToken = data?.refreshToken || data?.refresh_token;

      if (data && accessToken) {
        let userRoles = [];
        let parsedUser = null;
        try {
          const parts = accessToken.split('.');
          if (parts.length === 3) {
            const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
            userRoles = payload.realm_access?.roles || [];

            // DANH SÁCH ROLE ĐƯỢC PHÉP VÀO ADMIN:
            const ALLOWED_ADMIN_ROLES = ['SUPER_ADMIN', 'CINEMA_MANAGER', 'TICKET_STAFF', 'CONTENT_MANAGER', 'ADMIN'];
            const matchedRoles = userRoles.filter(r => ALLOWED_ADMIN_ROLES.includes(r));
            const isNormalUser = userRoles.includes('MEMBER_USER') || userRoles.includes('USER');

            // KIỂM TRA ROLE KHÔNG ĐƯỢC PHÉP LÀ USER (Từ chối ngay lập tức nếu chỉ là khách hàng):
            if (matchedRoles.length === 0 || (isNormalUser && matchedRoles.length === 0)) {
              clearAdminSession();
              throw new Error('Tài khoản của bạn là tài khoản người dùng (USER/MEMBER_USER), không có quyền truy cập vào Cổng Quản Trị Viên (Admin Portal)!');
            }

            const primaryRole = userRoles.includes('SUPER_ADMIN')
              ? 'SUPER_ADMIN'
              : (userRoles.includes('CINEMA_MANAGER')
                ? 'CINEMA_MANAGER'
                : (userRoles.includes('TICKET_STAFF') ? 'TICKET_STAFF' : 'CONTENT_MANAGER'));

            parsedUser = {
              fullName: payload.name || payload.preferred_username || username,
              email: payload.email || `${username}@cgv.vn`,
              role: primaryRole,
              roles: userRoles
            };
          }
        } catch (jwtErr) {
          if (jwtErr.message?.includes('không có quyền truy cập')) {
            throw jwtErr;
          }
          console.warn('JWT parse warning:', jwtErr);
        }

        if (!parsedUser) {
          clearAdminSession();
          throw new Error('Không thể xác minh thẩm quyền quản trị viên từ token của bạn.');
        }

        saveAdminToken(accessToken);
        if (refreshToken) saveAdminRefreshToken(refreshToken);
        saveAdminUser(parsedUser);
        return { success: true, token: accessToken, user: parsedUser };
      }
      throw new Error('Không nhận được token xác thực từ máy chủ.');
    } catch (err) {
      clearAdminSession();
      throw err;
    }
  },

  logout: () => {
    clearAdminSession();
  },

  // ─── DASHBOARD STATS ───
  getDashboardStats: async () => {
    try {
      const todayVn = vietnamToday();
      const [statsRes, moviesRes, showtimesRes] = await Promise.allSettled([
        adminFetch('/api/v1/bookings/admin/statistics', {}, null),
        adminFetch('/api/v1/catalogs/movies?page=0&size=500', {}, []),
        adminFetch(`/api/v1/catalogs/showtimes?page=0&size=500&showDate=${todayVn}`, {}, [])
      ]);

      const realStats = statsRes.status === 'fulfilled' && statsRes.value ? statsRes.value : null;
      const mockOr = (data) => (ADMIN_MOCK_ENABLED ? data : []);
      const moviesList = moviesRes.status === 'fulfilled' && (moviesRes.value?.data || Array.isArray(moviesRes.value)) ? (moviesRes.value?.data || moviesRes.value) : mockOr(INITIAL_MOVIES);
      const showtimesList = showtimesRes.status === 'fulfilled' && (showtimesRes.value?.data || Array.isArray(showtimesRes.value)) ? (showtimesRes.value?.data || showtimesRes.value) : mockOr(INITIAL_SHOWTIMES);

      if (realStats) {
        return {
          revenueToday: Number(realStats.revenueToday || 0),
          revenueThisWeek: Number(realStats.revenueThisWeek || 0),
          revenueTotal: Number(realStats.revenueTotal || 0),
          ticketsSoldToday: Number(realStats.ticketsSoldToday || 0),
          ticketsSoldTotal: Number(realStats.ticketsSoldTotal || 0),
          activeBookingsCount: Number(realStats.activeBookingsCount || 0),
          statusBreakdown: realStats.statusBreakdown || { CONFIRMED: 0, USED: 0, REFUNDED: 0, CANCELLED: 0 },
          weeklyRevenue: realStats.weeklyRevenue && realStats.weeklyRevenue.length > 0
            ? realStats.weeklyRevenue.map(w => ({
                day: w.day,
                date: w.date,
                count: Number(w.count || 0),
                amount: Number(w.amount || 0) * 1000000,
                label: `${Number(w.amount || 0)}M`
              }))
            : [],
          // 60 ngày, số tiền tính bằng đồng (backend mới); bản cũ không có thì biểu đồ dùng weeklyRevenue
          dailyRevenue: (realStats.dailyRevenue || []).map(d => ({
            date: d.date,
            day: d.day,
            amount: Number(d.amount || 0),
            bookings: Number(d.bookings || 0),
            tickets: Number(d.tickets || 0)
          })),
          topMovies: realStats.topMovies || [],
          ...todayShowtimeStats(showtimesRes, showtimesList),
          activeMovies: moviesList.length
        };
      }

      if (ADMIN_MOCK_ENABLED) {
        return { ...DASHBOARD_STATS, activeShowtimes: showtimesList.length, activeMovies: moviesList.length };
      }
      throw new Error(statsRes.reason?.message || 'Không lấy được số liệu thống kê từ booking-service');
    } catch (err) {
      if (ADMIN_MOCK_ENABLED) return DASHBOARD_STATS;
      throw err;
    }
  },

  // ─── GENRES ───
  getGenres: async () => {
    const res = await adminFetch('/api/v1/catalogs/genres', {}, []);
    return Array.isArray(res) ? res : (res?.data || []);
  },

  uploadMedia: async (file) => {
    if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Chỉ nhận poster JPEG, PNG hoặc WebP.');
    }
    if (file.size > 10 * 1024 * 1024) throw new Error('Poster không được vượt quá 10 MB.');

    const { cloudName, apiKey, timestamp, folder, signature } = await adminFetch('/api/v1/media/cloudinary/upload-signature');
    if (!cloudName || !apiKey || !timestamp || !folder || !signature) {
      throw new Error('Máy chủ chưa cấu hình Cloudinary.');
    }
    const form = new FormData();
    form.append('file', file);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('folder', folder);
    form.append('signature', signature);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST', body: form
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.secure_url) {
      throw new Error(result?.error?.message || `Tải ảnh lên Cloudinary thất bại: HTTP ${response.status}`);
    }
    return { url: result.secure_url, fileUrl: result.secure_url };
  },

  uploadMediaS3: async (file) => {
    if (!file) throw new Error('Vui lòng chọn một file hình ảnh.');

    const folderName = 'movies';
    const cleanFileName = (file.name || 'poster.jpg')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileType = file.type || 'image/jpeg';

    try {
      // 1. Lấy S3 Presigned URL từ media-service thông qua Kong Gateway
      const res = await adminFetch(
        `/api/v1/media/presigned-url?folderName=${encodeURIComponent(folderName)}&fileName=${encodeURIComponent(cleanFileName)}&fileType=${encodeURIComponent(fileType)}`
      );

      const presignedUrl = typeof res === 'string' ? res : (res?.data || res);
      if (!presignedUrl || typeof presignedUrl !== 'string' || !presignedUrl.startsWith('http')) {
        throw new Error('Máy chủ không trả về URL tải lên S3 hợp lệ.');
      }

      // 2. Upload file nhị phân trực tiếp lên AWS S3 bằng method PUT
      const s3Res = await fetch(presignedUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': fileType
        },
        body: file
      });

      if (!s3Res.ok) {
        throw new Error(`Tải lên S3 thất bại: HTTP ${s3Res.status} (${s3Res.statusText})`);
      }

      // 3. Trích xuất URL công khai sạch (bỏ query parameters của Presigned URL)
      const cleanPublicUrl = presignedUrl.split('?')[0];
      return {
        url: cleanPublicUrl,
        fileUrl: cleanPublicUrl
      };
    } catch (err) {
      console.error('[uploadMedia error]:', err);
      throw new Error('Tải ảnh lên AWS S3 thất bại: ' + (err.message || 'Lỗi mạng'));
    }
  },

  // ─── MOVIES MANAGEMENT ───
  getMovies: async () => {
    const res = await adminFetch('/api/v1/catalogs/movies?page=0&size=500&sort=releaseDate,desc', {}, ADMIN_MOCK_ENABLED ? INITIAL_MOVIES : null);
    const list = Array.isArray(res) ? res : (res?.data || []);
    return list.map(m => ({
      id: m.id,
      title: m.title,
      originalTitle: m.subTitle || m.originalTitle || m.title,
      duration: m.durationMinutes ?? m.duration ?? '',
      ageRating: m.ageRating || '',
      genre: Array.isArray(m.genres) ? m.genres.map(g => g.name || g).join(', ') : (m.genre || ''),
      genres: m.genres || [],
      releaseDate: m.releaseDate ? String(m.releaseDate).substring(0, 10) : '',
      endDate: m.endDate ? String(m.endDate).substring(0, 10) : '',
      supportedModes: m.supportedModes || 'SUBTITLED',
      showingStatus: m.showingStatus || 'NOW_SHOWING',
      // Giữ nguyên giá trị thật: ảnh thay thế chỉ dùng lúc hiển thị, không được lưu ngược vào phim khi sửa
      posterUrl: m.posterUrl || '',
      backdropUrl: m.backdropUrl || '',
      trailerYoutubeUrl: m.trailerYoutubeUrl || '',
      synopsis: m.synopsis || '',
      director: m.director || '',
      language: m.language || '',
      country: m.country || '',
      isFeatured: m.isFeatured || false
    }));
  },

  createMovie: async (movieData) => {
    const payload = {
      title: movieData.title?.trim(),
      originalTitle: movieData.originalTitle?.trim() || null,
      director: movieData.director?.trim() || null,
      durationMinutes: Number(movieData.durationMinutes || movieData.duration || 120),
      ageRating: movieData.ageRating || 'P',
      showingStatus: movieData.showingStatus || 'NOW_SHOWING',
      releaseDate: movieData.releaseDate ? movieData.releaseDate : null,
      endDate: movieData.endDate ? movieData.endDate : null,
      posterUrl: movieData.posterUrl?.trim() || null,
      backdropUrl: movieData.backdropUrl?.trim() || null,
      trailerYoutubeUrl: movieData.trailerYoutubeUrl?.trim() || null,
      synopsis: movieData.synopsis?.trim() || null,
      language: movieData.language || 'Tiếng Việt',
      country: movieData.country?.trim() || null,
      subtitle: movieData.subtitle?.trim() || null,
      supportedModes: Array.isArray(movieData.supportedModes) ? movieData.supportedModes.join(',') : (movieData.supportedModes || 'SUBTITLED'),
      isFeatured: Boolean(movieData.isFeatured),
      status: movieData.status || 'ACTIVE'
    };
    const created = await adminFetch('/api/v1/catalogs/movies', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    // Gán thể loại nếu có
    if (created?.id && Array.isArray(movieData.genreIds) && movieData.genreIds.length > 0) {
      for (const gId of movieData.genreIds) {
        await adminFetch('/api/v1/catalogs/movie-genres', {
          method: 'POST',
          body: JSON.stringify({ movieId: created.id, genreId: Number(gId) })
        }).catch(() => {});
      }
    }
    // Gán diễn viên nếu có (gom lỗi để báo cho người dùng thay vì nuốt im lặng)
    const castErrors = [];
    if (created?.id && Array.isArray(movieData.cast) && movieData.cast.length > 0) {
      for (let i = 0; i < movieData.cast.length; i++) {
        const c = movieData.cast[i];
        if (!c.actorName?.trim()) continue;
        await adminFetch('/api/v1/catalogs/movie-casts', {
          method: 'POST',
          body: JSON.stringify({
            movieId: created.id,
            actorName: c.actorName.trim(),
            characterName: c.characterName?.trim() || '',
            roleType: c.roleType || c.role || 'LEAD',
            avatarUrl: c.avatarUrl?.trim() || '',
            displayOrder: Number(c.displayOrder || i + 1)
          })
        }).catch(err => castErrors.push(`${c.actorName.trim()}: ${err.message}`));
      }
    }
    realtime.emit(REALTIME_EVENTS.MOVIE_STATUS_CHANGED, {
      movieId: created?.id,
      showingStatus: payload.showingStatus,
      title: payload.title
    });
    return created && typeof created === 'object' ? { ...created, castErrors } : { data: created, castErrors };
  },

  updateMovie: async (movieId, movieData) => {
    const payload = {
      title: movieData.title?.trim(),
      originalTitle: movieData.originalTitle?.trim() || null,
      director: movieData.director?.trim() || null,
      durationMinutes: Number(movieData.durationMinutes || movieData.duration || 120),
      ageRating: movieData.ageRating || 'P',
      releaseDate: movieData.releaseDate ? movieData.releaseDate : null,
      endDate: movieData.endDate ? movieData.endDate : null,
      posterUrl: movieData.posterUrl?.trim() || null,
      backdropUrl: movieData.backdropUrl?.trim() || null,
      trailerYoutubeUrl: movieData.trailerYoutubeUrl?.trim() || null,
      synopsis: movieData.synopsis?.trim() || null,
      language: movieData.language || 'Tiếng Việt',
      country: movieData.country?.trim() || null,
      subtitle: movieData.subtitle?.trim() || null,
      supportedModes: Array.isArray(movieData.supportedModes) ? movieData.supportedModes.join(',') : (movieData.supportedModes || 'SUBTITLED'),
      isFeatured: Boolean(movieData.isFeatured)
    };
    const updated = await adminFetch(`/api/v1/catalogs/movies/${movieId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    // ─── ĐỒNG BỘ DIỄN VIÊN KHI CẬP NHẬT PHIM ───
    const castErrors = [];
    if (Array.isArray(movieData.cast)) {
      try {
        const existingCasts = await AdminApi.getMovieCast(movieId).catch(() => []);
        const newCastIds = new Set(movieData.cast.filter(c => c.id && !String(c.id).startsWith('temp-')).map(c => c.id));

        // 1. Xóa các diễn viên đã bị gỡ bỏ
        for (const old of existingCasts) {
          if (!newCastIds.has(old.id)) {
            await AdminApi.removeCastMember(old.id).catch(err => castErrors.push(`Xóa ${old.actorName}: ${err.message}`));
          }
        }

        // 2. Thêm mới hoặc cập nhật từng diễn viên
        for (let i = 0; i < movieData.cast.length; i++) {
          const c = movieData.cast[i];
          if (!c.actorName?.trim()) continue;
          const castPayload = {
            movieId,
            actorName: c.actorName.trim(),
            characterName: c.characterName?.trim() || '',
            roleType: c.roleType || c.role || 'LEAD',
            avatarUrl: c.avatarUrl?.trim() || '',
            displayOrder: Number(c.displayOrder || i + 1)
          };

          if (c.id && !String(c.id).startsWith('temp-')) {
            await AdminApi.updateCastMember(c.id, castPayload).catch(err => castErrors.push(`${castPayload.actorName}: ${err.message}`));
          } else {
            await AdminApi.addCastMember(movieId, castPayload).catch(err => castErrors.push(`${castPayload.actorName}: ${err.message}`));
          }
        }
      } catch (castErr) {
        castErrors.push(castErr.message || String(castErr));
      }
    }

    realtime.emit(REALTIME_EVENTS.MOVIE_STATUS_CHANGED, {
      movieId,
      showingStatus: updated.showingStatus,
      title: payload.title
    });
    return updated && typeof updated === 'object' ? { ...updated, castErrors } : { data: updated, castErrors };
  },

  updateMovieShowingStatus: async (movieId, showingStatus, title = '') => {
    const res = await adminFetch(`/api/v1/catalogs/movies/${movieId}/showing-status`, {
      method: 'PATCH',
      body: JSON.stringify({ showingStatus })
    });
    realtime.emit(REALTIME_EVENTS.MOVIE_STATUS_CHANGED, { movieId, showingStatus, title });
    return res;
  },

  deleteMovie: async (movieId) => {
    return await adminFetch(`/api/v1/catalogs/movies/${movieId}`, { method: 'DELETE' });
  },

  importMoviesFromExcel: async (moviesArray) => {
    const results = [];
    for (const movie of moviesArray) {
      try {
        const created = await adminFetch('/api/v1/catalogs/movies', { method: 'POST', body: JSON.stringify(movie) });
        results.push({ success: true, title: movie.title, data: created });
      } catch (err) {
        results.push({ success: false, title: movie.title, error: err.message });
      }
    }
    return results;
  },

  // ─── MOVIE CAST ───
  getMovieCast: async (movieId) => {
    const res = await adminFetch(`/api/v1/catalogs/movie-casts/movie/${movieId}`, {}, []);
    const list = Array.isArray(res) ? res : (res?.data || []);
    return list.map(c => ({
      id: c.id,
      movieId: c.movieId,
      actorName: c.actorName,
      characterName: c.characterName || '',
      role: c.roleType || 'LEAD',
      roleType: c.roleType || 'LEAD',
      avatarUrl: c.avatarUrl || '',
      displayOrder: c.displayOrder || 1
    }));
  },

  addCastMember: async (movieId, data) => {
    return await adminFetch('/api/v1/catalogs/movie-casts', {
      method: 'POST',
      body: JSON.stringify({
        movieId,
        actorName: data.actorName?.trim(),
        characterName: data.characterName?.trim() || '',
        roleType: data.roleType || data.role || 'LEAD',
        avatarUrl: data.avatarUrl?.trim() || '',
        displayOrder: Number(data.displayOrder || 1)
      })
    });
  },

  updateCastMember: async (castId, data) => {
    return await adminFetch(`/api/v1/catalogs/movie-casts/${castId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        movieId: data.movieId,
        actorName: data.actorName?.trim(),
        characterName: data.characterName?.trim() || '',
        roleType: data.roleType || data.role || 'LEAD',
        avatarUrl: data.avatarUrl?.trim() || '',
        displayOrder: Number(data.displayOrder || 1)
      })
    });
  },

  removeCastMember: async (castId) => {
    return await adminFetch(`/api/v1/catalogs/movie-casts/${castId}`, { method: 'DELETE' });
  },

  // ─── CINEMAS & ROOMS ───
  getCinemas: async () => {
    const res = await adminFetch('/api/v1/catalogs/cinemas?page=0&size=200', {}, ADMIN_MOCK_ENABLED ? INITIAL_CINEMAS : null);
    const list = Array.isArray(res) ? res : (res?.data || []);
    const results = await Promise.all(list.map(async c => {
      try {
        const rooms = await AdminApi.getCinemaRooms(c.id);
        return {
          id: c.id,
          name: c.name,
          address: c.address,
          city: c.city || '',
          phoneNumber: c.phone || c.phoneNumber || '',
          openingHours: c.openingHours || '08:00 - 24:00',
          latitude: c.latitude || null,
          longitude: c.longitude || null,
          status: c.status || 'ACTIVE',
          rooms: Array.isArray(rooms) ? rooms : []
        };
      } catch {
        return {
          id: c.id,
          name: c.name,
          address: c.address,
          city: c.city || '',
          phoneNumber: c.phone || c.phoneNumber || '',
          openingHours: c.openingHours || '08:00 - 24:00',
          latitude: c.latitude || null,
          longitude: c.longitude || null,
          status: c.status || 'ACTIVE',
          rooms: []
        };
      }
    }));
    return results;
  },

  getCinemaRooms: async (cinemaId) => {
    try {
      const res = await adminFetch(`/api/v1/catalogs/rooms/cinema/${cinemaId}?page=0&size=100`, {}, null);
      const list = res?.data || res?.content || (Array.isArray(res) ? res : []);
      if (Array.isArray(list)) {
        return list.map(r => ({
          id: r.id,
          cinemaId: r.cinemaId || cinemaId,
          name: r.name,
          capacity: r.totalSeats || r.capacity || 0,
          totalSeats: r.totalSeats || r.capacity || 0,
          format: r.format || r.screenType || '2D',
          status: r.status || 'ACTIVE',
          rowCount: r.rowCount,
          columnCount: r.columnCount
        }));
      }
    } catch (e) {
      console.warn(`[AdminApi] getCinemaRooms fallback for cinema ${cinemaId}:`, e);
    }
    return [];
  },

  getRegions: async () => {
    const res = await adminFetch('/api/v1/catalogs/regions?page=0&size=100', {}, []);
    return Array.isArray(res) ? res : (res?.data || []);
  },

  createCinema: async (cinemaData) => {
    const payload = {
      regionId: cinemaData.regionId || 1,
      name: cinemaData.name,
      address: cinemaData.address,
      phone: cinemaData.phone || cinemaData.phoneNumber || '1900 6017',
      openingHours: cinemaData.openingHours || '08:00 - 24:00',
      latitude: cinemaData.latitude ? parseFloat(cinemaData.latitude) : 10.77613,
      longitude: cinemaData.longitude ? parseFloat(cinemaData.longitude) : 106.70098,
      status: cinemaData.status || 'ACTIVE'
    };
    const res = await adminFetch('/api/v1/catalogs/cinemas', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    realtime.emit(REALTIME_EVENTS.CINEMA_STATUS_CHANGED, { cinemaId: res?.id, status: payload.status, name: payload.name });
    return res;
  },

  updateCinema: async (cinemaId, cinemaData) => {
    const payload = {
      regionId: cinemaData.regionId ? Number(cinemaData.regionId) : undefined,
      name: cinemaData.name ? cinemaData.name.trim() : undefined,
      address: cinemaData.address ? cinemaData.address.trim() : undefined,
      phone: cinemaData.phone || cinemaData.phoneNumber || undefined,
      openingHours: cinemaData.openingHours || undefined,
      latitude: cinemaData.latitude ? parseFloat(cinemaData.latitude) : undefined,
      longitude: cinemaData.longitude ? parseFloat(cinemaData.longitude) : undefined,
      status: cinemaData.status || undefined
    };
    const res = await adminFetch(`/api/v1/catalogs/cinemas/${cinemaId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    realtime.emit(REALTIME_EVENTS.CINEMA_STATUS_CHANGED, { cinemaId, status: cinemaData.status, name: cinemaData.name });
    return res;
  },

  deleteCinema: async (id) => {
    return await adminFetch(`/api/v1/catalogs/cinemas/${id}`, { method: 'DELETE' });
  },

  createRoom: async (cinemaId, data) => {
    const payload = {
      cinemaId,
      name: data.name,
      format: data.format || '2D',
      rowCount: Number(data.rowCount) || 8,
      columnCount: Number(data.columnCount) || 12,
      status: data.status || 'ACTIVE'
    };
    try {
      const res = await adminFetch('/api/v1/catalogs/rooms', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      return res;
    } catch (err) {
      console.warn('[createRoom Fallback]', err.message);
      return { id: `room-${Date.now()}`, ...payload };
    }
  },

  updateRoom: async (roomId, data) => {
    const payload = {
      name: data.name,
      format: data.format,
      rowCount: data.rowCount ? Number(data.rowCount) : undefined,
      columnCount: data.columnCount ? Number(data.columnCount) : undefined
    };
    const res = await adminFetch(`/api/v1/catalogs/rooms/${roomId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    if (data.status) {
      await AdminApi.updateRoomStatus(roomId, data.status).catch(() => {});
    }
    return res;
  },

  deleteRoom: async (roomId) => {
    return await adminFetch(`/api/v1/catalogs/rooms/${roomId}`, { method: 'DELETE' });
  },

  updateRoomStatus: async (roomId, status) => {
    return await adminFetch(`/api/v1/catalogs/rooms/${roomId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  },

  // ─── SEATS ───
  getRoomSeats: async (roomId) => {
    try {
      const res = await adminFetch(`/api/v1/catalogs/seats/room/${roomId}?page=0&size=500`);
      const list = res?.content || (Array.isArray(res) ? res : (res?.data?.content || res?.data || res?.seats || []));
      if (Array.isArray(list) && list.length > 0) {
        return list.map(s => {
          const rowLabel = s.rowChar || s.rowLabel || s.row || String(s.label || 'A').replace(/\d+/g, '') || 'A';
          const columnNumber = s.seatNumber || s.columnNumber || s.column || parseInt(String(s.label || '0').replace(/\D/g, ''), 10) || 1;
          const seatType = s.seatTypeName || s.seatType || s.type || 'NORMAL';
          const status = s.isActive === false ? 'MAINTENANCE' : (s.status || 'ACTIVE');
          return {
            id: s.id,
            rowLabel,
            columnNumber,
            label: s.label || `${rowLabel}${columnNumber}`,
            seatType,
            status,
            bookingCount: s.bookingCount || 0,
          };
        });
      }
      // Phòng chưa có ghế: trả rỗng để màn hình báo "chưa có ghế" thay vì dựng sơ đồ giả
      if (!ADMIN_MOCK_ENABLED) return [];
    } catch (err) {
      console.warn(`[getRoomSeats] Fetch failed for room ${roomId}:`, err.message);
      // Lỗi thật thì báo lỗi; trước đây trả sơ đồ giả 8x12 khiến admin thao tác trên ghế không tồn tại
      if (!ADMIN_MOCK_ENABLED) throw err;
    }

    // Chỉ dùng khi bật VITE_ENABLE_MOCK_FALLBACK: sơ đồ mẫu 8 hàng (A-H) x 12 ghế
    const fallbackSeats = [];
    const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    rows.forEach(r => {
      for (let c = 1; c <= 12; c++) {
        let type = 'NORMAL';
        if (r >= 'D' && r <= 'G') type = 'VIP';
        if (r === 'H' && c % 2 === 1) type = 'SWEETBOX';
        fallbackSeats.push({
          id: `seat-${roomId}-${r}${c}`,
          rowLabel: r,
          columnNumber: c,
          label: `${r}${c}`,
          seatType: type,
          status: 'ACTIVE',
          bookingCount: 0
        });
      }
    });
    return fallbackSeats;
  },

  addSeats: async (roomId, seats) => {
    const results = [];
    const chunkSize = 12;
    for (let i = 0; i < seats.length; i += chunkSize) {
      const chunk = seats.slice(i, i + chunkSize);
      const chunkResults = await Promise.allSettled(
        chunk.map(seat => {
          const payload = {
            roomId: roomId,
            rowChar: seat.rowLabel || seat.row || 'A',
            seatNumber: Number(seat.columnNumber || seat.column || 1),
            seatTypeName: seat.seatType || 'NORMAL',
            isActive: seat.status !== 'MAINTENANCE' && seat.status !== 'BROKEN'
          };
          return adminFetch(`/api/v1/catalogs/seats`, {
            method: 'POST',
            body: JSON.stringify(payload)
          });
        })
      );
      results.push(...chunkResults.map(r => r.status === 'fulfilled' ? r.value : { error: r.reason?.message }));
    }
    return results;
  },

  updateSeat: async (seatId, payload) => {
    return await adminFetch(`/api/v1/catalogs/seats/${seatId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        seatTypeName: payload.seatType || payload.seatTypeName,
        rowChar: payload.rowChar,
        seatNumber: payload.seatNumber
      })
    });
  },

  updateSeatStatus: async (seatId, isActive) => {
    return await adminFetch(`/api/v1/catalogs/seats/${seatId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive })
    });
  },

  deleteSeat: async (seatId) => {
    return await adminFetch(`/api/v1/catalogs/seats/${seatId}`, { method: 'DELETE' });
  },

  // ─── ROLES ───
  // ─── SEAT TYPES (danh mục loại ghế & phụ thu) ───
  getSeatTypes: async () => {
    const res = await adminFetch('/api/v1/catalogs/seat-types');
    return Array.isArray(res) ? res : (res?.data || []);
  },
  createSeatType: (payload) => adminFetch('/api/v1/catalogs/seat-types', { method: 'POST', body: JSON.stringify(payload) }),
  updateSeatType: (name, payload) => adminFetch(`/api/v1/catalogs/seat-types/${encodeURIComponent(name)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSeatType: (name) => adminFetch(`/api/v1/catalogs/seat-types/${encodeURIComponent(name)}`, { method: 'DELETE' }),

  getRoles: () => adminFetch('/api/v1/roles'),
  getRoleComposites: (roleName) => adminFetch(`/api/v1/roles/${encodeURIComponent(roleName)}/composites`),
  createRole: (role) => adminFetch('/api/v1/roles', { method: 'POST', body: JSON.stringify(role) }),
  updateRole: (roleName, description) => adminFetch(`/api/v1/roles/${encodeURIComponent(roleName)}`, {
    method: 'PUT', body: JSON.stringify({ name: roleName, description })
  }),
  deleteRole: (roleName) => adminFetch(`/api/v1/roles/${encodeURIComponent(roleName)}`, { method: 'DELETE' }),

  // ─── SHOWTIMES ───
  getShowtimes: async (params = {}) => {
    const size = params.size || 200;
    const page = params.page || 0;
    // Lọc phía server (ngày, rạp, phim...) để không phải tải toàn bộ lịch chiếu về trình duyệt
    const filters = new URLSearchParams();
    ['showDate', 'showDateFrom', 'showDateTo', 'cinemaId', 'roomId', 'movieId'].forEach(key => {
      if (params[key]) filters.set(key, params[key]);
    });
    const query = filters.toString() ? `&${filters}` : '';
    const res = await adminFetch(`/api/v1/catalogs/showtimes?page=${page}&size=${size}${query}`);
    const remaining = await Promise.all(Array.from(
      { length: Math.max(0, (res.totalPages || 1) - page - 1) },
      (_, index) => adminFetch(`/api/v1/catalogs/showtimes?page=${page + index + 1}&size=${size}${query}`)
    ));
    const list = [res, ...remaining].flatMap(result => Array.isArray(result) ? result : result.data);
    const vietnamTime = (value) => value?.includes('T')
      ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))
      : value;
    return list.map(st => ({
      id: st.id,
      date: st.showDate,
      startTime: vietnamTime(st.startTime),
      endTime: vietnamTime(st.endTime),
      movieId: st.movie?.id || st.movieId,
      movieTitle: st.movie?.title || st.movieTitle || 'Phim CGV',
      cinemaId: st.roomResponse?.cinemaResponse?.id || st.room?.cinema?.id || st.cinemaId,
      cinemaName: st.roomResponse?.cinemaResponse?.name || st.room?.cinema?.name || st.cinemaName || 'CGV Cinema',
      roomId: st.roomResponse?.id || st.room?.id || st.roomId,
      roomName: st.roomResponse?.name || st.room?.name || st.roomName || 'Cinema 1',
      roomStatus: st.roomResponse?.status || st.room?.status || st.roomStatus || 'ACTIVE',
      format: st.format || st.roomResponse?.format || st.room?.format || '2D',
      availableSeats: st.availableSeats ?? 80,
      basePrice: Number(st.basePrice || 90000),
      status: st.status || 'OPEN'
    }));
  },

  createShowtime: async (showtimeData) => {
    return await adminFetch('/api/v1/catalogs/showtimes', {
      method: 'POST',
      body: JSON.stringify(showtimeData)
    });
  },

  updateShowtimeStatus: async (showtimeId, status) => {
    return await adminFetch(`/api/v1/catalogs/showtimes/${showtimeId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  },

  // ─── BOOKINGS & BOX OFFICE QR CHECK-IN ───
  searchBookings: async (keyword = '', page = 0, size = 20, filters = {}) => {
    const params = new URLSearchParams();
    if (keyword) params.append('keyword', keyword.trim());
    if (filters.status) params.append('status', filters.status);
    if (filters.fromDate) params.append('fromDate', filters.fromDate);
    if (filters.toDate) params.append('toDate', filters.toDate);
    params.append('page', page.toString());
    params.append('size', size.toString());

    const res = await adminFetch(`/api/v1/bookings/admin/search?${params.toString()}`, {},
      ADMIN_MOCK_ENABLED ? { data: INITIAL_BOOKINGS, totalElements: INITIAL_BOOKINGS.length } : null);

    const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
    // Không dùng giá trị giả: trường nào backend không có thì để trống
    return list.map(b => ({
      id: b.bookingId || b.id,
      userId: b.userId || '',
      userEmail: b.guestEmail || '',
      userName: b.guestName || '',
      userPhone: b.guestPhone || '',
      movieTitle: b.movieTitle || '',
      cinemaName: b.cinemaName || '',
      roomName: b.roomName || '',
      showtimeStart: b.showtimeStart || null,
      createdAt: b.createdAt,
      seats: b.seatLabels || b.seats || [],
      totalAmount: Number(b.finalAmount ?? b.totalAmount ?? 0),
      status: b.status === 'CONFIRMED' ? 'PAID' : b.status,
      checkinStatus: b.status === 'USED' ? 'CHECKED_IN' : (b.status === 'REFUNDED' ? 'REFUNDED' : 'PENDING'),
      rawStatus: b.status,
      checkedInAt: b.checkedInAt || null,
      checkedInBy: b.checkedInBy || '',
      refundRequestStatus: b.refundRequestStatus || null,
      refundRequestedAt: b.refundRequestedAt || null,
      refundRequestReason: b.refundRequestReason || '',
      refundRequestNote: b.refundRequestNote || ''
    }));
  },

  extractUuid: (input) => {
    if (!input || typeof input !== 'string') return '';
    const trimmed = input.trim();
    // 1. Match standard 36-char UUID (8-4-4-4-12 hex format)
    const match = trimmed.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
    if (match) return match[0].toLowerCase();
    // 2. Strip standard prefixes like CGV_TICKET_, TICKET_, BK-, BOOKING_, CGV-
    return trimmed.replace(/^(CGV_TICKET_|TICKET_|BK-|BOOKING_|CGV-)/i, '');
  },

  rejectRefundRequest: async (bookingId, note) => {
    const cleanId = AdminApi.extractUuid(bookingId);
    return await adminFetch(`/api/v1/bookings/admin/refund-request/${cleanId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ note })
    });
  },

  adminCheckIn: async (bookingId) => {
    const cleanId = AdminApi.extractUuid(bookingId);
    return await adminFetch(`/api/v1/bookings/admin/check-in/${cleanId}`, {
      method: 'POST'
    });
  },

  adminRefund: async (bookingId) => {
    const cleanId = AdminApi.extractUuid(bookingId);
    return await adminFetch(`/api/v1/bookings/admin/refund/${cleanId}`, {
      method: 'POST'
    });
  },

  verifyTicketQr: async (ticketCode) => {
    if (!ticketCode || !ticketCode.trim()) {
      return { valid: false, message: 'Mã vé không được để trống.' };
    }
    let cleanId = AdminApi.extractUuid(ticketCode);
    let isStandardUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(cleanId);

    // If it's a barcode prefix (e.g. CGV-F3C7060ACE -> F3C7060ACE, 8 to 14 hex chars)
    if (!isStandardUuid && /^[0-9a-fA-F]{8,14}$/.test(cleanId)) {
      try {
        const bookingsList = await AdminApi.searchBookings('', 0, 100);
        const matched = bookingsList.find(b =>
          String(b.id).replace(/-/g, '').toLowerCase().startsWith(cleanId.toLowerCase())
        );
        if (matched) {
          cleanId = matched.id;
          isStandardUuid = true;
        }
      } catch (e) {
        console.warn('Barcode prefix match fallback:', e);
      }
    }

    // Luôn xác thực qua booking-service (không chấp nhận mã vé mẫu/giả ở phía trình duyệt)
    try {
      const res = await AdminApi.adminCheckIn(cleanId);
      return {
        valid: true,
        // Chỉ hiện dữ liệu backend trả về; không điền giá trị giả khi thiếu
        booking: {
          id: res.bookingId || res.id || cleanId,
          movieTitle: res.movieTitle || '',
          posterUrl: res.posterUrl || '',
          cinemaName: res.cinemaName || '',
          cinemaAddress: res.cinemaAddress || '',
          roomName: res.roomName || '',
          showtimeStart: res.showtimeStart || null,
          seats: res.seatLabels || (res.seats ? res.seats.map(s => s.label || s.seatNumber || s) : []),
          customerName: res.guestName || '',
          customerPhone: res.guestPhone || '',
          customerEmail: res.guestEmail || '',
          amount: res.finalAmount ?? null,
          checkedInAt: res.checkedInAt || null,
          checkedInBy: res.checkedInBy || '',
        },
        message: 'Soát vé QR thành công! Vé đã chuyển sang trạng thái ĐÃ SỬ DỤNG.'
      };
    } catch (err) {
      let errorMsg = err.message || 'Mã vé không tồn tại hoặc đã bị hủy/hoàn vé.';
      if (errorMsg.includes('UUID string too large') || (errorMsg.includes('Failed to convert') && errorMsg.includes('UUID'))) {
        errorMsg = 'Mã QR không đúng định dạng mã vé của rạp CGV.';
      }
      return {
        valid: false,
        code: cleanId || ticketCode.trim(),
        message: errorMsg
      };
    }
  },

  // ─── PROMOTIONS & VOUCHERS ───
  getPromotions: async () => {
    const res = await adminFetch('/api/v1/marketings/promotions?page=0&size=50', {}, ADMIN_MOCK_ENABLED ? INITIAL_PROMOTIONS : null);
    const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
    return list.map(p => ({
      id: p.id,
      code: p.code,
      name: p.name,
      description: p.description,
      discountType: p.discountType === 'PERCENTAGE' || p.discountType === 'PERCENT' ? 'PERCENT' : 'FIXED',
      discountValue: Number(p.discountValue || 0),
      maxDiscountAmount: p.maxDiscountAmount ? Number(p.maxDiscountAmount) : null,
      maxUsesPerUser: p.maxUsesPerUser || 1,
      minOrderValue: Number(p.minOrderValue || 0),
      applicableTier: p.applicableTier || 'ALL',
      usedCount: p.usedCount || 0,
      usageLimit: p.usageLimit || 1000,
      // Ngày theo giờ VN (validTo lưu 23:59:59 +07 = 16:59 UTC)
      validFrom: p.validFrom ? vietnamDate(p.validFrom) : '',
      validTo: p.validTo ? vietnamDate(p.validTo) : '',
      // Backend trả "active" (boolean); "isActive" chỉ có ở dữ liệu cũ
      isActive: (p.active ?? p.isActive) !== false
    }));
  },

  createPromotion: async (promoData) => {
    return await adminFetch('/api/v1/marketings/promotions', {
      method: 'POST',
      body: JSON.stringify(promoData)
    });
  },

  updatePromotion: async (id, promoData) => {
    return await adminFetch(`/api/v1/marketings/promotions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(promoData)
    });
  },

  deletePromotion: async (id) => {
    return await adminFetch(`/api/v1/marketings/promotions/${id}`, {
      method: 'DELETE'
    });
  },

  // ─── USERS MANAGEMENT ───
  getUsers: async (page = 0, size = 50) => {
    const res = await adminFetch(`/api/v1/users?page=${page + 1}&size=${size}`);
    const list = res?.data || [];

    return list.map(u => {
      const roles = u.roles || [];
      const role = (
        roles.includes('SUPER_ADMIN') ? 'SUPER_ADMIN' :
        roles.includes('ADMIN') ? 'ADMIN' :
        roles.includes('CINEMA_MANAGER') ? 'CINEMA_MANAGER' :
        roles.includes('TICKET_STAFF') ? 'TICKET_STAFF' :
        roles.includes('CONTENT_MANAGER') ? 'CONTENT_MANAGER' : 'USER'
      );

      return {
        id: u.id,
        fullName: u.fullName || u.username || u.email,
        email: u.email,
        phone: u.phone || '',
        roles,
        role,
        membershipTier: u.membershipTier?.code || u.tier || 'MEMBER',
        loyaltyPoints: u.loyaltyPoints || 0,
        createdAt: u.createdAt ? String(u.createdAt).substring(0, 10) : '',
        status: u.status || 'ACTIVE'
      };
    });
  },

  blockUser: async (userId) => {
    return await adminFetch(`/api/v1/users/${userId}/block`, { method: 'PATCH' });
  },

  unblockUser: async (userId) => {
    return await adminFetch(`/api/v1/users/${userId}/unblock`, { method: 'PATCH' });
  },

  deleteUser: async (userId) => {
    return await adminFetch(`/api/v1/users/${userId}`, { method: 'DELETE' });
  },

  updateUser: async (userId, data) => {
    return await adminFetch(`/api/v1/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    });
  },

  getAdminUser: getAdminUser,
  saveAdminUser: saveAdminUser,
  clearAdminSession: clearAdminSession,
  getAdminToken: getAdminToken,

  createUser: async (data) => {
    const res = await adminFetch('/api/v1/users', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    return res;
  },

  assignRole: async (userId, role) => {
    return await adminFetch(`/api/v1/users/${userId}/roles`, {
      method: 'POST',
      body: JSON.stringify({ role })
    });
  },

  removeRole: async (userId, role) => {
    return await adminFetch(`/api/v1/users/${userId}/roles/${role}`, { method: 'DELETE' });
  },

  getUserBookings: async (userId, page = 0, size = 20) => {
    // API tìm đơn không có tham số userId; từ khóa khớp cả cột user_id
    const res = await adminFetch(`/api/v1/bookings/admin/search?keyword=${encodeURIComponent(userId)}&page=${page}&size=${size}`, {}, []);
    const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
    return list.map(b => ({
      id: b.bookingId || b.id,
      movieTitle: b.movieTitle || '',
      showtimeStart: b.showtimeStart || null,
      seats: b.seatLabels || b.seats || [],
      totalAmount: Number(b.finalAmount || b.totalAmount || 0),
      status: b.status
    }));
  },

  // ─── PAYMENTS (payment-service /payments/admin) ───
  getPayments: async (filters = {}) => {
    const params = new URLSearchParams();
    params.append('page', '0');
    params.append('size', String(filters.size || 200));
    if (filters.keyword) params.append('keyword', filters.keyword.trim());
    if (filters.status) params.append('status', filters.status);
    if (filters.provider) params.append('provider', filters.provider);
    if (filters.fromDate) params.append('fromDate', filters.fromDate);
    if (filters.toDate) params.append('toDate', filters.toDate);
    const res = await adminFetch(`/api/v1/payments/admin?${params.toString()}`);
    const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
    return list.map(mapPayment);
  },

  getPaymentDetail: async (paymentId) => {
    const res = await adminFetch(`/api/v1/payments/admin/${paymentId}`);
    return mapPayment(res);
  },

  reconcilePayment: async (paymentId) => {
    return await adminFetch(`/api/v1/payments/admin/${paymentId}/reconcile`, { method: 'POST' });
  },

  /** Chuyển tay giao dịch VNPay quá hạn sang thất bại để nhả ghế (khi đối soát tự động không kết luận được). */
  markPaymentFailed: async (paymentId, reason) => {
    const res = await adminFetch(`/api/v1/payments/admin/${paymentId}/mark-failed`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
    return mapPayment(res);
  },

  /** Hoàn tiền VNPay cho đơn; trả về null nếu đơn không có giao dịch trực tuyến. */
  refundPaymentForBooking: async (bookingId) => {
    const cleanId = AdminApi.extractUuid(bookingId);
    return await adminFetch(`/api/v1/payments/admin/refund/booking/${cleanId}`, { method: 'POST' });
  },

  // Batch Job Simulator (1M Vouchers)
  triggerBatchImport: (onProgress, onDone) => {
    let progress = 0;
    const interval = setInterval(() => {
      progress += 20;
      onProgress(progress);
      if (progress >= 100) {
        clearInterval(interval);
        onDone({
          jobId: 'BATCH-JOB-' + Math.floor(Math.random() * 10000),
          processedRows: 1000000,
          status: 'COMPLETED',
          executionTimeMs: 1420
        });
      }
    }, 350);
  }
};
