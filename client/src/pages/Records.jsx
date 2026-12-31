import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import TxStatus from '../components/TxStatus';
import { IconEye, IconFileText, IconShield } from '../components/Icons';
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

const PREVIEWABLE_EXT = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.txt'];

function canPreview(fileName = '') {
  const lower = String(fileName).toLowerCase();
  return PREVIEWABLE_EXT.some((ext) => lower.endsWith(ext));
}

function dateValue(value) {
  if (!value) return '';
  return new Date(value).toISOString().slice(0, 10);
}

async function fetchRecordBlob(record, inline = false) {
  const token = localStorage.getItem('token');
  const response = await fetch(
    `/api/records/${record.id}/file${inline ? '?inline=1' : ''}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} }
  );
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || 'Không tải được tệp');
  }
  const blob = await response.blob();
  return { blob, type: response.headers.get('Content-Type') || blob.type };
}

async function download(record) {
  const { blob } = await fetchRecordBlob(record, false);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = record.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Gom các phiên bản cùng chuỗi (v1 -> v2 -> v3) để hiển thị theo cây
function groupVersionChains(records) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const replacedIds = new Set();
  for (const r of records) {
    if (r.previousRecordId && byId.has(r.previousRecordId)) {
      replacedIds.add(r.previousRecordId);
    }
  }

  const chains = [];
  for (const r of records) {
    if (replacedIds.has(r.id)) continue;
    const versions = [r];
    const seen = new Set([r.id]);
    let prevId = r.previousRecordId;
    while (prevId && byId.has(prevId) && !seen.has(prevId)) {
      const prev = byId.get(prevId);
      versions.push(prev);
      seen.add(prev.id);
      prevId = prev.previousRecordId;
    }
    chains.push({ latest: r, history: versions.slice(1) });
  }
  return chains;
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
  const [form, setForm] = useState({
    title: '',
    recordType: 'diagnosis',
    visitDate: dateValue(new Date()),
  });
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [expandedChains, setExpandedChains] = useState({});
  const [preview, setPreview] = useState(null); // { url, type, fileName, text }
  const [previewLoading, setPreviewLoading] = useState(false);

  const clearPreview = () => {
    setPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  useEffect(() => () => clearPreview(), []);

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
      if (selected) {
        setSelected(response.data.records.find((r) => r.id === selected.id) || null);
      }
    } catch (error) {
      setMessage({ error: true, text: error.message });
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
  }, [patientId, filters.from, filters.to, filters.type]);

  useEffect(() => {
    resendPending(user.id).then(loadRecords);
  }, [user.id]);

  const previousCandidates = useMemo(
    () => records.filter((record) => record.txStatus === 'confirmed'),
    [records]
  );

  const chains = useMemo(() => groupVersionChains(records), [records]);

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
      const success = await run(
        'addRecord',
        [
          record.id,
          record.patientWallet,
          record.fileHash,
          record.previousRecordId || 0,
        ],
        {
          path: `/records/${record.id}/confirm`,
          body: {},
        }
      );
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
    clearPreview();
    setVerifyResult(null);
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
    setVerifyResult(null);
    try {
      const response = await api(`/records/${selected.id}/verify`);
      setVerifyResult({ ...response.data, message: response.message });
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

  const openPreview = async () => {
    if (!selected) return;
    clearPreview();
    setPreviewLoading(true);
    try {
      const { blob, type } = await fetchRecordBlob(selected, true);
      if (type.startsWith('text/')) {
        const text = await blob.text();
        setPreview({ url: null, type, fileName: selected.fileName, text });
      } else {
        const url = URL.createObjectURL(blob);
        setPreview({ url, type, fileName: selected.fileName, text: null });
      }
    } catch (error) {
      setMessage({ error: true, text: error.message });
    } finally {
      setPreviewLoading(false);
    }
  };

  const toggleChain = (id) =>
    setExpandedChains((prev) => ({ ...prev, [id]: !prev[id] }));

  if (!patientId) return <div className="alert alert-error">Không tìm thấy mã bệnh nhân.</div>;

  return (
    <div className="page-stack">
      {message && (
        <div
          className={`alert ${message.error ? 'alert-error' : 'alert-success'}`}
          role="status"
        >
          {message.text}
        </div>
      )}
      {isDoctor && emergency && (
        <div className="alert alert-info">
          Quyền khẩn cấp chỉ cho phép xem và tải hồ sơ, không thể tạo hồ sơ mới.
        </div>
      )}

      {isDoctor && !emergency && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Tạo hồ sơ y tế</h2>
              <p className="card-desc">
                Tệp được mã hóa AES-256-GCM trước khi lưu trên máy chủ.
              </p>
            </div>
          </div>
          <form className="form-stack record-form" onSubmit={createRecord}>
            <label className="field">
              <span className="field-label">Tiêu đề</span>
              <input
                className="input"
                required
                minLength="2"
                maxLength="200"
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
              />
            </label>
            <div className="record-form-grid">
              <label className="field">
                <span className="field-label">Loại hồ sơ</span>
                <select
                  className="select"
                  value={form.recordType}
                  onChange={(event) => setForm({ ...form, recordType: event.target.value })}
                >
                  {Object.entries(TYPES).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Ngày khám</span>
                <input
                  className="input"
                  type="date"
                  required
                  value={form.visitDate}
                  onChange={(event) => setForm({ ...form, visitDate: event.target.value })}
                />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Phiên bản thay thế (không bắt buộc)</span>
              <select
                className="select"
                value={form.previousRecordId || ''}
                onChange={(event) =>
                  setForm({ ...form, previousRecordId: event.target.value })
                }
              >
                <option value="">Tạo hồ sơ mới</option>
                {previousCandidates.map((record) => (
                  <option key={record.id} value={record.id}>
                    {record.title} · phiên bản {record.versionNo}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Tệp đính kèm (tối đa 20 MB)</span>
              <input
                id="record-file"
                className="input"
                type="file"
                required
                onChange={(event) => setFile(event.target.files?.[0] || null)}
              />
            </label>
            <button className="btn btn-primary" disabled={busy || !user.wallet}>
              {busy ? 'Đang xử lý giao dịch…' : 'Mã hóa, tải lên và ký giao dịch'}
            </button>
            {!user.wallet && (
              <p className="muted">Hãy liên kết ví MetaMask trong hồ sơ cá nhân trước.</p>
            )}
          </form>
          <TxStatus tx={tx} />
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {isDoctor ? 'Hồ sơ bệnh nhân' : 'Hồ sơ y tế của tôi'}
            </h2>
            <p className="card-desc">
              Cây phiên bản hồ sơ, bác sĩ phụ trách và mã băm SHA-256 trên blockchain.
            </p>
          </div>
          <span className="role-tag mono tabular">{records.length} bản ghi</span>
        </div>
        <div className="record-filters">
          <label className="field">
            <span className="field-label">Từ ngày</span>
            <input
              className="input"
              type="date"
              value={filters.from}
              onChange={(event) => setFilters({ ...filters, from: event.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">Đến ngày</span>
            <input
              className="input"
              type="date"
              value={filters.to}
              onChange={(event) => setFilters({ ...filters, to: event.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">Loại hồ sơ</span>
            <select
              className="select"
              value={filters.type}
              onChange={(event) => setFilters({ ...filters, type: event.target.value })}
            >
              <option value="">Tất cả</option>
              {Object.entries(TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loading ? (
          <p className="muted">Đang tải hồ sơ…</p>
        ) : chains.length === 0 ? (
          <div className="empty-state">
            <IconFileText />
            <p>Chưa có hồ sơ phù hợp bộ lọc.</p>
          </div>
        ) : (
          <div className="record-list">
            {chains.map(({ latest, history }) => {
              const expanded = !!expandedChains[latest.id];
              return (
                <div className="version-group" key={latest.id}>
                  <article className="record-item">
                    <div className="record-main">
                      <div className="record-head-tags">
                        <span className="record-type">
                          {TYPES[latest.recordType] || latest.recordType}
                        </span>
                        <span className="role-tag mono">v{latest.versionNo}</span>
                        {history.length > 0 && (
                          <span className="role-tag">Bản mới nhất</span>
                        )}
                      </div>
                      <h3>{latest.title}</h3>
                      <p>
                        {dateValue(latest.visitDate)}
                        {latest.doctorName ? ` · BS. ${latest.doctorName}` : ''}
                      </p>
                      <code title={latest.fileHash}>
                        SHA-256 {shortHash(latest.fileHash)}
                      </code>
                    </div>
                    <div className="row-actions">
                      {history.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => toggleChain(latest.id)}
                        >
                          {expanded
                            ? 'Ẩn lịch sử'
                            : `Lịch sử (${history.length} bản cũ)`}
                        </button>
                      )}
                      <span
                        className={`status-badge ${
                          latest.txStatus === 'confirmed'
                            ? 'status-active'
                            : 'status-pending'
                        }`}
                      >
                        <span className="status-dot" />
                        {latest.txStatus === 'confirmed' ? 'On-chain' : 'Đang chờ'}
                      </span>
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        disabled={latest.txStatus !== 'confirmed'}
                        onClick={() => openRecord(latest)}
                      >
                        Chi tiết
                      </button>
                    </div>
                  </article>

                  {expanded && history.length > 0 && (
                    <div className="version-tree">
                      {history.map((old) => (
                        <div className="version-node" key={old.id}>
                          <div className="version-node-main">
                            <span className="role-tag mono">v{old.versionNo}</span>
                            <div>
                              <div className="version-node-title">{old.title}</div>
                              <div className="cell-user-email">
                                {dateValue(old.visitDate)}
                                {old.doctorName ? ` · BS. ${old.doctorName}` : ''} ·{' '}
                                <code title={old.fileHash}>
                                  {shortHash(old.fileHash)}
                                </code>
                              </div>
                            </div>
                          </div>
                          <button
                            className="btn btn-ghost btn-sm"
                            type="button"
                            disabled={old.txStatus !== 'confirmed'}
                            onClick={() => openRecord(old)}
                          >
                            Xem bản cũ
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {selected && (
        <section className="card record-detail">
          <div className="card-header">
            <div>
              <h2 className="card-title">{selected.title}</h2>
              <p className="card-desc">
                {TYPES[selected.recordType]} · {formatTime(selected.visitDate)} · Phiên bản{' '}
                {selected.versionNo}
                {selected.doctorName ? ` · BS. ${selected.doctorName}` : ''}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                clearPreview();
                setVerifyResult(null);
                setSelected(null);
              }}
            >
              Đóng
            </button>
          </div>
          <dl className="record-metadata">
            <div>
              <dt>Tệp đính kèm</dt>
              <dd>{selected.fileName}</dd>
            </div>
            <div>
              <dt>Mã băm SHA-256</dt>
              <dd>
                <code>{selected.fileHash}</code>
              </dd>
            </div>
            <div>
              <dt>Giao dịch on-chain</dt>
              <dd>
                <code>{selected.txHash || '—'}</code>
              </dd>
            </div>
          </dl>

          <div className="row-actions">
            {canPreview(selected.fileName) && (
              <button
                className="btn btn-primary"
                type="button"
                disabled={previewLoading}
                onClick={openPreview}
              >
                <IconEye width={16} height={16} />
                <span>{previewLoading ? 'Đang giải mã…' : 'Xem trước tệp'}</span>
              </button>
            )}
            <button
              className={`btn ${canPreview(selected.fileName) ? 'btn-secondary' : 'btn-primary'}`}
              type="button"
              onClick={getFile}
            >
              Tải tệp đã giải mã
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={verifying}
              onClick={verify}
            >
              <IconShield width={16} height={16} />
              <span>{verifying ? 'Đang đối chiếu…' : 'Kiểm tra toàn vẹn'}</span>
            </button>
          </div>

          {verifyResult && (
            <div className="verify-panel">
              <div className="verify-panel-head">
                <span
                  className={`status-badge ${
                    verifyResult.valid ? 'status-active' : 'status-locked'
                  }`}
                >
                  <span className="status-dot" />
                  {verifyResult.valid ? 'Toàn vẹn (3/3 khớp)' : 'Phát hiện sai lệch'}
                </span>
                <span className="cell-user-email">
                  Đối chiếu SQL Server · Smart Contract · Tệp giải mã AES-256-GCM
                </span>
              </div>
              <div className="verify-grid">
                <div className="verify-row">
                  <div className="verify-source">1. SQL Server (Database)</div>
                  <div className="verify-hash">
                    <code>{verifyResult.dbHash || '—'}</code>
                  </div>
                  <span className="status-badge status-active">
                    <span className="status-dot" />
                    Gốc lưu
                  </span>
                </div>
                <div className="verify-row">
                  <div className="verify-source">2. Blockchain (Smart Contract)</div>
                  <div className="verify-hash">
                    <code>{verifyResult.chainHash || '—'}</code>
                  </div>
                  <span
                    className={`status-badge ${
                      verifyResult.chainMatchesDb ? 'status-active' : 'status-locked'
                    }`}
                  >
                    <span className="status-dot" />
                    {verifyResult.chainMatchesDb ? 'Khớp DB' : 'Không khớp'}
                  </span>
                </div>
                <div className="verify-row">
                  <div className="verify-source">3. Tệp giải mã (.enc)</div>
                  <div className="verify-hash">
                    <code>
                      {verifyResult.fileMissing
                        ? 'Thiếu tệp trên máy chủ'
                        : verifyResult.decryptError
                          ? 'Lỗi giải mã AES-256-GCM (tệp đã bị sửa)'
                          : verifyResult.actualHash || '—'}
                    </code>
                  </div>
                  <span
                    className={`status-badge ${
                      verifyResult.fileMatchesDb && verifyResult.fileMatchesChain
                        ? 'status-active'
                        : 'status-locked'
                    }`}
                  >
                    <span className="status-dot" />
                    {verifyResult.fileMatchesDb && verifyResult.fileMatchesChain
                      ? 'Khớp cả 2'
                      : 'Sai lệch'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {preview && (
            <div className="preview-box">
              <div className="preview-head">
                <span className="cell-user-name">Xem trước: {preview.fileName}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearPreview}>
                  Đóng xem trước
                </button>
              </div>
              {preview.type.startsWith('image/') && (
                <img src={preview.url} alt={preview.fileName} className="preview-image" />
              )}
              {preview.type === 'application/pdf' && (
                <iframe
                  src={preview.url}
                  title={preview.fileName}
                  className="preview-pdf"
                />
              )}
              {preview.text !== null && (
                <pre className="preview-text">{preview.text}</pre>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
