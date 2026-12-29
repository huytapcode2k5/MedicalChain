import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { hexlify, randomBytes, solidityPackedKeccak256 } from 'ethers';
import QrScanner from '../../components/QrScanner';
import TxStatus from '../../components/TxStatus';
import { useAuth } from '../../contexts/AuthContext';
import { resendPending, useTx } from '../../hooks/useContract';
import { useLive } from '../../hooks/useLive';
import { api } from '../../api/client';
import { formatTime } from '../../utils/format';

const REQUEST_STATUS = { pending: ['Đang chờ', 'status-pending'], approved: ['Đã duyệt', 'status-active'], rejected: ['Bị từ chối', 'status-locked'] };

function Badge({ meta: [label, cls] }) {
  return <span className={`status-badge ${cls}`}><span className="status-dot" />{label}</span>;
}
const accessMeta = (p) => (p.emergency ? ['Quyền khẩn cấp', 'status-pending'] : p.allowed ? ['Được xem hồ sơ', 'status-active'] : ['Chưa có quyền', 'status-locked']);

export default function Patients() {
  const { user } = useAuth();
  const { tx, busy, run } = useTx();
  const [email, setEmail] = useState('');
  const [scanning, setScanning] = useState(false);
  const [lookup, setLookup] = useState(null); // query đang xem, để tải lại khi có thông báo
  const [patient, setPatient] = useState(null);
  const [reason, setReason] = useState('');
  const [emergencyReason, setEmergencyReason] = useState('');
  const [msg, setMsg] = useState(null);
  const [requests, setRequests] = useState([]);
  const [grants, setGrants] = useState([]);

  const loadLists = async () => {
    try {
      const [r, g] = await Promise.all([api('/access/requests'), api('/access/grants')]);
      setRequests(r.data);
      setGrants(g.data);
    } catch (e) { setMsg({ error: true, text: e.message }); }
  };
  const find = async (query) => {
    try { setPatient((await api(`/patients/search?${query}`)).data); setLookup(query); return true; }
    catch (e) { setPatient(null); setLookup(null); setMsg({ error: true, text: e.message }); return false; }
  };
  const refresh = () => { loadLists(); if (lookup) find(lookup); };
  useEffect(() => { resendPending(user.id).then(loadLists); }, [user.id]);
  useLive(() => { setMsg(null); refresh(); });

  const search = (query) => { setMsg(null); setReason(''); setEmergencyReason(''); return find(query); };
  const scanned = async (code) => { if (await search(new URLSearchParams({ code }))) setScanning(false); };

  const sendRequest = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/access/requests', 'POST', { patientId: patient.id, reason });
      setMsg({ text: r.message });
      setReason('');
    } catch (err) { setMsg({ error: true, text: err.message }); }
    refresh();
  };
  const emergency = async (e) => {
    e.preventDefault();
    const text = emergencyReason.trim();
    if (text.length < 10) return setMsg({ error: true, text: 'Lý do khẩn cấp tối thiểu 10 ký tự' });
    setMsg(null);
    // Chỉ mã băm lên chuỗi; salt ngẫu nhiên để không đoán ngược được lý do
    const salt = hexlify(randomBytes(32));
    const hash = solidityPackedKeccak256(['bytes32', 'string'], [salt, text]);
    if (await run('emergencyAccess', [patient.wallet, hash], { path: '/emergency', body: { patientId: patient.id, reason: text, salt } })) setEmergencyReason('');
    refresh();
  };

  return (
    <div className="page-stack">
      {!user.wallet && <div className="alert alert-info">Bạn cần <Link to="/">liên kết ví MetaMask</Link> trước.</div>}

      <section className="card">
        <div className="card-header"><div>
          <h2 className="card-title">Tìm bệnh nhân</h2>
          <p className="card-desc">Nhập đúng email hoặc quét mã QR của bệnh nhân</p>
        </div></div>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); search(new URLSearchParams({ email })); }}>
          <input className="input" type="email" required aria-label="Email bệnh nhân" placeholder="email@benhnhan.vn" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn btn-primary">Tìm</button>
          <button type="button" className="btn btn-secondary" onClick={() => setScanning(!scanning)}>{scanning ? 'Đóng quét QR' : 'Quét QR'}</button>
        </form>
        {scanning && <QrScanner onResult={scanned} />}
      </section>

      {msg && <div className={`alert ${msg.error ? 'alert-error' : 'alert-success'}`} role="status">{msg.text}</div>}
      <TxStatus tx={tx} />

      {patient && (
        <section className="card">
          <div className="card-header">
            <div><h2 className="card-title">{patient.fullName}</h2><p className="card-desc">{patient.email}</p></div>
            <Badge meta={accessMeta(patient)} />
          </div>
          {patient.allowed && <Link className="btn btn-primary" to={`/patients/${patient.id}/records`}>Mở hồ sơ y tế</Link>}
          {!patient.wallet && <div className="alert alert-info">Bệnh nhân chưa liên kết ví nên chưa cấp quyền được.</div>}
          {(!patient.allowed || patient.emergency) && patient.wallet && (
            <div className="two-col">
              <form className="form-stack" onSubmit={sendRequest}>
                <label className="field"><span className="field-label">Xin quyền xem hồ sơ</span>
                  <input className="input" required minLength={5} maxLength={500} placeholder="Lý do, ví dụ: tái khám tim mạch" value={reason} disabled={patient.pending} onChange={(e) => setReason(e.target.value)} />
                </label>
                <button className="btn btn-primary" disabled={patient.pending || !user.wallet}>{patient.pending ? 'Đang chờ bệnh nhân duyệt' : 'Gửi yêu cầu'}</button>
              </form>
              {!patient.emergency && (
                <form className="form-stack" onSubmit={emergency}>
                  <label className="field"><span className="field-label">Truy cập khẩn cấp (2 giờ, chỉ xem)</span>
                    <input className="input" required minLength={10} maxLength={400} placeholder="Bắt buộc nêu lý do, tối thiểu 10 ký tự" value={emergencyReason} onChange={(e) => setEmergencyReason(e.target.value)} />
                  </label>
                  <button className="btn btn-danger-ghost" disabled={busy || !user.wallet}>Mở quyền khẩn cấp</button>
                  <p className="muted">Bệnh nhân được báo ngay và lần truy cập này được ghi lại.</p>
                </form>
              )}
            </div>
          )}
        </section>
      )}

      <div className="two-col">
        <section className="card">
          <h2 className="card-title">Bệnh nhân đã cấp quyền</h2>
          {grants.filter((g) => g.active).length === 0 ? <p className="muted">Chưa có.</p> : grants.filter((g) => g.active).map((g) => (
            <div className="request-row" key={g.id}>
              <div><div className="cell-user-name">{g.patientName}</div>
                <div className="cell-user-email">{g.expiresAt ? `Đến ${formatTime(g.expiresAt)}` : 'Không hết hạn'}</div></div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => search(new URLSearchParams({ email: g.patientEmail }))}>Xem</button>
            </div>
          ))}
        </section>
        <section className="card">
          <h2 className="card-title">Yêu cầu đã gửi</h2>
          {requests.length === 0 ? <p className="muted">Chưa có.</p> : requests.map((r) => (
            <div className="request-row" key={r.id}>
              <div><div className="cell-user-name">{r.patientName}</div><div className="cell-user-email">{formatTime(r.createdAt)} · {r.reason}</div></div>
              <Badge meta={REQUEST_STATUS[r.status]} />
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
