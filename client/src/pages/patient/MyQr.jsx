import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';

export default function MyQr() {
  const { user } = useAuth();
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api('/patients/me/qr').then((r) => QRCode.toDataURL(r.data.code, { width: 280, margin: 2 })).then(setSrc)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <section className="card qr-card">
      <h2 className="card-title">{user.fullName}</h2>
      <p className="card-desc">Đưa mã này cho bác sĩ quét để tìm đúng bạn. Mã không cấp quyền xem hồ sơ.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {src && <>
        <img src={src} width={280} height={280} alt="Mã QR của bạn" />
        <a className="btn btn-secondary btn-sm" href={src} download="ma-qr-medicalchain.png">Tải ảnh về</a>
      </>}
    </section>
  );
}
