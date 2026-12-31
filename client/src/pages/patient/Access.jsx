import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import TxStatus from '../../components/TxStatus';
import { IconShield } from '../../components/Icons';
import { useAuth } from '../../contexts/AuthContext';
import { resendPending, useTx } from '../../hooks/useContract';
import { useLive } from '../../hooks/useLive';
import { api } from '../../api/client';
import { formatTime, shortHash } from '../../utils/format';

const DURATIONS = [[3600, '1 giờ'], [86400, '1 ngày'], [604800, '7 ngày'], [2592000, '30 ngày'], [0, 'Không hết hạn']];
const expiry = (seconds) => (Number(seconds) ? Math.floor(Date.now() / 1000) + Number(seconds) : 0);

function Duration({ value, onChange }) {
  return (
    <select className="select" aria-label="Thời hạn" value={value} onChange={(e) => onChange(e.target.value)}>
      {DURATIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );
}

function grantStatus(g) {
  if (g.active) return ['Còn hiệu lực', 'status-active'];
  if (g.revokedAt) return ['Đã thu hồi', 'status-locked'];
  if (g.expiresAt && new Date(g.expiresAt) <= new Date()) return ['Hết hạn', 'status-pending'];
  return ['Không hiệu lực', 'status-locked'];
}

export default function Access() {
  const { user } = useAuth();
  const { tx, busy, run } = useTx();
  const [data, setData] = useState({ doctors: [], requests: [], grants: [], emergencies: [] });
  const [doctorId, setDoctorId] = useState('');
  const [duration, setDuration] = useState('604800');
  const [requestDuration, setRequestDuration] = useState({});
  const [error, setError] = useState('');
  const [verifyingId, setVerifyingId] = useState(null);
  const [verifyMap, setVerifyMap] = useState({});

  const load = async () => {
    try {
      const [doctors, requests, grants, emergencies] = (await Promise.all(
        ['/doctors', '/access/requests', '/access/grants', '/emergency'].map((p) => api(p)))).map((r) => r.data);
      setData({ doctors, requests, grants, emergencies });
      setError('');
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { resendPending(user.id).then(load); }, [user.id]);
  useLive(load);

  const pending = data.requests.filter((r) => r.status === 'pending');

  const grant = async (e) => {
    e.preventDefault();
    const doctor = data.doctors.find((d) => d.id === Number(doctorId));
    if (await run('grantAccess', [doctor.wallet, expiry(duration)], { path: '/access/grants', body: { doctorId: doctor.id } })) setDoctorId('');
    load();
  };
  const approve = async (r) => {
    await run('grantAccess', [r.doctorWallet, expiry(requestDuration[r.id] ?? 604800)],
      { path: `/access/requests/${r.id}`, method: 'PATCH', body: { status: 'approved' } });
    load();
  };
  const reject = async (r) => {
    try { await api(`/access/requests/${r.id}`, 'PATCH', { status: 'rejected' }); await load(); }
    catch (e) { setError(e.message); }
  };
  const revoke = async (g) => {
    await run('revokeAccess', [g.doctorWallet], { path: '/access/revoke', body: { doctorId: g.doctorId } });
    load();
  };
  const verifyEmergency = async (id) => {
    setVerifyingId(id);
    try {
      const res = await api(`/emergency/${id}/verify`);
      setVerifyMap((m) => ({ ...m, [id]: { ok: res.data.valid, message: res.message, ...res.data } }));
    } catch (e) {
      setVerifyMap((m) => ({ ...m, [id]: { ok: false, message: e.message } }));
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="page-stack">
      {!user.wallet && (
        <div className="alert alert-info">Bạn cần <Link to="/">liên kết ví MetaMask</Link> trước khi cấp quyền.</div>
      )}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <TxStatus tx={tx} />

      <section className="card">
        <div className="card-header"><div>
          <h2 className="card-title">Yêu cầu đang chờ ({pending.length})</h2>
          <p className="card-desc">Bác sĩ chỉ xem được hồ sơ sau khi bạn duyệt và ký bằng ví</p>
        </div></div>
        {pending.length === 0 ? <p className="muted">Không có yêu cầu nào.</p> : pending.map((r) => (
          <div className="request-row" key={r.id}>
            <div>
              <div className="cell-user-name">{r.doctorName}</div>
              <div className="cell-user-email">{r.doctorEmail} · {formatTime(r.createdAt)}</div>
              <p className="request-reason">{r.reason}</p>
            </div>
            <div className="row-actions">
              <Duration value={requestDuration[r.id] ?? 604800} onChange={(v) => setRequestDuration({ ...requestDuration, [r.id]: v })} />
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || !user.wallet} onClick={() => approve(r)}>Duyệt</button>
              <button type="button" className="btn btn-danger-ghost btn-sm" disabled={busy} onClick={() => reject(r)}>Từ chối</button>
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="card-header"><div>
          <h2 className="card-title">Cấp quyền cho bác sĩ</h2>
          <p className="card-desc">Cấp lại cho cùng bác sĩ sẽ thay thời hạn cũ</p>
        </div></div>
        <form className="inline-form" onSubmit={grant}>
          <select className="select" aria-label="Bác sĩ" required value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">Chọn bác sĩ</option>
            {data.doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName} ({d.email})</option>)}
          </select>
          <Duration value={duration} onChange={setDuration} />
          <button className="btn btn-primary" disabled={busy || !user.wallet}>Cấp quyền</button>
        </form>
      </section>

      <section className="card">
        <div className="card-header"><div><h2 className="card-title">Quyền đã cấp</h2>
          <p className="card-desc">Trạng thái đọc trực tiếp từ smart contract</p></div></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Bác sĩ</th><th>Cấp lúc</th><th>Hết hạn</th><th>Trạng thái</th><th>Giao dịch</th><th className="th-right">Thao tác</th></tr></thead>
          <tbody>
            {data.grants.length === 0 && <tr><td colSpan={6}><p className="muted">Bạn chưa cấp quyền cho ai.</p></td></tr>}
            {data.grants.map((g) => {
              const [label, cls] = grantStatus(g);
              const hash = g.revokeTxHash || g.grantTxHash;
              return (
                <tr key={g.id}>
                  <td><div className="cell-user-name">{g.doctorName}</div><div className="cell-user-email">{g.doctorEmail}</div></td>
                  <td>{formatTime(g.grantedAt)}</td>
                  <td>{g.expiresAt ? formatTime(g.expiresAt) : 'Không hết hạn'}</td>
                  <td><span className={`status-badge ${cls}`}><span className="status-dot" />{label}</span></td>
                  <td><code title={hash}>{shortHash(hash)}</code></td>
                  <td><div className="cell-actions">{g.active && (
                    <button type="button" className="btn btn-danger-ghost btn-sm" disabled={busy} onClick={() => revoke(g)}>Thu hồi</button>
                  )}</div></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </section>

      <section className="card">
        <div className="card-header"><div><h2 className="card-title">Truy cập khẩn cấp</h2>
          <p className="card-desc">Những lần bác sĩ mở hồ sơ của bạn mà không cần duyệt — có thể đối chiếu mã băm lý do trực tiếp trên blockchain</p></div></div>
        {data.emergencies.length === 0 ? <p className="muted">Chưa có lần nào.</p> : (
          <div className="emergency-audit-list">
            {data.emergencies.map((e) => {
              const result = verifyMap[e.id];
              return (
                <div className="emergency-item" key={e.id}>
                  <div className="request-row" style={{ padding: 0, border: 0 }}>
                    <div>
                      <div className="cell-user-name">{e.doctorName}</div>
                      <div className="cell-user-email">
                        {formatTime(e.createdAt)} đến {formatTime(e.expiresAt)} ·{' '}
                        <code title={e.txHash}>{shortHash(e.txHash)}</code>
                      </div>
                      <p className="request-reason">{e.reason}</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={verifyingId === e.id}
                      onClick={() => verifyEmergency(e.id)}
                    >
                      <IconShield width={15} height={15} />
                      <span>{verifyingId === e.id ? 'Đang đối chiếu...' : 'Xác minh lý do'}</span>
                    </button>
                  </div>
                  {result && (
                    <div className={`alert ${result.ok ? 'alert-success' : 'alert-error'}`} style={{ marginTop: 12 }}>
                      <div>{result.message}</div>
                      {result.computedHash && (
                        <div className="hash-compare-inline">
                          <span>DB (<code>keccak256</code>): <code>{result.computedHash}</code></span>
                          <span>On-chain (Block #{result.blockNumber}): <code>{result.chainHash}</code></span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
