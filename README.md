# CGV-FE-ADMIN: Trang quản trị CineMatrix

Trang quản trị của hệ thống đặt vé xem phim trực tuyến CineMatrix (đồ án môn Quản lý dự án phần mềm, nhóm 20, Trường Đại học Sài Gòn). Quản trị viên, quản lý rạp, nhân viên bán vé và bộ phận marketing dùng chung ứng dụng này; mỗi vai trò chỉ thấy các trang mình được phép dùng.

| Thành phần | Kho mã |
|---|---|
| Backend (Spring Boot microservices) | [lhhuy02012005/CGV](https://github.com/lhhuy02012005/CGV) |
| Website khách hàng | [nvkdzvcl/CGV-FE-USER](https://github.com/nvkdzvcl/CGV-FE-USER) |
| Trang quản trị (kho này) | [nvkdzvcl/CGV-FE-ADMIN](https://github.com/nvkdzvcl/CGV-FE-ADMIN) |

## Mục lục

- [Phân quyền](#phân-quyền)
- [Chức năng](#chức-năng)
- [Công nghệ](#công-nghệ)
- [Yêu cầu](#yêu-cầu)
- [Cài đặt và chạy](#cài-đặt-và-chạy)
- [Biến môi trường](#biến-môi-trường)
- [Các lệnh npm](#các-lệnh-npm)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Kết nối backend](#kết-nối-backend)
- [Triển khai](#triển-khai)

## Phân quyền

Đăng nhập bằng tài khoản có vai trò quản trị (vai trò được cấp trong Keycloak). Sau khi đăng nhập, menu và đường dẫn được lọc theo vai trò:

| Trang | `SUPER_ADMIN` | `CINEMA_MANAGER` | `MARKETING` | `TICKET_STAFF` |
|---|:---:|:---:|:---:|:---:|
| Dashboard `/` | ✓ | ✓ | ✓ | |
| Quản lý phim `/movies` | ✓ | ✓ | | |
| Cụm rạp và phòng `/cinemas` | ✓ | ✓ | | |
| Lịch chiếu `/showtimes` | ✓ | ✓ | | |
| Đơn vé và soát vé QR `/bookings` | ✓ | ✓ | | ✓ |
| Voucher `/promotions` | ✓ | ✓ | ✓ | |
| Đối soát thanh toán `/payments` | ✓ | ✓ | | |
| Người dùng `/users` | ✓ | | | |
| Vai trò và phân quyền `/roles` | ✓ | | | |

Nhân viên bán vé đăng nhập sẽ vào thẳng trang `/bookings`; mở một trang không được phép sẽ bị chuyển về trang mặc định.

## Chức năng

- **Dashboard:**
  - Thẻ chỉ số tổng quan.
  - Biểu đồ doanh thu 7 hoặc 30 ngày theo giờ Việt Nam, kèm so sánh với kỳ trước.
  - Top phim doanh thu cao.
  - Danh sách đơn đặt vé mới, cập nhật trực tiếp qua SSE.
  - Xuất báo cáo Excel.
- **Quản lý phim:**
  - Thêm, sửa, xóa phim; gán thể loại và diễn viên.
  - Tải poster lên Cloudinary.
  - Nhập danh sách phim từ Excel; xuất danh sách ra Excel.
- **Cụm rạp và phòng chiếu:**
  - Quản lý rạp; chọn vị trí rạp trên bản đồ Leaflet.
  - Quản lý phòng chiếu (2D, 3D, IMAX, 4DX).
  - Chỉnh sơ đồ ghế; cấu hình loại ghế (thường, VIP, Sweetbox) và phụ thu.
- **Lịch chiếu:**
  - Xếp suất theo ngày và phòng. Hệ thống chỉ gợi ý những giờ bắt đầu còn trống (bước 15 phút từ 9:00), tính theo thời lượng phim cộng 15 phút dọn phòng, nên không xếp được hai suất chồng giờ.
  - Bỏ qua phòng đang bảo trì.
  - Nhập lịch chiếu từ Excel.
- **Đơn vé và soát vé QR:**
  - Tra cứu đơn theo số điện thoại, tên, email hoặc mã vé; lọc theo trạng thái và ngày.
  - Soát vé bằng mã hoặc bằng camera (`html5-qrcode`).
  - Duyệt hoặc từ chối yêu cầu hủy vé, hoàn tiền.
  - Xuất danh sách đơn ra Excel.
- **Voucher:** tạo và sửa mã giảm giá; nhập hàng loạt voucher từ Excel/CSV theo lô.
- **Đối soát thanh toán:** xem giao dịch VNPay, trạng thái và số tiền đã hoàn của từng giao dịch.
- **Người dùng và vai trò:**
  - Quản lý tài khoản, xem lịch sử vé của từng người.
  - Tạo vai trò, gán vai trò và quyền cho tài khoản.

## Công nghệ

| Hạng mục | Thư viện |
|---|---|
| Giao diện | React 19, React Router 7 |
| Công cụ build | Vite 8 với `@vitejs/plugin-react` |
| Biểu tượng | `lucide-react` |
| Excel | `exceljs` (xuất báo cáo), `xlsx` (đọc file nhập) |
| Quét QR | `html5-qrcode`, `jsqr` |
| Bản đồ | `leaflet` |
| Kiểm tra mã | `oxlint` |
| CSS | CSS thuần, biến thiết kế trong `src/styles/admin-variables.css`, giao diện tối |

## Yêu cầu

- Node.js 20.19 trở lên (hoặc 22.12 trở lên), theo yêu cầu của Vite 8.
- Backend CineMatrix đang chạy với Kong ở cổng `8000`. Cách khởi động backend xem trong README của kho backend.
- Quét vé bằng camera cần trình duyệt được cấp quyền camera; trình duyệt chỉ cho dùng camera trên `localhost` hoặc HTTPS.

## Cài đặt và chạy

```bash
git clone https://github.com/nvkdzvcl/CGV-FE-ADMIN.git
cd CGV-FE-ADMIN
npm install

# tạo file cấu hình cho môi trường dev
cp .env.example .env.development

npm run dev
```

Mở <http://localhost:5174>. Dev server cũng mở cho máy khác trong mạng LAN truy cập (`host: true` trong `vite.config.js`).

## Biến môi trường

Vite đưa các biến `VITE_*` vào mã phía trình duyệt, và người dùng xem được mọi giá trị này, nên không đặt bí mật nào vào đây. Mẫu nằm trong [`.env.example`](.env.example).

| Biến | Giá trị khi chạy local | Ý nghĩa |
|---|---|---|
| `VITE_API_GATEWAY_URL` | `http://localhost:8000` | Địa chỉ Kong API Gateway |
| `VITE_ENABLE_MOCK_FALLBACK` | `false` | `true`: dùng dữ liệu mẫu khi một service chưa bật; `false`: chỉ dùng backend thật |

## Các lệnh npm

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | Chạy dev server ở cổng 5174 |
| `npm run dev:prod` | Chạy dev server với cấu hình `.env.production` |
| `npm run build` | Build bản production vào `dist/` |
| `npm run build:dev` | Build với cấu hình `.env.development` |
| `npm run preview` | Xem thử bản build trong `dist/` |
| `npm run lint` | Kiểm tra mã bằng oxlint |

Script kiểm tra trong `scripts/`:

```bash
node scripts/check-showtime-slots.mjs   # kiểm tra thuật toán gợi ý giờ chiếu, không cần backend
node scripts/check-showtimes.mjs        # đọc lịch chiếu thật qua gateway, cần backend
```

`generate_data.py` tạo file CSV 1 triệu phim để thử nhập dữ liệu khối lượng lớn.

## Cấu trúc thư mục

```text
src/
├── App.jsx              # đăng nhập, định tuyến và phân quyền theo vai trò
├── pages/               # Dashboard, Movies, Cinemas, Showtimes, Bookings, Promotions, Payments, Users, Roles
├── components/          # sidebar, header, các modal (phim, suất chiếu, sơ đồ ghế, quét QR, nhập Excel), biểu đồ doanh thu
├── services/            # adminApi.js (gọi gateway), realtimeService (SSE), exportExcel, showtimeSlots
├── utils/               # định dạng số liệu cho biểu đồ
├── data/                # dữ liệu mẫu và danh mục địa chỉ
└── styles/              # CSS theo từng nhóm màn hình
```

## Kết nối backend

Mọi yêu cầu đi qua Kong tại `VITE_API_GATEWAY_URL`, tiền tố `/api/v1`. Token đăng nhập được gửi trong header `Authorization: Bearer ...` và tự làm mới qua `/auth/refresh`.

| Nhóm API | Service phía backend | Dùng cho |
|---|---|---|
| `/auth`, `/users`, `/roles` | Identity Service | Đăng nhập, quản lý tài khoản và vai trò |
| `/catalogs/...` | Catalog Service | Phim, thể loại, diễn viên, rạp, phòng, ghế, suất chiếu |
| `/bookings/admin/...` | Booking Service | Tra cứu đơn, soát vé, hủy và hoàn vé, thống kê doanh thu |
| `/payments/admin/...` | Payment Service | Đối soát giao dịch, hoàn tiền |
| `/marketings/promotions` | Marketing Service | Voucher |
| `/media/...` | Media Service | Chữ ký upload Cloudinary, presigned URL |

Hai luồng SSE giữ màn hình luôn mới: `/catalogs/realtime/stream` (phim, rạp, suất chiếu) và `/bookings/realtime/stream` (đơn đặt vé).

## Triển khai

Dự án triển khai trên Vercel. File [`vercel.json`](vercel.json) chuyển mọi đường dẫn về `index.html` để React Router xử lý. Khi triển khai, đặt `VITE_API_GATEWAY_URL` trong phần Environment Variables của Vercel, trỏ tới gateway của môi trường production.
