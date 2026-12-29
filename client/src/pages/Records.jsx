import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import TxStatus from '../components/TxStatus';
import { useAuth } from '../contexts/AuthContext';
import { resendPending, useTx } from '../hooks/useContract';
import { api, apiForm } from '../api/client';
import { formatTime, shortHash } from '../utils/format';

const TYPES = {
  diagnosis: 'Chẩn đoán',
  prescription: 'Đơn thuốc',
  lab: 'Xét nghiệm',
  other: 'Khác',
};

function dateValue(value) {
  if (!value) return '';
  return new Date(value).toISOString().slice(0, 10);
}

async function download(record) {
  const token = localStorage.getItem('token');
  const response = await fetch(`/api/records/${record.id}/file`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || 'Không tải được tệp');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = record.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Records() {
  const { user } = useAuth();
  const { patientId: routePatientId } = useParams();
  const patientId = user.role === 'patient' ? user.id : Number(routePatientId);
  const isDoctor = user.role === 'doctor';
  const { tx, busy, run } = useTx();
  const [records, setRecords] = useState([]);
  const [emergency, setEmergency] = useState(false);
  const [selected, setSelected] = useState(null);
  const [filters, setFilters] = useState({ from: '', to: '', type: '' });
  const [form, setForm] = useState({ title: '', recordType: 'diagnosis', visitDate: dateValue(new Date()) });
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [verifying, setVerifying] = useState(false);

  const loadRecords = async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ patientId });
      if (filters.from) params.set('from', filters.from);
      if (filters.to) params.set('to', filters.to);
      if (filters.type) params.set('type', filters.type);
      const response = await api(`/records?${params}`);
      setRecords(response.data.records);
      setEmergency(response.data.emergency);
      if (selected) setSelected(response.data.records.find((r) => r.id === selected.id) || null);
    } catch (error) {
      setMessage({ error: true, text: error.message });
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadRecords(); }, [patientId, filters.from, filters.to, filters.type]);
  useEffect(() => { resendPending(user.id).then(loadRecords); }, [user.id]);

  const previousCandidates = useMemo(
    () => records.filter((record) => record.txStatus === 'confirmed'),
    [records],
  );

  const createRecord = async (event) => {
    event.preventDefault();
    if (!file) return setMessage({ error: true, text: 'Vui lòng chọn tệp hồ sơ' });
    setMessage(null);
    const data = new FormData();
    data.append('patientId', String(patientId));
    data.append('recordType', form.recordType);
    data.append('title', form.title);
    data.append('visitDate', form.visitDate);
    data.append('previousRecordId', form.previousRecordId || '');
    data.append('file', file);
    try {
      const uploaded = await apiForm('/records', data);
      const record = uploaded.data;
      const success = await run('addRecord', [
        record.id,
        record.patientWallet,
        record.fileHash,
        record.previousRecordId || 0,
      ], {
        path: `/records/${record.id}/confirm`,
        body: {},
      });
      if (success) {
        setMessage({ text: 'Đã tạo hồ sơ và xác nhận mã băm trên blockchain.' });
        setForm({ title: '', recordType: 'diagnosis', visitDate: dateValue(new Date()) });
        setFile(null);
        const input = document.getElementById('record-file');
        if (input) input.value = '';
        await loadRecords();
      }
    } catch (error) {
      setMessage({ error: true, text: error.message });
    }
  };

  const openRecord = async (record) => {
    setSelected(record);
    try {
      const response = await api(`/records/${record.id}`);
      setSelected(response.data);
    } catch (error) {
      setMessage({ error: true, text: error.message });
    }
  };

  const verify = async () => {
    if (!selected) return;
    setVerifying(true);
    try {
      const response = await api(`/records/${selected.id}/verify`);
      setMessage({ error: !response.data.valid, text: response.message });
    } catch (error) {
      setMessage({ error: true, text: error.message });
    } finally {
      setVerifying(false);
    }
  };

  const getFile = async () => {
    try {
      await download(selected);
      setMessage({ text: 'Đã tải tệp sau khi xác minh tính toàn vẹn.' });
    } catch (error) {
      setMessage({ error: true, text: error.message });
    }
  };

  if (!patientId) return <div className="alert alert-error">Không tìm thấy mã bệnh nhân.</div>;

  return (
    <div className="page-stack">
      {message && <div className={`alert ${message.error ? 'alert-error' : 'alert-success'}`} role="status">{message.text}</div>}
      {isDoctor && emergency && <div className="alert alert-info">Quyền khẩn cấp chỉ cho phép xem và tải hồ sơ, không thể tạo hồ sơ mới.</div>}
      {isDoctor && !emergency && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Tạo hồ sơ y tế</h2>
              <p className="card-desc">Tệp được mã hóa AES-256-GCM trước khi lưu trên máy chủ.</p>
            </div>
          </div>
          <form className="form-stack record-form" onSubmit={createRecord}>
            <label className="field">
              <span className="field-label">Tiêu đề</span>
              <input className="input" required minLength="2" maxLength="200" value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })} />
            </label>
            <div className="record-form-grid">
              <label className="field">
                <span className="field-label">Loại hồ sơ</span>
                <select className="select" value={form.recordType}
                  onChange={(event) => setForm({ ...form, recordType: event.target.value })}>
                  {Object.entries(TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Ngày khám</span>
                <input className="input" type="date" required value={form.visitDate}
                  onChange={(event) => setForm({ ...form, visitDate: event.target.value })} />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Phiên bản thay thế (không bắt buộc)</span>
              <select className="select" value={form.previousRecordId || ''}
                onChange={(event) => setForm({ ...form, previousRecordId: event.target.value })}>
                <option value="">Tạo hồ sơ mới</option>
                {previousCandidates.map((record) => (
                  <option key={record.id} value={record.id}>{record.title} · phiên bản {record.versionNo}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Tệp đính kèm (tối đa 20 MB)</span>
              <input id="record-file" className="input" type="file" required
                onChange={(event) => setFile(event.target.files?.[0] || null)} />
            </label>
            <button className="btn btn-primary" disabled={busy || !user.wallet}>
              {busy ? 'Đang xử lý giao dịch…' : 'Mã hóa, tải lên và ký giao dịch'}
            </button>
            {!user.wallet && <p className="muted">Hãy liên kết ví MetaMask trong hồ sơ cá nhân trước.</p>}
          </form>
          <TxStatus tx={tx} />
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{isDoctor ? 'Hồ sơ bệnh nhân' : 'Hồ sơ y tế của tôi'}</h2>
            <p className="card-desc">Dòng thời gian hồ sơ, phiên bản và mã băm blockchain.</p>
          </div>
        </div>
        <div className="record-filters">
          <label className="field"><span className="field-label">Từ ngày</span>
            <input className="input" type="date" value={filters.from}
              onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
          </label>
          <label className="field"><span className="field-label">Đến ngày</span>
            <input className="input" type="date" value={filters.to}
              onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
          </label>
          <label className="field"><span className="field-label">Loại hồ sơ</span>
            <select className="select" value={filters.type}
              onChange={(event) => setFilters({ ...filters, type: event.target.value })}>
              <option value="">Tất cả</option>
              {Object.entries(TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        {loading ? <p className="muted">Đang tải hồ sơ…</p> : records.length === 0 ? (
          <div className="empty-state"><p>Chưa có hồ sơ phù hợp bộ lọc.</p></div>
        ) : (
          <div className="record-list">
            {records.map((record) => (
              <article className="record-item" key={record.id}>
                <div className="record-main">
                  <span className="record-type">{TYPES[record.recordType] || record.recordType}</span>
                  <h3>{record.title}</h3>
                  <p>{dateValue(record.visitDate)} · Phiên bản {record.versionNo}
                    {record.previousRecordId ? ` · thay thế #${record.previousRecordId}` : ''}</p>
                  <code title={record.fileHash}>SHA-256 {shortHash(record.fileHash)}</code>
                </div>
                <div className="row-actions">
                  <span className={`status-badge ${record.txStatus === 'confirmed' ? 'status-active' : 'status-pending'}`}>
                    <span className="status-dot" />{record.txStatus === 'confirmed' ? 'On-chain' : 'Đang chờ'}
                  </span>
                  <button className="btn btn-secondary btn-sm" type="button" disabled={record.txStatus !== 'confirmed'}
                    onClick={() => openRecord(record)}>Chi tiết</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {selected && (
        <section className="card record-detail">
          <div className="card-header">
            <div><h2 className="card-title">{selected.title}</h2>
              <p className="card-desc">{TYPES[selected.recordType]} · {formatTime(selected.visitDate)}</p></div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>Đóng</button>
          </div>
          <dl className="record-metadata">
            <div><dt>Phiên bản</dt><dd>{selected.versionNo}</dd></div>
            <div><dt>Tệp</dt><dd>{selected.fileName}</dd></div>
            <div><dt>Mã băm SHA-256</dt><dd><code>{selected.fileHash}</code></dd></div>
            <div><dt>Giao dịch</dt><dd><code>{selected.txHash || '—'}</code></dd></div>
          </dl>
          <div className="row-actions">
            <button className="btn btn-primary" type="button" onClick={getFile}>Tải tệp đã giải mã</button>
            <button className="btn btn-secondary" type="button" disabled={verifying} onClick={verify}>
              {verifying ? 'Đang kiểm tra…' : 'Kiểm tra toàn vẹn'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
