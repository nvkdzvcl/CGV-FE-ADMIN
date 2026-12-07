import React, { useState } from 'react';
import { X, Upload, FileSpreadsheet, Download, CheckCircle, AlertTriangle, Check } from 'lucide-react';
import * as XLSX from 'xlsx';
import { AdminApi } from '../services/adminApi';
import { downloadShowtimeImportTemplate } from '../services/exportExcel';

const SHOWTIME_HEADER_ALIASES = {
  movieTitle: ['movietitle', 'movie', 'tênphim', 'phim', 'title'],
  cinemaName: ['cinemaname', 'cinema', 'tênrạp', 'cụmrạp', 'rạp'],
  roomName: ['roomname', 'room', 'phòngchiếu', 'phòng', 'tenphong'],
  showDate: ['showdate', 'date', 'ngàychiếu', 'ngày', 'ngaychieu'],
  startTime: ['starttime', 'start', 'giờchiếu', 'bắtđầu', 'giochieu', 'batdau'],
  endTime: ['endtime', 'end', 'kếtthúc', 'ketthuc'],
  basePrice: ['baseprice', 'price', 'giávé', 'giave', 'totalprice', 'giá'],
  viewingMode: ['viewingmode', 'hìnhthức', 'hinhthuc', 'format', 'địnhdạng', 'dinhdang']
};

const MODE_LABELS = { SUBTITLED: 'Phụ đề', DUBBED: 'Lồng tiếng', VOICEOVER: 'Thuyết minh' };
const norm = (v) => String(v ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');

// Khớp tên chính xác trước; chỉ nhận khớp một phần khi ra đúng 1 kết quả, tránh gán suất chiếu nhầm phim/rạp/phòng
function findByName(list, name) {
  const key = norm(name);
  if (!key) return null;
  const exact = list.filter(x => norm(x.name ?? x.title) === key);
  if (exact.length > 0) return exact[0];
  const partial = list.filter(x => norm(x.name ?? x.title).includes(key));
  return partial.length === 1 ? partial[0] : null;
}

// Hình thức chiếu (enum ViewingMode ở BE)
const MODE_ALIASES = [
  ['SUBTITLED', ['subtitled', 'phụ đề', 'phu de', 'sub']],
  ['DUBBED', ['dubbed', 'lồng tiếng', 'long tieng', 'dub']],
  ['VOICEOVER', ['voiceover', 'thuyết minh', 'thuyet minh']]
];
function parseMode(val) {
  const key = norm(val);
  return MODE_ALIASES.find(([, aliases]) => aliases.includes(key))?.[0] || null;
}
function movieModes(movie) {
  const list = Array.isArray(movie?.supportedModes) ? movie.supportedModes : String(movie?.supportedModes || '').split(',');
  const modes = list.map(m => String(m).trim().toUpperCase()).filter(m => MODE_ALIASES.some(([v]) => v === m));
  return modes.length > 0 ? modes : ['SUBTITLED'];
}

// Giờ trong Excel có thể là chuỗi "18:00" hoặc số thập phân của ngày (0.75 = 18:00)
function parseTime(val) {
  if (val === '' || val == null) return '';
  if (typeof val === 'number') {
    const minutes = Math.round((val % 1) * 1440) % 1440;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }
  const m = String(val).trim().match(/^(\d{1,2})[:hH.](\d{2})/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return '';
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function addMinutes(hhmm, mins) {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (h * 60 + m + mins) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function mapShowtimeHeader(headerKey) {
  if (!headerKey) return null;
  const raw = String(headerKey).trim();
  const insideParen = (raw.match(/\(([^)]+)\)/)?.[1] || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (insideParen) {
    for (const [field, aliasList] of Object.entries(SHOWTIME_HEADER_ALIASES)) {
      if (aliasList.some(a => a.toLowerCase().replace(/[^a-z0-9]/g, '') === insideParen)) {
        return field;
      }
    }
  }

  const cleaned = raw.toLowerCase().replace(/[^a-z0-9à-ỹ]/gi, '');
  for (const [field, aliasList] of Object.entries(SHOWTIME_HEADER_ALIASES)) {
    if (aliasList.some(a => a.toLowerCase().replace(/[^a-z0-9à-ỹ]/gi, '') === cleaned)) {
      return field;
    }
  }

  const sortedFields = Object.keys(SHOWTIME_HEADER_ALIASES).sort((a, b) => b.length - a.length);
  for (const field of sortedFields) {
    const aliasList = SHOWTIME_HEADER_ALIASES[field];
    if (aliasList.some(a => cleaned.includes(a.toLowerCase().replace(/[^a-z0-9à-ỹ]/gi, '')))) {
      return field;
    }
  }
  return null;
}

function parseDateFlexible(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val)) {
    // Excel trả ngày theo giờ máy; toISOString() đổi sang UTC sẽ lùi 1 ngày ở múi giờ VN
    return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;

  const dmyShortMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2})$/);
  if (dmyShortMatch) {
    const yy = dmyShortMatch[3];
    const year = parseInt(yy, 10) > 50 ? `19${yy}` : `20${yy}`;
    return `${year}-${dmyShortMatch[2].padStart(2, '0')}-${dmyShortMatch[1].padStart(2, '0')}`;
  }

  if (/^\d{5}(\.\d+)?$/.test(str)) {
    const serial = parseInt(str, 10);
    const date = new Date((serial - 25569) * 86400 * 1000);
    if (!isNaN(date.getTime())) return date.toISOString().split('T')[0];
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().split('T')[0];
  return '';
}

export default function ExcelImportShowtimeModal({ onClose, onImportDone, movies = [], cinemas = [] }) {
  const [file, setFile] = useState(null);
  const [parsedRows, setParsedRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [importResult, setImportResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const invalidCount = parsedRows.filter(r => r.errors.length > 0).length;

  // Handle File Upload & Parsing (Both XLSX and CSV)
  const handleFileChange = (e) => {
    setErrorMsg('');
    setImportResult(null);
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;

    setFile(selectedFile);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rawJson = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!rawJson || rawJson.length === 0) {
          setErrorMsg('File rỗng hoặc không có dữ liệu lịch chiếu.');
          return;
        }

        const rows = [];
        for (let i = 0; i < rawJson.length; i++) {
          const item = rawJson[i];
          const obj = {};
          Object.entries(item).forEach(([k, v]) => {
            const field = mapShowtimeHeader(k);
            if (field) obj[field] = v;
          });

          const mTitle = String(obj.movieTitle ?? '').trim();
          const cName = String(obj.cinemaName ?? '').trim();
          const rName = String(obj.roomName ?? '').trim();
          if (!mTitle && !cName && !rName) continue; // dòng trống

          const errors = [];
          const movie = findByName(movies, mTitle);
          const cinema = findByName(cinemas, cName);
          const room = cinema ? findByName(cinema.rooms || [], rName) : null;
          if (!movie) errors.push(`Không tìm thấy phim "${mTitle}"`);
          if (!cinema) errors.push(`Không tìm thấy rạp "${cName}"`);
          else if (!room) errors.push(`Rạp không có phòng "${rName}"`);

          const date = parseDateFlexible(obj.showDate);
          const startTime = parseTime(obj.startTime);
          if (!date) errors.push('Ngày chiếu không hợp lệ');
          if (!startTime) errors.push('Giờ bắt đầu không hợp lệ');
          const duration = Number(movie?.duration || movie?.durationMinutes) || 120;
          // Trống giờ kết thúc: thời lượng phim + 15 phút dọn phòng
          const endTime = parseTime(obj.endTime) || (startTime ? addMinutes(startTime, duration + 15) : '');

          const modes = movieModes(movie);
          const rawMode = String(obj.viewingMode ?? '').trim();
          // File mẫu cũ ghi 2D/3D ở cột này: đó là định dạng phòng, bỏ qua và dùng hình thức đầu tiên của phim
          const askedMode = parseMode(rawMode);
          if (askedMode && movie && !modes.includes(askedMode)) {
            errors.push(`Phim không có hình thức "${rawMode}"`);
          }

          const price = Number(String(obj.basePrice ?? '').replace(/[^0-9]/g, ''));
          rows.push({
            lineNumber: i + 2,
            movieTitle: movie ? movie.title : mTitle,
            movieId: movie?.id,
            cinemaName: cinema ? cinema.name : cName,
            roomName: room ? room.name : rName,
            roomId: room?.id,
            format: room?.format || '2D',
            viewingMode: askedMode || modes[0],
            date,
            startTime,
            endTime,
            basePrice: price > 0 ? price : 90000,
            errors
          });
        }

        if (rows.length === 0) {
          setErrorMsg('Không tìm thấy dòng lịch chiếu hợp lệ nào trong file.');
          return;
        }

        setParsedRows(rows);
      } catch (err) {
        setErrorMsg('Không thể đọc file: ' + err.message);
      }
    };
    reader.readAsArrayBuffer(selectedFile);
  };

  // Execute Batch Import
  const handleStartImport = async () => {
    if (parsedRows.every(r => r.errors.length > 0)) return;
    setImporting(true);
    setProgress(0);

    const validRows = parsedRows.filter(r => r.errors.length === 0);
    let successCount = 0;
    const failures = [];

    for (let i = 0; i < validRows.length; i++) {
      const st = validRows[i];
      try {
        const start = new Date(`${st.date}T${st.startTime}:00+07:00`);
        const end = new Date(`${st.date}T${st.endTime}:00+07:00`);
        // Suất chiếu qua nửa đêm (23:00 → 01:10) kết thúc vào ngày hôm sau
        if (end <= start) end.setDate(end.getDate() + 1);

        await AdminApi.createShowtime({
          movieId: st.movieId,
          roomId: st.roomId,
          showDate: st.date,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          basePrice: st.basePrice,
          format: st.format,
          viewingMode: st.viewingMode
        });
        successCount++;
      } catch (err) {
        failures.push({ lineNumber: st.lineNumber, message: err?.message || 'Lỗi không xác định' });
      }

      const pct = Math.min(100, Math.round(((i + 1) / validRows.length) * 100));
      setProgress(pct);
    }

    setImporting(false);
    setImportResult({
      total: parsedRows.length,
      success: successCount,
      failed: failures.length,
      skipped: parsedRows.length - validRows.length,
      failures
    });

    if (onImportDone) onImportDone();
  };

  return (
    <div className="modal-admin-overlay" onClick={onClose}>
      <div className="modal-admin-window" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
        <div className="modal-admin-header">
          <h3 style={{ fontSize: '1.2rem', color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileSpreadsheet size={20} color="var(--admin-primary)" />
            Import Lịch Chiếu Phim Từ File Excel / CSV
          </h3>
          <button onClick={onClose} style={{ color: 'var(--admin-text-muted)' }}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-admin-body">
          <div style={{
            background: 'rgba(255,255,255,0.02)', border: '1px solid var(--admin-border)',
            borderRadius: 10, padding: 14, display: 'flex', justifyContent: 'space-between',
            alignItems: 'center', gap: 12
          }}>
            <div>
              <div style={{ color: '#fff', fontWeight: 600, fontSize: '0.9rem' }}>File mẫu lịch chiếu:</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted)', marginTop: 2 }}>
                Các cột: movieTitle, cinemaName, roomName, showDate, startTime, endTime (trống = tự tính), basePrice, viewingMode (Phụ đề / Lồng tiếng / Thuyết minh)
              </div>
            </div>
            <button
              type="button"
              className="btn-admin-secondary"
              onClick={downloadShowtimeImportTemplate}
              style={{ fontSize: '0.8rem', padding: '6px 12px' }}
            >
              <Download size={14} /> Tải file mẫu có ComboBox (.XLSX)
            </button>
          </div>

          <div style={{
            marginTop: 16, border: '2px dashed var(--admin-border)',
            borderRadius: 12, padding: 24, textAlign: 'center',
            background: 'rgba(9, 13, 22, 0.4)', position: 'relative'
          }}>
            <Upload size={36} color="var(--admin-primary)" style={{ margin: '0 auto 8px' }} />
            <div style={{ color: '#fff', fontSize: '0.9rem', fontWeight: 600 }}>
              {file ? file.name : 'Kéo thả hoặc nhấn để chọn file Excel / CSV lịch chiếu'}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted)', marginTop: 4 }}>
              Hỗ trợ định dạng CSV, XLSX. Hệ thống tự động match với Danh mục Phim & Cụm Rạp.
            </div>
            <input
              type="file"
              accept=".csv, .xlsx, .xls"
              onChange={handleFileChange}
              style={{
                position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                opacity: 0, cursor: 'pointer'
              }}
            />
          </div>

          {errorMsg && (
            <div style={{
              marginTop: 12, padding: 10, borderRadius: 8,
              background: 'rgba(239, 68, 68, 0.15)', border: '1px solid #ef4444',
              color: '#f87171', fontSize: '0.82rem'
            }}>
              {errorMsg}
            </div>
          )}

          {parsedRows.length > 0 && !importResult && (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: '0.85rem', color: '#fff', fontWeight: 600 }}>
                  Đã đọc {parsedRows.length} suất chiếu:
                </span>
                {invalidCount > 0
                  ? <span className="status-pill warning">{invalidCount} dòng lỗi sẽ bị bỏ qua</span>
                  : <span className="status-pill success">Đã map Rạp & Phim</span>}
              </div>

              <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--admin-border)', borderRadius: 8 }}>
                <table className="admin-data-table" style={{ fontSize: '0.78rem' }}>
                  <thead>
                    <tr>
                      <th>Phim</th>
                      <th>Cụm Rạp & Phòng</th>
                      <th>Ngày</th>
                      <th>Khung giờ</th>
                      <th>Hình thức</th>
                      <th>Giá vé</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...parsedRows].sort((a, b) => b.errors.length - a.errors.length).slice(0, 50).map(r => (
                      <tr key={r.lineNumber} style={r.errors.length > 0 ? { background: 'rgba(239,68,68,0.08)' } : undefined}>
                        <td>
                          <strong style={{ color: '#fff' }}>{r.movieTitle}</strong>
                          {r.errors.length > 0 && (
                            <div style={{ color: '#f87171', fontSize: '0.72rem' }}>Dòng {r.lineNumber}: {r.errors.join('; ')}</div>
                          )}
                        </td>
                        <td>{r.cinemaName} • {r.roomName}</td>
                        <td>{r.date}</td>
                        <td>{r.startTime} — {r.endTime}</td>
                        <td>{MODE_LABELS[r.viewingMode] || r.viewingMode} • {r.format}</td>
                        <td>{r.basePrice.toLocaleString('vi-VN')}đ</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importing && (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: '#fff', marginBottom: 6 }}>
                <span>Đang điều phối và lưu lịch chiếu vào CatalogService...</span>
                <strong>{progress}%</strong>
              </div>
              <div style={{ height: 8, background: '#1e293b', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${progress}%`, background: 'var(--admin-primary)', transition: 'width 0.2s ease' }} />
              </div>
            </div>
          )}

          {importResult && (
            <div style={{
              marginTop: 16, padding: 14, borderRadius: 10,
              background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10b981',
              color: '#34d399', fontSize: '0.88rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 4 }}>
                <CheckCircle size={20} />
                Đã hoàn tất nạp lịch chiếu vào Catalog!
              </div>
              <div>Tổng: <strong>{importResult.total}</strong> | Thành công: <strong>{importResult.success}</strong> | Thất bại: <strong>{importResult.failed}</strong> | Bỏ qua do lỗi dữ liệu: <strong>{importResult.skipped}</strong></div>
              {importResult.failures.slice(0, 5).map(f => (
                <div key={f.lineNumber} style={{ color: '#f87171', fontSize: '0.8rem', marginTop: 4 }}>Dòng {f.lineNumber}: {f.message}</div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-admin-footer">
          <button className="btn-admin-secondary" onClick={onClose}>
            Đóng
          </button>
          {parsedRows.length > 0 && !importResult && (
            <button
              className="btn-admin-primary"
              disabled={importing || invalidCount === parsedRows.length}
              onClick={handleStartImport}
            >
              <Check size={16} />
              {importing ? `Đang nạp (${progress}%)...` : `Nạp ${parsedRows.length - invalidCount} Suất Chiếu`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
