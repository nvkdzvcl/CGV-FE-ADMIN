import React, { useState, useEffect, useRef } from 'react';
import { X, Film, Check, Plus, Trash2, Upload, Play, User, ImagePlus } from 'lucide-react';
import { AdminApi } from '../services/adminApi';
import { vietnamToday } from '../services/showtimeSlots';
import '../styles/admin-movie-form.css';

// Hình thức chiếu của phim (khớp enum ViewingMode ở BE và nhãn ở FE người dùng).
// Định dạng 2D/3D/IMAX/4DX thuộc về phòng chiếu, không lưu ở phim.
const SUPPORTED_MODES = [
  { value: 'SUBTITLED', label: 'Phụ đề' },
  { value: 'DUBBED', label: 'Lồng tiếng' },
  { value: 'VOICEOVER', label: 'Thuyết minh' }
];
const MODE_VALUES = SUPPORTED_MODES.map(m => m.value);

function parseModes(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  const modes = list.map(s => String(s).trim().toUpperCase()).filter(m => MODE_VALUES.includes(m));
  return modes.length > 0 ? modes : ['SUBTITLED'];
}
const LANGUAGES = ['Tiếng Việt', 'English', 'Song ngữ (Vi-Anh)', 'Phương ngữ khác'];
const CAST_ROLES = [
  { value: 'LEAD', label: 'Diễn viên chính (Lead)' },
  { value: 'SUPPORTING', label: 'Diễn viên phụ (Supporting)' },
  { value: 'DIRECTOR', label: 'Đạo diễn (Director)' },
  { value: 'CAMEO', label: 'Khách mời (Cameo)' }
];

function extractYoutubeId(url) {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

const MAX_URL_LENGTH = 2048;
const IMAGE_LINK_HINT = 'Có thể đây là link trang web chứ không phải link ảnh: mở ảnh, chuột phải → "Sao chép địa chỉ hình ảnh" rồi dán lại.';

// Thử tải URL như một <img>: link trang web (Wikipedia, bài báo...) sẽ lỗi, link ảnh thật sẽ tải được.
function checkImageUrl(url, timeoutMs = 10000) {
  return new Promise(resolve => {
    const img = new Image();
    const timer = setTimeout(() => { img.src = ''; resolve(false); }, timeoutMs);
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0); };
    img.onerror = () => { clearTimeout(timer); resolve(false); };
    img.src = url;
  });
}

function BrokenImageHint() {
  return (
    <div role="alert" style={{ marginTop: 6, fontSize: '0.74rem', color: '#f87171', lineHeight: 1.4 }}>
      ⚠️ Không hiển thị được ảnh từ link này. {IMAGE_LINK_HINT}
    </div>
  );
}

export default function MovieModal({ movie, onClose, onSave }) {
  const isEdit = Boolean(movie);
  const fileInputRef = useRef(null);

  const [formData, setFormData] = useState({
    title: movie?.title || '',
    originalTitle: movie?.originalTitle || '',
    director: movie?.director || '',
    durationMinutes: movie?.duration || movie?.durationMinutes || 120,
    ageRating: movie?.ageRating || 'P',
    showingStatus: movie?.showingStatus || 'NOW_SHOWING',
    releaseDate: movie?.releaseDate ? String(movie.releaseDate).substring(0, 10) : vietnamToday(),
    endDate: movie?.endDate ? String(movie.endDate).substring(0, 10) : '',
    posterUrl: movie?.posterUrl || movie?.poster || '',
    backdropUrl: movie?.backdropUrl || '',
    trailerYoutubeUrl: movie?.trailerYoutubeUrl || '',
    synopsis: movie?.synopsis || '',
    language: movie?.language || 'Tiếng Việt',
    country: movie?.country || '',
    subtitle: movie?.subtitle || '',
    supportedModes: parseModes(movie?.supportedModes),
    isFeatured: movie?.isFeatured || false,
    genreIds: [],
    status: movie?.status || 'ACTIVE'
  });

  const [genres, setGenres] = useState([]);
  const [castList, setCastList] = useState([]);
  const [newCast, setNewCast] = useState({ actorName: '', role: 'LEAD', roleType: 'LEAD', characterName: '', avatarUrl: '', displayOrder: 1 });
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadStep, setUploadStep] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [brokenUrls, setBrokenUrls] = useState({});
  const markBroken = (url) => { if (url) setBrokenUrls(prev => (prev[url] ? prev : { ...prev, [url]: true })); };
  const markLoaded = (url) => { if (url) setBrokenUrls(prev => (prev[url] ? { ...prev, [url]: false } : prev)); };

  useEffect(() => {
    AdminApi.getGenres().then(data => {
      setGenres(data);
      // Pre-select genres from movie
      if (movie?.genres && Array.isArray(movie.genres)) {
        const ids = movie.genres.map(g => g.id || g).filter(Boolean);
        setFormData(prev => ({ ...prev, genreIds: ids }));
      } else if (movie?.genreIds && Array.isArray(movie.genreIds)) {
        setFormData(prev => ({ ...prev, genreIds: movie.genreIds }));
      }
    }).catch(() => {});

    if (isEdit && movie?.id) {
      AdminApi.getMovieCast(movie.id).then(cast => {
        setCastList(Array.isArray(cast) ? cast : []);
      }).catch(() => {});
    }
  }, []);

  const handleChange = (field, val) => {
    setFormData(prev => {
      const next = { ...prev, [field]: val };
      if ((field === 'releaseDate' || field === 'endDate') && next.releaseDate && (!next.endDate || next.endDate >= next.releaseDate)) {
        const today = vietnamToday();
        next.showingStatus = next.endDate && next.endDate < today ? 'ENDED'
          : next.releaseDate > today ? 'COMING_SOON' : 'NOW_SHOWING';
      }
      return next;
    });
  };

  const toggleGenre = (genreId) => {
    setFormData(prev => ({
      ...prev,
      genreIds: prev.genreIds.includes(genreId)
        ? prev.genreIds.filter(id => id !== genreId)
        : [...prev.genreIds, genreId]
    }));
  };

  const toggleMode = (mode) => {
    setFormData(prev => ({
      ...prev,
      supportedModes: prev.supportedModes.includes(mode)
        ? prev.supportedModes.filter(m => m !== mode)
        : [...prev.supportedModes, mode]
    }));
  };

  const acceptPosterFile = (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setSubmitError('Poster phải là ảnh JPG, PNG hoặc WEBP.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setSubmitError('Ảnh poster tối đa 10MB.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setSubmitError('');
  };

  const handleFileSelect = (e) => acceptPosterFile(e.target.files?.[0]);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    acceptPosterFile(e.dataTransfer.files?.[0]);
  };

  const handleRemoveFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddCast = () => {
    if (!newCast.actorName?.trim()) return;
    const roleVal = newCast.roleType || newCast.role || 'LEAD';
    setCastList(prev => [...prev, {
      ...newCast,
      actorName: newCast.actorName.trim(),
      characterName: newCast.characterName?.trim() || '',
      role: roleVal,
      roleType: roleVal,
      avatarUrl: newCast.avatarUrl?.trim() || '',
      displayOrder: prev.length + 1,
      id: `temp-${Date.now()}`
    }]);
    setNewCast({ actorName: '', role: 'LEAD', roleType: 'LEAD', characterName: '', avatarUrl: '', displayOrder: castList.length + 2 });
  };

  const handleRemoveCast = (castId) => {
    setCastList(prev => prev.filter(c => c.id !== castId));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (formData.endDate && formData.releaseDate && formData.endDate < formData.releaseDate) {
      setSubmitError('Ngày kết thúc chiếu không được trước ngày khởi chiếu.');
      return;
    }
    if (!formData.releaseDate) {
      setSubmitError('Cần ngày khởi chiếu để xác định trạng thái phim.');
      return;
    }
    setSubmitting(true);
    try {
      // Kiểm tra mọi link ảnh trước khi lưu, tránh lưu link trang web hoặc link quá dài (DB sẽ từ chối)
      const imageLinks = [
        !selectedFile && { label: 'Poster', url: formData.posterUrl?.trim() },
        { label: 'Ảnh nền ngang', url: formData.backdropUrl?.trim() },
        ...[...castList, newCast].map(c => ({ label: `Ảnh đại diện của "${c.actorName?.trim() || 'diễn viên đang nhập'}"`, url: c.avatarUrl?.trim() }))
      ].filter(x => x && x.url);
      const tooLong = imageLinks.filter(x => x.url.length > MAX_URL_LENGTH);
      if (tooLong.length) {
        setSubmitError(`Link quá dài (tối đa ${MAX_URL_LENGTH} ký tự): ${tooLong.map(x => x.label).join(', ')}.`);
        return;
      }
      setUploadStep('Đang kiểm tra link ảnh...');
      const checks = await Promise.all(imageLinks.map(async x => ({ ...x, ok: await checkImageUrl(x.url) })));
      const broken = checks.filter(x => !x.ok);
      if (broken.length) {
        broken.forEach(x => markBroken(x.url));
        setSubmitError(`Không tải được ảnh từ link của: ${broken.map(x => x.label).join(', ')}. ${IMAGE_LINK_HINT}`);
        return;
      }

      let finalPosterUrl = formData.posterUrl;

      if (selectedFile) {
        setUploadStep('Đang tải ảnh lên Cloudinary...');
        const uploadResult = await AdminApi.uploadMedia(selectedFile);
        finalPosterUrl = uploadResult?.url || uploadResult?.fileUrl || uploadResult?.publicUrl || uploadResult;
      }

      setUploadStep('Đang lưu thông tin phim...');

      // Tự động gộp diễn viên đang nhập dở vào danh sách nếu người dùng quên ấn "Lưu diễn viên"
      let finalCastList = [...castList];
      if (newCast.actorName?.trim()) {
        const roleVal = newCast.roleType || newCast.role || 'LEAD';
        finalCastList.push({
          ...newCast,
          actorName: newCast.actorName.trim(),
          characterName: newCast.characterName?.trim() || '',
          role: roleVal,
          roleType: roleVal,
          avatarUrl: newCast.avatarUrl?.trim() || '',
          displayOrder: finalCastList.length + 1,
          id: `temp-${Date.now()}`
        });
      }

      const payload = {
        ...formData,
        posterUrl: finalPosterUrl,
        releaseDate: formData.releaseDate ? formData.releaseDate : null,
        endDate: formData.endDate ? formData.endDate : null,
        durationMinutes: Number(formData.durationMinutes || 120),
        cast: finalCastList.map((c, idx) => ({
          id: c.id,
          actorName: c.actorName?.trim(),
          role: c.roleType || c.role || 'LEAD',
          roleType: c.roleType || c.role || 'LEAD',
          characterName: c.characterName?.trim() || '',
          avatarUrl: c.avatarUrl?.trim() || '',
          displayOrder: Number(c.displayOrder || idx + 1)
        }))
      };
      await onSave(payload);
      onClose();
    } catch (err) {
      setSubmitError(err.message || 'Lỗi lưu thông tin phim');
    } finally {
      setSubmitting(false);
      setUploadStep('');
    }
  };

  const ytId = extractYoutubeId(formData.trailerYoutubeUrl);
  const posterSrc = previewUrl || formData.posterUrl;
  const roleLabel = (c) => CAST_ROLES.find(r => r.value === (c.roleType || c.role))?.label || c.roleType || c.role;
  const submitOnEnter = (e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddCast(); } };

  return (
    <div className="modal-admin-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !submitting) onClose(); }}>
      <div className="modal-admin-window movie-form-window" role="dialog" aria-modal="true" aria-labelledby="movie-form-title">
        <div className="modal-admin-header">
          <h3 id="movie-form-title" style={{ fontSize: '1.2rem', color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Film size={18} />
            {isEdit ? 'Chỉnh sửa phim' : 'Thêm phim mới'}
          </h3>
          <button type="button" onClick={onClose} disabled={submitting} style={{ color: 'var(--admin-text-muted)' }} aria-label="Đóng"><X size={20} /></button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="movie-form-body">
            {submitError && (
              <div role="alert" style={{
                background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)',
                padding: '10px 14px', borderRadius: 8, color: '#f87171', fontSize: '0.85rem',
                marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8
              }}>
                ⚠️ <span>{submitError}</span>
              </div>
            )}

            <div className="movie-form-grid">
              {/* ── Cột trái: poster, trailer, phiên bản, nổi bật ── */}
              <div className="movie-form-media">
                <div>
                  <span className="movie-form-label">Poster phim</span>
                  <input type="file" ref={fileInputRef} accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }}
                    onChange={handleFileSelect} />
                  <button type="button"
                    className={`poster-drop ${dragging ? 'dragging' : ''}`}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={handleDrop}
                    aria-label="Chọn hoặc kéo thả ảnh poster">
                    {posterSrc ? (
                      <>
                        <img src={posterSrc} alt="Poster"
                          onLoad={(e) => { e.currentTarget.style.display = ''; if (!previewUrl) markLoaded(posterSrc); }}
                          onError={(e) => { e.currentTarget.style.display = 'none'; if (!previewUrl) markBroken(posterSrc); }} />
                        <span className="poster-overlay">
                          {selectedFile ? <span className="poster-pending">Chờ tải lên</span> : <span>Ảnh hiện tại</span>}
                          <span>Bấm hoặc thả ảnh để đổi</span>
                        </span>
                      </>
                    ) : (
                      <>
                        <ImagePlus size={34} />
                        <span>Kéo thả poster vào đây<br />hoặc bấm để chọn ảnh<br /><small>JPG, PNG, WEBP · tối đa 10MB · tỉ lệ 2:3</small></span>
                      </>
                    )}
                  </button>
                  {selectedFile && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: '0.74rem', color: '#34d399' }}>
                      <Upload size={12} />
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {selectedFile.name} ({(selectedFile.size / 1024 / 1024).toFixed(1)}MB) — tải lên khi bấm Lưu
                      </span>
                      <button type="button" className="icon-btn danger" onClick={handleRemoveFile} title="Bỏ ảnh đã chọn"><X size={13} /></button>
                    </div>
                  )}
                  <input type="url" value={formData.posterUrl} style={{ marginTop: 8 }}
                    onChange={e => {
                      handleChange('posterUrl', e.target.value);
                      if (selectedFile) handleRemoveFile();
                    }}
                    placeholder="Hoặc dán URL ảnh poster (https://...)" aria-label="URL poster" />
                  {!selectedFile && brokenUrls[formData.posterUrl] && <BrokenImageHint />}
                </div>

                <div>
                  <span className="movie-form-label">Ảnh nền ngang (banner trang chủ)</span>
                  <input type="url" value={formData.backdropUrl}
                    onChange={e => handleChange('backdropUrl', e.target.value)}
                    placeholder="URL ảnh ngang 16:9 (https://...)" aria-label="URL ảnh nền ngang" />
                  {formData.backdropUrl && !brokenUrls[formData.backdropUrl] && (
                    <img src={formData.backdropUrl} alt="Xem trước ảnh nền" loading="lazy"
                      onLoad={() => markLoaded(formData.backdropUrl)}
                      onError={() => markBroken(formData.backdropUrl)}
                      style={{ marginTop: 6, width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 8 }} />
                  )}
                  {formData.backdropUrl && brokenUrls[formData.backdropUrl] && <BrokenImageHint />}
                  {!formData.backdropUrl && (
                    <div style={{ marginTop: 6, fontSize: '0.74rem', color: 'var(--admin-text-muted)' }}>
                      Để trống thì trang chủ dùng poster dọc làm ảnh nền.
                    </div>
                  )}
                </div>

                <div>
                  <span className="movie-form-label">Trailer YouTube</span>
                  <input type="url" value={formData.trailerYoutubeUrl}
                    onChange={e => handleChange('trailerYoutubeUrl', e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..." aria-label="Link trailer YouTube" />
                  {ytId && (
                    <a className="trailer-thumb" href={`https://www.youtube.com/watch?v=${ytId}`} target="_blank" rel="noreferrer" title="Xem trailer trên YouTube">
                      <img src={`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`} alt="Ảnh trailer" />
                      <span><Play size={18} color="#fff" fill="#fff" /></span>
                    </a>
                  )}
                  {formData.trailerYoutubeUrl && !ytId && (
                    <div style={{ marginTop: 6, fontSize: '0.75rem', color: '#f59e0b' }}>⚠️ Link YouTube không hợp lệ.</div>
                  )}
                </div>

                <div>
                  <span className="movie-form-label">Hình thức chiếu</span>
                  <div className="chip-row">
                    {SUPPORTED_MODES.map(({ value, label }) => {
                      const on = formData.supportedModes.includes(value);
                      return (
                        <button key={value} type="button" className={`chip-toggle ${on ? 'on' : ''}`} aria-pressed={on}
                          onClick={() => toggleMode(value)}>
                          {on && <Check size={12} />}{label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="featured-toggle">
                  <button type="button" className={`switch ${formData.isFeatured ? 'on' : ''}`} role="switch"
                    aria-checked={formData.isFeatured} aria-label="Phim nổi bật"
                    onClick={() => handleChange('isFeatured', !formData.isFeatured)} />
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#fff' }}>Phim nổi bật</div>
                    <div style={{ fontSize: '0.74rem', color: formData.isFeatured ? '#34d399' : 'var(--admin-text-muted)' }}>
                      {formData.isFeatured ? 'Hiển thị ở trang chủ' : 'Không hiển thị ở trang chủ'}
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Cột phải: thông tin phim ── */}
              <div className="movie-form-info">
                <div className="form-field span-6">
                  <label>Tên phim (tiếng Việt) <span style={{ color: '#f87171' }}>*</span></label>
                  <input type="text" required value={formData.title}
                    onChange={e => handleChange('title', e.target.value)}
                    placeholder="Ví dụ: Thế Giới Khủng Long: Tái Sinh" />
                </div>
                <div className="form-field span-6">
                  <label>Tên gốc</label>
                  <input type="text" value={formData.originalTitle}
                    onChange={e => handleChange('originalTitle', e.target.value)}
                    placeholder="Jurassic World Rebirth" />
                </div>
                <div className="form-field span-4">
                  <label>Đạo diễn</label>
                  <input type="text" value={formData.director}
                    onChange={e => handleChange('director', e.target.value)}
                    placeholder="Gareth Edwards" />
                </div>
                <div className="form-field span-2">
                  <label>Thời lượng (phút) <span style={{ color: '#f87171' }}>*</span></label>
                  <input type="number" required min={1} max={600} value={formData.durationMinutes}
                    onChange={e => handleChange('durationMinutes', Number(e.target.value))} />
                </div>
                <div className="form-field span-3">
                  <label>Độ tuổi</label>
                  <select value={formData.ageRating} onChange={e => handleChange('ageRating', e.target.value)}>
                    <option value="P">P — Mọi lứa tuổi</option>
                    <option value="K">K — Dưới 13 tuổi, có người giám hộ</option>
                    <option value="T13">T13 — Từ 13 tuổi</option>
                    <option value="T16">T16 — Từ 16 tuổi</option>
                    <option value="T18">T18 — Từ 18 tuổi</option>
                  </select>
                </div>
                <div className="form-field span-3">
                  <label>Trạng thái chiếu</label>
                  <span className={`status-pill ${formData.showingStatus}`}>
                    {{ NOW_SHOWING: 'Đang chiếu', COMING_SOON: 'Sắp chiếu', ENDED: 'Đã kết thúc' }[formData.showingStatus] || formData.showingStatus}
                  </span>
                  <small>Tự tính theo ngày khởi chiếu và kết thúc (giờ Việt Nam).</small>
                </div>
                <div className="form-field span-2">
                  <label>Quốc gia</label>
                  <input type="text" list="movie-country-options" value={formData.country}
                    onChange={e => handleChange('country', e.target.value)}
                    placeholder="Việt Nam, Mỹ..." maxLength={100} />
                  <datalist id="movie-country-options">
                    {['Việt Nam', 'Mỹ', 'Hàn Quốc', 'Nhật Bản', 'Trung Quốc', 'Thái Lan', 'Anh', 'Pháp'].map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>
                <div className="form-field span-2">
                  <label>Ngôn ngữ</label>
                  <select value={formData.language} onChange={e => handleChange('language', e.target.value)}>
                    {LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
                <div className="form-field span-2">
                  <label>Phụ đề</label>
                  <input type="text" value={formData.subtitle}
                    onChange={e => handleChange('subtitle', e.target.value)}
                    placeholder="Phụ đề tiếng Việt" />
                </div>
                <div className="form-field span-3">
                  <label>Ngày khởi chiếu <span style={{ color: '#f87171' }}>*</span></label>
                  <input type="date" required value={formData.releaseDate}
                    onChange={e => handleChange('releaseDate', e.target.value)} />
                </div>
                <div className="form-field span-3">
                  <label>Ngày kết thúc chiếu (dự kiến)</label>
                  <input type="date" value={formData.endDate}
                    min={formData.releaseDate || undefined}
                    onChange={e => handleChange('endDate', e.target.value)} />
                </div>
                <div className="form-field span-6">
                  <label>Thể loại</label>
                  {genres.length === 0 ? (
                    <small>Chưa tải được danh mục thể loại.</small>
                  ) : (
                    <div className="chip-row">
                      {genres.map(g => {
                        const on = formData.genreIds.includes(g.id);
                        return (
                          <button key={g.id} type="button" className={`chip-toggle ${on ? 'on' : ''}`} aria-pressed={on}
                            onClick={() => toggleGenre(g.id)}>
                            {on && <Check size={12} />}{g.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="form-field span-6">
                  <label>Tóm tắt nội dung</label>
                  <textarea rows={4} value={formData.synopsis}
                    onChange={e => handleChange('synopsis', e.target.value)}
                    placeholder="Nội dung tóm tắt phim..." />
                </div>
              </div>
            </div>

            {/* ── Diễn viên & đội ngũ ── */}
            <section className="cast-section">
              <h4>Diễn viên & đội ngũ ({castList.length})</h4>
              <div className="cast-grid">
                <span />
                <span className="cast-head">Tên</span>
                <span className="cast-head">Vai trò</span>
                <span className="cast-head">Nhân vật</span>
                <span className="cast-head">Ảnh đại diện (URL)</span>
                <span />

                {castList.map(cast => (
                  <React.Fragment key={cast.id}>
                    {cast.avatarUrl
                      ? <img className="cast-avatar" src={cast.avatarUrl} alt={cast.actorName} />
                      : <span className="cast-avatar"><User size={18} /></span>}
                    <span className="cast-cell" title={cast.actorName}>{cast.actorName}</span>
                    <span><span className="cast-role">{roleLabel(cast)}</span></span>
                    <span className={`cast-cell ${cast.characterName ? '' : 'muted'}`}>{cast.characterName || '—'}</span>
                    <span className="cast-cell muted" title={cast.avatarUrl}>{cast.avatarUrl || '—'}</span>
                    <button type="button" className="icon-btn danger" onClick={() => handleRemoveCast(cast.id)} title="Xóa khỏi danh sách">
                      <Trash2 size={15} />
                    </button>
                  </React.Fragment>
                ))}

                {/* Hàng nhập mới: Enter để thêm; nếu quên bấm thêm, khi lưu phim vẫn được gộp vào */}
                {newCast.avatarUrl
                  ? <img className="cast-avatar" src={newCast.avatarUrl} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
                  : <span className="cast-avatar" style={{ opacity: 0.5 }}><Plus size={16} /></span>}
                <input type="text" value={newCast.actorName} aria-label="Tên diễn viên mới"
                  onChange={e => setNewCast(p => ({ ...p, actorName: e.target.value }))}
                  onKeyDown={submitOnEnter}
                  placeholder="Tên diễn viên / đạo diễn" />
                <select value={newCast.roleType || newCast.role} aria-label="Vai trò"
                  onChange={e => setNewCast(p => ({ ...p, role: e.target.value, roleType: e.target.value }))}>
                  {CAST_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <input type="text" value={newCast.characterName} aria-label="Tên nhân vật"
                  onChange={e => setNewCast(p => ({ ...p, characterName: e.target.value }))}
                  onKeyDown={submitOnEnter}
                  placeholder="Ví dụ: Hai Phượng" />
                <input type="url" value={newCast.avatarUrl} aria-label="URL ảnh đại diện"
                  onChange={e => setNewCast(p => ({ ...p, avatarUrl: e.target.value }))}
                  onKeyDown={submitOnEnter}
                  placeholder="https://..." />
                <button type="button" className="icon-btn add" onClick={handleAddCast} disabled={!newCast.actorName?.trim()} title="Thêm vào danh sách">
                  <Plus size={15} />
                </button>
              </div>
            </section>
          </div>

          <div className="modal-admin-footer">
            <span style={{ marginRight: 'auto', fontSize: '0.76rem', color: 'var(--admin-text-muted)' }}>
              <span style={{ color: '#f87171' }}>*</span> Trường bắt buộc
            </span>
            <button type="button" className="btn-admin-secondary" onClick={onClose} disabled={submitting}>Hủy</button>
            <button type="submit" className="btn-admin-primary" disabled={submitting}>
              <Check size={16} /> {submitting ? (uploadStep || 'Đang lưu...') : (isEdit ? 'Cập nhật phim' : 'Tạo phim mới')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
