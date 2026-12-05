import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X, QrCode, CheckCircle2, AlertTriangle, AlertCircle, Camera,
  Keyboard, RefreshCw, Upload, Image as ImageIcon,
  Volume2, VolumeX, History, Check, Clock
} from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { AdminApi, formatVnDateTime } from '../services/adminApi';
import '../styles/admin-qr.css';

// Synthesize pleasant sound effects using Web Audio API (No external sound files required)
function playScanSound(type = 'success', enabled = true) {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (type === 'success') {
      // Harmonic 2-tone melodic chime (880Hz -> 1320Hz)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1320, now + 0.08);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.32);

      // Haptic vibration feedback for mobile / tablet devices
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(80);
      }
    } else {
      // 2-tone warning alert buzzer (220Hz -> 160Hz sawtooth)
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.setValueAtTime(160, now + 0.12);
      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);

      // Haptic vibration alert for error
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([150, 80, 150]);
      }
    }
  } catch (e) {
    console.warn('[Audio play blocked/unsupported]', e);
  }
}

export default function QrScannerModal({ onClose, onSuccessCheckIn, onErrorCheckIn }) {
  const [ticketCode, setTicketCode] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [mode, setMode] = useState('camera'); // 'camera' | 'upload' | 'manual'
  const [cameraLoading, setCameraLoading] = useState(false);
  const [fileScanning, setFileScanning] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  // Gate staff utilities
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoScanNext, setAutoScanNext] = useState(true);
  const [countdown, setCountdown] = useState(0);
  const [scanHistory, setScanHistory] = useState([]);
  const [dragOver, setDragOver] = useState(false);

  const scannerRef = useRef(null);
  const isScanningRef = useRef(false);
  const fileInputRef = useRef(null);
  const countdownTimerRef = useRef(null);

  // Stop scanner helper
  const stopScanner = useCallback(async () => {
    if (scannerRef.current) {
      try {
        if (isScanningRef.current) {
          isScanningRef.current = false;
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch (err) {
        console.warn('[stopScanner error]', err);
      }
      scannerRef.current = null;
    }
    setCameraLoading(false);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopScanner();
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
      }
    };
  }, [stopScanner]);

  // Start Html5Qrcode scanner
  const startScanner = useCallback(async (targetDeviceId = null) => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      setCountdown(0);
    }
    await stopScanner();
    setCameraError(null);
    setVerifyResult(null);
    setCameraLoading(true);
    setMode('camera');

    // Give DOM a tick to ensure #cgv-qr-reader is mounted
    setTimeout(async () => {
      const container = document.getElementById('cgv-qr-reader');
      if (!container) {
        setCameraLoading(false);
        return;
      }

      try {
        const html5QrCode = new Html5Qrcode('cgv-qr-reader', {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.PDF_417,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
          ],
          verbose: false
        });
        scannerRef.current = html5QrCode;

        // Fetch available cameras
        const cams = await Html5Qrcode.getCameras().catch(() => []);
        setDevices(cams);

        let cameraConfig;
        if (targetDeviceId) {
          cameraConfig = { deviceId: { exact: targetDeviceId } };
          setSelectedDeviceId(targetDeviceId);
        } else if (cams.length > 0) {
          cameraConfig = cams[0].id;
          setSelectedDeviceId(cams[0].id);
        } else {
          cameraConfig = { facingMode: 'environment' };
        }

        await html5QrCode.start(
          cameraConfig,
          {
            fps: 15,
            qrbox: (viewWidth, viewHeight) => {
              const minDim = Math.min(viewWidth, viewHeight);
              return {
                width: Math.min(320, Math.floor(minDim * 0.85)),
                height: Math.min(260, Math.floor(minDim * 0.75))
              };
            },
            aspectRatio: 1.333333
          },
          async (decodedText) => {
            if (decodedText) {
              setTicketCode(decodedText);
              await stopScanner();
              // Trigger verification immediately
              handleVerifyCode(decodedText);
            }
          },
          () => {
            // Frame search failure, normal while scanning
          }
        );

        isScanningRef.current = true;
        setCameraLoading(false);
      } catch (err) {
        console.error('Camera scan failed to start:', err);
        setCameraLoading(false);
        isScanningRef.current = false;
        setCameraError(
          'Không thể khởi động camera: ' + (err.message || err) +
          '. Vui lòng kiểm tra quyền truy cập camera hoặc dùng tính năng Tải ảnh / Nhập mã.'
        );
      }
    }, 120);
  }, [stopScanner]);

  // Handle verify ticket code
  const handleVerifyCode = useCallback(async (code) => {
    if (!code?.trim()) return;
    setIsVerifying(true);
    setCameraError(null);

    try {
      const res = await AdminApi.verifyTicketQr(code.trim());
      setVerifyResult(res);
      setIsVerifying(false);

      if (res.valid) {
        // 1. Play success audio chime
        playScanSound('success', soundEnabled);

        // 2. Add to scan history
        setScanHistory(prev => [
          {
            id: Date.now(),
            valid: true,
            code: res.booking?.id || code.trim(),
            time: new Date().toLocaleTimeString('vi-VN'),
            movieTitle: res.booking?.movieTitle,
            seats: res.booking?.seats,
            message: res.message
          },
          ...prev.slice(0, 9)
        ]);

        // 3. Notify parent component
        if (typeof onSuccessCheckIn === 'function') {
          onSuccessCheckIn(res.booking?.id || code.trim(), res);
        }

        // 4. If auto scan next is enabled, start countdown
        if (autoScanNext && mode === 'camera') {
          setCountdown(2);
          if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = setInterval(() => {
            setCountdown(prev => {
              if (prev <= 1) {
                clearInterval(countdownTimerRef.current);
                handleReset();
                return 0;
              }
              return prev - 1;
            });
          }, 1000);
        }
      } else {
        // 1. Play warning error buzzer
        playScanSound('error', soundEnabled);

        // 2. Add to scan history
        setScanHistory(prev => [
          {
            id: Date.now(),
            valid: false,
            code: res.code || code.trim(),
            time: new Date().toLocaleTimeString('vi-VN'),
            message: res.message || 'Vé không hợp lệ hoặc đã sử dụng'
          },
          ...prev.slice(0, 9)
        ]);

        // 3. Notify parent component
        if (typeof onErrorCheckIn === 'function') {
          onErrorCheckIn(res.message || 'Soát vé không thành công', res.code || code.trim());
        }
      }
    } catch (err) {
      setIsVerifying(false);
      const errMsg = err.message || 'Lỗi kết nối máy chủ soát vé';
      setVerifyResult({
        valid: false,
        code: code.trim(),
        message: errMsg
      });
      playScanSound('error', soundEnabled);
      if (typeof onErrorCheckIn === 'function') {
        onErrorCheckIn(errMsg, code.trim());
      }
    }
  }, [soundEnabled, autoScanNext, mode, onSuccessCheckIn, onErrorCheckIn]);

  // Start camera on mount
  useEffect(() => {
    startScanner();
  }, [startScanner]);

  // Keyboard shortcut listener: Space/Enter to scan next, Esc to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName);
      if (e.key === ' ' && verifyResult && !typing) {
        e.preventDefault();
        handleReset();
      } else if (e.key === 'Escape') {
        stopScanner();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [verifyResult, onClose, stopScanner]);

  const handleDeviceChange = (e) => {
    const devId = e.target.value;
    setSelectedDeviceId(devId);
    startScanner(devId);
  };

  // Scan from uploaded file / photo
  const scanImageFile = async (file) => {
    if (!file) return;

    setFileScanning(true);
    setCameraError(null);
    setVerifyResult(null);

    try {
      const dummyId = 'cgv-qr-file-dummy';
      let dummyContainer = document.getElementById(dummyId);
      if (!dummyContainer) {
        dummyContainer = document.createElement('div');
        dummyContainer.id = dummyId;
        dummyContainer.style.display = 'none';
        document.body.appendChild(dummyContainer);
      }

      const fileScanner = new Html5Qrcode(dummyId, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.PDF_417,
        ],
        verbose: false
      });

      const decodedText = await fileScanner.scanFile(file, true);
      await fileScanner.clear();

      if (decodedText) {
        setTicketCode(decodedText);
        await handleVerifyCode(decodedText);
      }
    } catch (err) {
      setCameraError('Không tìm thấy mã QR hoặc Barcode rõ ràng trong ảnh này. Vui lòng thử ảnh chụp nét hơn hoặc nhập mã tay.');
      playScanSound('error', soundEnabled);
    } finally {
      setFileScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileUpload = (e) => scanImageFile(e.target.files?.[0]);

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!ticketCode.trim()) return;
    await handleVerifyCode(ticketCode);
  };

  const handleReset = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      setCountdown(0);
    }
    setVerifyResult(null);
    setTicketCode('');
    if (mode === 'camera') {
      startScanner(selectedDeviceId);
    }
  };

  const cancelCountdown = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      setCountdown(0);
    }
  };

  const booking = verifyResult?.valid ? verifyResult.booking : null;
  const seatList = booking ? (Array.isArray(booking.seats) ? booking.seats : [booking.seats]).filter(Boolean) : [];
  const closeGate = () => { stopScanner(); onClose(); };

  const switchMode = (next) => {
    if (next === mode) return;
    if (next === 'camera') {
      startScanner(selectedDeviceId);
    } else {
      stopScanner();
      setMode(next);
    }
  };

  return (
    <div className="modal-admin-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) closeGate(); }} style={{ padding: 16 }}>
      <div className="modal-admin-window qr-window" role="dialog" aria-modal="true" aria-labelledby="qr-gate-title">
        {/* Header */}
        <div className="modal-admin-header" style={{ padding: '14px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ padding: 6, borderRadius: 8, background: 'rgba(225, 29, 72, 0.15)', border: '1px solid rgba(225, 29, 72, 0.3)', display: 'flex' }}>
              <QrCode size={18} color="#f43f5e" />
            </span>
            <div>
              <h3 id="qr-gate-title" style={{ fontSize: '1.05rem', color: '#fff', margin: 0, fontWeight: 800 }}>Cổng soát vé QR</h3>
              <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--admin-text-muted)' }}>
                Quét mã trên vé điện tử; vé hợp lệ được chuyển sang trạng thái Đã sử dụng
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" onClick={() => setSoundEnabled(prev => !prev)} className="btn-admin-secondary"
              title={soundEnabled ? 'Đang bật âm báo (bấm để tắt)' : 'Đang tắt âm báo (bấm để bật)'}
              style={{ padding: '6px 10px', fontSize: '0.76rem', display: 'flex', alignItems: 'center', gap: 5, color: soundEnabled ? '#34d399' : '#94a3b8' }}>
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {soundEnabled ? 'Âm báo bật' : 'Âm báo tắt'}
            </button>
            <button type="button" onClick={closeGate} aria-label="Đóng"
              style={{ color: 'var(--admin-text-muted)', background: 'transparent', border: 'none', cursor: 'pointer', padding: 4 }}>
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="qr-body">
          {/* ── Cột trái: quét ── */}
          <div className="qr-col">
            <div className="qr-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={mode === 'camera'} className={`qr-tab ${mode === 'camera' ? 'active' : ''}`} onClick={() => switchMode('camera')}>
                <Camera size={14} /> Camera quét
              </button>
              <button type="button" role="tab" aria-selected={mode === 'upload'} className={`qr-tab ${mode === 'upload' ? 'active' : ''}`} onClick={() => switchMode('upload')}>
                <Upload size={14} /> Tải ảnh vé
              </button>
              {mode === 'camera' && devices.length > 1 && (
                <select value={selectedDeviceId} onChange={handleDeviceChange} aria-label="Chọn camera"
                  style={{ marginLeft: 'auto', background: 'var(--admin-bg-input)', border: '1px solid var(--admin-border)', color: '#fff', fontSize: '0.78rem', borderRadius: 8, padding: '6px 8px', maxWidth: 200 }}>
                  {devices.map((d, idx) => <option key={d.id || idx} value={d.id}>{d.label || `Camera ${idx + 1}`}</option>)}
                </select>
              )}
            </div>

            {cameraError && (
              <div role="alert" style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.15)', border: '1px solid #ef4444', color: '#f87171', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{cameraError}</span>
              </div>
            )}

            {/* Khung camera luôn được giữ trong DOM khi ở chế độ camera để html5-qrcode gắn vào */}
            <div className="qr-viewfinder" style={{ display: mode === 'camera' ? 'block' : 'none' }}>
              <div id="cgv-qr-reader" />
              {!cameraLoading && !verifyResult && !cameraError && (
                <>
                  <span className="qr-live">LIVE</span>
                  <div className="qr-frame" />
                  <div className="scanner-laser-line" />
                </>
              )}
              {cameraLoading && (
                <div className="qr-overlay">
                  <RefreshCw size={26} className="spin" color="#f43f5e" />
                  Đang khởi động camera...
                </div>
              )}
              {verifyResult && !cameraLoading && (
                <div className="qr-overlay">
                  {verifyResult.valid ? <CheckCircle2 size={34} color="#10b981" /> : <AlertTriangle size={34} color="#ef4444" />}
                  <span>Đã quét xong. Nhấn <strong style={{ color: '#fff' }}>Space</strong> hoặc nút “Quét vé tiếp theo”.</span>
                </div>
              )}
            </div>

            {mode === 'upload' && (
              <>
                <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFileUpload} />
                <button type="button" className={`qr-dropzone ${dragOver ? 'dragging' : ''}`} disabled={fileScanning}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => { e.preventDefault(); setDragOver(false); scanImageFile(e.dataTransfer.files?.[0]); }}>
                  {fileScanning ? <RefreshCw size={28} className="spin" color="#f43f5e" /> : <ImageIcon size={28} color="#f43f5e" />}
                  <strong>{fileScanning ? 'Đang đọc mã trong ảnh...' : 'Bấm để chọn hoặc thả ảnh vé vào đây'}</strong>
                  <span>Ảnh chụp màn hình vé điện tử, JPG / PNG</span>
                </button>
              </>
            )}

            <form onSubmit={handleManualSubmit} className="qr-manual">
              <input type="text" required aria-label="Mã vé"
                placeholder="Hoặc nhập / dán mã vé (mã đơn trên vé)..."
                value={ticketCode} onChange={e => setTicketCode(e.target.value)} />
              <button type="submit" disabled={isVerifying} className="btn-admin-primary" style={{ padding: '9px 18px', fontSize: '0.86rem' }}>
                <Keyboard size={15} /> {isVerifying ? 'Đang kiểm tra...' : 'Kiểm tra'}
              </button>
            </form>

            <div className="qr-options">
              <span>Hướng mã QR vào giữa khung; có thể quét cả mã vạch trên vé in.</span>
              <label style={{ color: autoScanNext ? '#34d399' : undefined }}>
                <input type="checkbox" checked={autoScanNext} onChange={e => setAutoScanNext(e.target.checked)} />
                Tự quét vé tiếp sau 2 giây
              </label>
            </div>
          </div>

          {/* ── Cột phải: kết quả + lịch sử ── */}
          <div className="qr-col">
            {isVerifying ? (
              <div className="qr-result idle" aria-live="polite">
                <div className="qr-result-head"><RefreshCw size={18} className="spin" /> Đang kiểm tra vé...</div>
                <div className="qr-result-body" style={{ fontSize: '0.84rem', color: 'var(--admin-text-muted)' }}>
                  Đang đối soát với hệ thống đặt vé.
                </div>
              </div>
            ) : !verifyResult ? (
              <div className="qr-result idle" aria-live="polite">
                <div className="qr-result-head"><QrCode size={18} /> Sẵn sàng soát vé</div>
                <div className="qr-result-body" style={{ fontSize: '0.84rem', color: 'var(--admin-text-muted)', lineHeight: 1.6 }}>
                  Kết quả sẽ hiện ở đây ngay khi quét được mã: phim, suất chiếu, ghế và thông tin khách.
                </div>
              </div>
            ) : verifyResult.valid ? (
              <div className="qr-result ok" aria-live="assertive">
                <div className="qr-result-head"><CheckCircle2 size={22} /> HỢP LỆ — ĐÃ SOÁT VÉ</div>
                <div className="qr-result-body">
                  {booking && (
                    <div className="qr-ticket">
                      {booking.posterUrl
                        ? <img className="qr-poster" src={booking.posterUrl} alt="" />
                        : <div className="qr-poster"><QrCode size={22} /></div>}
                      <div>
                        <div className="qr-movie">{booking.movieTitle || 'Không rõ tên phim'}</div>
                        <dl className="qr-rows">
                          <dt>Suất chiếu</dt><dd>{booking.showtimeStart ? formatVnDateTime(booking.showtimeStart) : '—'}</dd>
                          <dt>Rạp / phòng</dt><dd>{[booking.cinemaName, booking.roomName].filter(Boolean).join(' — ') || '—'}</dd>
                          <dt>Khách hàng</dt>
                          <dd>
                            {booking.customerName || '—'}
                            {(booking.customerPhone || booking.customerEmail) && (
                              <div style={{ fontSize: '0.76rem', color: 'var(--admin-text-muted)' }}>
                                {[booking.customerPhone, booking.customerEmail].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </dd>
                          {booking.amount != null && (<><dt>Tổng tiền</dt><dd>{Number(booking.amount).toLocaleString('vi-VN')}đ</dd></>)}
                          <dt>Mã vé</dt><dd className="mono">{booking.id}</dd>
                          {booking.checkedInBy && (<><dt>Người soát</dt><dd>{booking.checkedInBy}</dd></>)}
                        </dl>
                      </div>
                    </div>
                  )}
                  {seatList.length > 0 && (
                    <div className="qr-seats">
                      <span className="label">GHẾ</span>
                      {seatList.map(seat => <span key={seat} className="qr-seat">{seat}</span>)}
                    </div>
                  )}
                  {autoScanNext && countdown > 0 && (
                    <div className="qr-progress"><div key={verifyResult.booking?.id} style={{ animationDuration: '2s' }} /></div>
                  )}
                  <div className="qr-result-actions">
                    {autoScanNext && countdown > 0 ? (
                      <span style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Clock size={14} /> Tự quét tiếp sau {countdown}s
                        <button type="button" onClick={cancelCountdown} style={{ background: 'none', border: 'none', color: '#94a3b8', textDecoration: 'underline', cursor: 'pointer', fontSize: '0.76rem' }}>
                          Giữ kết quả
                        </button>
                      </span>
                    ) : <span>Nhấn Space để quét vé tiếp</span>}
                    <button type="button" className="btn-admin-primary" onClick={handleReset}
                      style={{ background: 'linear-gradient(135deg, #10b981, #059669)', padding: '8px 16px', fontSize: '0.84rem' }}>
                      <Check size={16} /> Quét vé tiếp theo
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="qr-result fail" aria-live="assertive">
                <div className="qr-result-head"><AlertTriangle size={22} /> KHÔNG HỢP LỆ</div>
                <div className="qr-result-body">
                  <div style={{ fontSize: '0.95rem', color: '#fecaca', fontWeight: 600, lineHeight: 1.45 }}>{verifyResult.message}</div>
                  {verifyResult.code && <span className="qr-code-chip">Mã đã quét: {verifyResult.code}</span>}
                  <div className="qr-result-actions">
                    <span>Kiểm tra lại vé của khách hoặc quét mã khác.</span>
                    <button type="button" className="btn-admin-primary" onClick={handleReset}
                      style={{ background: 'linear-gradient(135deg, #ef4444, #dc2626)', padding: '8px 16px', fontSize: '0.84rem' }}>
                      <RefreshCw size={15} /> Quét lại
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="qr-history">
              <div className="qr-history-head">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><History size={14} /> Đã quét trong ca ({scanHistory.length})</span>
                <span style={{ fontWeight: 500, color: 'var(--admin-text-muted)' }}>
                  {scanHistory.filter(h => h.valid).length} hợp lệ · {scanHistory.filter(h => !h.valid).length} lỗi
                </span>
              </div>
              <div className="qr-history-list">
                {scanHistory.length === 0 ? (
                  <div style={{ padding: '18px 14px', textAlign: 'center', fontSize: '0.8rem', color: 'var(--admin-text-muted)' }}>
                    Chưa có lượt quét nào.
                  </div>
                ) : scanHistory.map(item => (
                  <div key={item.id} className="qr-history-item">
                    {item.valid ? <CheckCircle2 size={16} color="#10b981" /> : <AlertTriangle size={16} color="#ef4444" />}
                    <span className="main" title={item.valid ? item.movieTitle : item.message}>
                      {item.valid
                        ? `${item.movieTitle || 'Vé hợp lệ'}${item.seats ? ` — ${Array.isArray(item.seats) ? item.seats.join(', ') : item.seats}` : ''}`
                        : item.message}
                    </span>
                    <span className="time">{item.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="modal-admin-footer" style={{ padding: '12px 20px' }}>
          <span style={{ marginRight: 'auto', fontSize: '0.76rem', color: 'var(--admin-text-muted)' }}>
            Phím tắt: Space quét tiếp · Esc đóng
          </span>
          <button type="button" className="btn-admin-secondary" onClick={closeGate} style={{ fontSize: '0.84rem' }}>
            Đóng cổng soát vé
          </button>
        </div>
      </div>
    </div>
  );
}
