import { useEffect, useRef, useState } from 'react';

// Quét bằng camera, hoặc chọn ảnh chụp mã QR
export default function QrScanner({ onResult }) {
  const scanner = useRef(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    const { Html5Qrcode } = await import('html5-qrcode');
    scanner.current ??= new Html5Qrcode('qr-reader');
    return scanner.current;
  };
  const stop = async () => {
    if (scanner.current?.isScanning) await scanner.current.stop().catch(() => {});
    setRunning(false);
  };
  useEffect(() => () => { stop(); }, []);

  const start = async () => {
    setError('');
    try {
      const s = await load();
      await s.start({ facingMode: 'environment' }, { fps: 10, qrbox: 220 }, async (text) => { await stop(); onResult(text); }, () => {});
      setRunning(true);
    } catch { setError('Không mở được camera. Hãy cho phép camera hoặc chọn ảnh mã QR.'); }
  };
  const fromFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    await stop();
    try { onResult(await (await load()).scanFile(file, false)); }
    catch { setError('Không đọc được mã QR trong ảnh này'); }
  };

  return (
    <div className="qr-scanner">
      <div id="qr-reader" />
      <div className="row-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={running ? stop : start}>
          {running ? 'Tắt camera' : 'Mở camera'}
        </button>
        <label className="btn btn-secondary btn-sm">
          Chọn ảnh mã QR
          <input type="file" accept="image/*" hidden onChange={fromFile} />
        </label>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
    </div>
  );
}
