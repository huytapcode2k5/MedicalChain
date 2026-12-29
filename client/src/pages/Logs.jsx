import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { formatTime } from '../utils/format';

const ACTIONS = { view: 'Xem', download: 'Tải tệp', verify: 'Kiểm tra' };

export default function Logs() {
  const [logs, setLogs] = useState([]);
  const [filters, setFilters] = useState({ from: '', to: '' });
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    setLoading(true);
    api(`/logs?${params}`).then((result) => {
      setLogs(result.data);
      setMessage('');
    }).catch((error) => {
      setMessage(error.message);
      setLogs([]);
    }).finally(() => setLoading(false));
  }, [filters.from, filters.to]);

  return (
    <section className="card">
      <div className="card-header">
        <div><h2 className="card-title">Lịch sử truy cập</h2>
          <p className="card-desc">Ghi nhận ai đã xem, tải hoặc kiểm tra hồ sơ và kết quả phân quyền.</p></div>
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
      </div>
      {message && <div className="alert alert-error">{message}</div>}
      {loading ? <p className="muted">Đang tải lịch sử…</p> : logs.length === 0 ? (
        <div className="empty-state"><p>Chưa có lượt truy cập.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="logs-table">
            <thead><tr><th>Thời gian</th><th>Người truy cập</th><th>Hồ sơ</th><th>Thao tác</th><th>Kết quả</th></tr></thead>
            <tbody>{logs.map((log) => (
              <tr key={log.id}>
                <td>{formatTime(log.createdAt)}</td>
                <td>{log.userName}{log.isEmergency ? ' · Khẩn cấp' : ''}</td>
                <td>{log.title} <span className="muted">#{log.recordId}</span></td>
                <td>{ACTIONS[log.action] || log.action}</td>
                <td><span className={`status-badge ${log.isAllowed ? 'status-active' : 'status-locked'}`}>
                  <span className="status-dot" />{log.isAllowed ? 'Được phép' : 'Từ chối'}
                </span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
