import { useEffect, useMemo, useState } from 'react';
import {
  IconBlocks,
  IconCheck,
  IconCopy,
  IconRefresh,
  IconSearch,
  IconShield,
} from '../../components/Icons';
import { api } from '../../api/client';
import { formatTime, shortHash } from '../../utils/format';

const EVENT_META = {
  DoctorStatusChanged: { label: 'Bác sĩ', cls: 'status-active' },
  AccessGranted: { label: 'Cấp quyền', cls: 'status-active' },
  AccessRevoked: { label: 'Thu hồi', cls: 'status-locked' },
  RecordAdded: { label: 'Ghi hồ sơ', cls: 'status-active' },
  EmergencyAccessed: { label: 'Khẩn cấp', cls: 'status-pending' },
};

const FILTERS = [
  ['all', 'Tất cả'],
  ['DoctorStatusChanged', 'Bác sĩ'],
  ['access', 'Quyền truy cập'],
  ['RecordAdded', 'Hồ sơ'],
  ['EmergencyAccessed', 'Khẩn cấp'],
];

function userDisplay(user, wallet) {
  if (!wallet) return '—';
  if (user) {
    return (
      <span>
        <strong>{user.fullName}</strong>{' '}
        <code title={wallet}>{shortHash(wallet)}</code>
      </span>
    );
  }
  return <code title={wallet}>{shortHash(wallet)}</code>;
}

function eventDetails(ev) {
  const { args } = ev;
  switch (ev.event) {
    case 'DoctorStatusChanged':
      return (
        <div className="ev-detail">
          <span>
            {args.active === true || args.active === 'true' ? 'Duyệt hoạt động' : 'Khóa bác sĩ'}:{' '}
            {userDisplay(ev.doctorUser, args.doctor)}
          </span>
        </div>
      );
    case 'AccessGranted': {
      const exp = Number(args.expiresAt);
      return (
        <div className="ev-detail">
          <span>Bệnh nhân: {userDisplay(ev.patientUser, args.patient)}</span>
          <span>Bác sĩ: {userDisplay(ev.doctorUser, args.doctor)}</span>
          <span className="muted-inline">
            Hạn: {exp ? formatTime(new Date(exp * 1000).toISOString()) : 'Không hết hạn'}
          </span>
        </div>
      );
    }
    case 'AccessRevoked':
      return (
        <div className="ev-detail">
          <span>Bệnh nhân: {userDisplay(ev.patientUser, args.patient)}</span>
          <span>Bác sĩ: {userDisplay(ev.doctorUser, args.doctor)}</span>
        </div>
      );
    case 'RecordAdded':
      return (
        <div className="ev-detail">
          <span>
            Hồ sơ <code>#{args.recordId}</code>
            {Number(args.previousId) > 0 ? ` (thay thế #${args.previousId})` : ''} · Bệnh nhân:{' '}
            {userDisplay(ev.patientUser, args.patient)}
          </span>
          <span>
            SHA-256: <code title={args.fileHash}>{shortHash(args.fileHash)}</code>
          </span>
        </div>
      );
    case 'EmergencyAccessed':
      return (
        <div className="ev-detail">
          <span>Bác sĩ: {userDisplay(ev.doctorUser, args.doctor)}</span>
          <span>Bệnh nhân: {userDisplay(ev.patientUser, args.patient)}</span>
          <span>
            reasonHash: <code title={args.reasonHash}>{shortHash(args.reasonHash)}</code>
          </span>
        </div>
      );
    default:
      return <code className="mono">{JSON.stringify(args)}</code>;
  }
}

export default function Explorer() {
  const [chainData, setChainData] = useState(null);
  const [emergencies, setEmergencies] = useState([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [verifyingId, setVerifyingId] = useState(null);
  const [verifyMap, setVerifyMap] = useState({});

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [evRes, emRes] = await Promise.all([
        api('/admin/chain-events'),
        api('/emergency'),
      ]);
      setChainData(evRes.data);
      setEmergencies(emRes.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const copyText = async (key, text) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1600);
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

  const filtered = useMemo(() => {
    const events = chainData?.events || [];
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (filter === 'access' && !['AccessGranted', 'AccessRevoked'].includes(ev.event)) return false;
      if (!['all', 'access'].includes(filter) && ev.event !== filter) return false;
      if (!q) return true;
      const haystack = [
        ev.event,
        ev.txHash,
        ev.from,
        ev.fromUser?.fullName,
        ev.doctorUser?.fullName,
        ev.patientUser?.fullName,
        ev.args?.doctor,
        ev.args?.patient,
        ev.args?.fileHash,
        ev.args?.reasonHash,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [chainData, filter, search]);

  return (
    <div className="page-stack">
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {chainData?.skipped && (
        <div className="alert alert-info">
          Hệ thống đang ở chế độ <code>SKIP_CHAIN=true</code> nên không đọc sự kiện từ blockchain.
        </div>
      )}

      <section className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">Block hiện tại</div>
          <div className="stat-value">{chainData ? `#${chainData.blockNumber}` : '—'}</div>
          <div className="stat-caption">
            Chain ID: <span className="mono">{chainData?.chainId ?? '—'}</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Sự kiện trên chuỗi</div>
          <div className="stat-value accent">{chainData ? chainData.events.length : '—'}</div>
          <div className="stat-caption">Đọc trực tiếp từ smart contract</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Truy cập khẩn cấp</div>
          <div className="stat-value">{emergencies.length}</div>
          <div className="stat-caption">Bản ghi cần kiểm toán lý do</div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Nhật ký sự kiện Smart Contract</h2>
            <p className="card-desc">
              Contract:{' '}
              {chainData?.contractAddress ? (
                <button
                  type="button"
                  className="inline-copy-btn"
                  onClick={() => copyText('contract', chainData.contractAddress)}
                  title="Sao chép địa chỉ contract"
                >
                  <code>{shortHash(chainData.contractAddress)}</code>
                  {copiedKey === 'contract' ? (
                    <IconCheck width={14} height={14} />
                  ) : (
                    <IconCopy width={14} height={14} />
                  )}
                </button>
              ) : (
                '—'
              )}
              {chainData?.adminAddress && (
                <>
                  {' '}
                  · Admin on-chain:{' '}
                  <code title={chainData.adminAddress}>{shortHash(chainData.adminAddress)}</code>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={load}
            disabled={loading}
          >
            <IconRefresh width={15} height={15} />
            <span>{loading ? 'Đang tải...' : 'Làm mới'}</span>
          </button>
        </div>

        <div className="toolbar">
          <div className="search-box">
            <IconSearch width={16} height={16} />
            <input
              className="input"
              type="search"
              placeholder="Tìm theo txHash, tên, địa chỉ ví hoặc mã băm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="filter-tabs" role="tablist" aria-label="Lọc sự kiện">
            {FILTERS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={`filter-tab${filter === key ? ' active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table className="explorer-table">
            <thead>
              <tr>
                <th>Block</th>
                <th>Sự kiện</th>
                <th>Thời gian</th>
                <th>Chi tiết</th>
                <th>Giao dịch</th>
              </tr>
            </thead>
            <tbody>
              {loading && !chainData ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state">Đang đọc sự kiện từ blockchain...</div>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state">
                      <IconBlocks />
                      <span>Chưa có sự kiện nào phù hợp bộ lọc</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((ev) => {
                  const meta = EVENT_META[ev.event] || { label: ev.event, cls: 'status-pending' };
                  const key = `${ev.txHash}-${ev.logIndex}`;
                  return (
                    <tr key={key}>
                      <td>
                        <code className="tabular">#{ev.blockNumber}</code>
                      </td>
                      <td>
                        <span className={`status-badge ${meta.cls}`}>
                          <span className="status-dot" />
                          {meta.label}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 13, color: 'var(--text-secondary)' }}>
                        {ev.timestamp ? formatTime(ev.timestamp) : '—'}
                      </td>
                      <td>{eventDetails(ev)}</td>
                      <td>
                        <button
                          type="button"
                          className="inline-copy-btn"
                          onClick={() => copyText(key, ev.txHash)}
                          title={ev.txHash}
                        >
                          <code>{shortHash(ev.txHash)}</code>
                          {copiedKey === key ? (
                            <IconCheck width={14} height={14} />
                          ) : (
                            <IconCopy width={14} height={14} />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Kiểm toán truy cập khẩn cấp</h2>
            <p className="card-desc">
              Tính lại <code>keccak256(salt, reason)</code> từ database và đối chiếu trực tiếp với
              sự kiện <code>EmergencyAccessed</code> trên blockchain
            </p>
          </div>
        </div>

        {emergencies.length === 0 ? (
          <div className="empty-state">
            <IconShield />
            <span>Chưa có lượt truy cập khẩn cấp nào được ghi nhận</span>
          </div>
        ) : (
          <div className="emergency-audit-list">
            {emergencies.map((em) => {
              const result = verifyMap[em.id];
              return (
                <div className="emergency-item" key={em.id}>
                  <div className="request-row" style={{ padding: 0, border: 0 }}>
                    <div>
                      <div className="cell-user-name">
                        {em.doctorName} → {em.patientName}
                      </div>
                      <div className="cell-user-email">
                        {formatTime(em.createdAt)} đến {formatTime(em.expiresAt)} ·{' '}
                        <code title={em.txHash}>{shortHash(em.txHash)}</code>
                      </div>
                      <p className="request-reason">{em.reason}</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={verifyingId === em.id}
                      onClick={() => verifyEmergency(em.id)}
                    >
                      <IconShield width={15} height={15} />
                      <span>
                        {verifyingId === em.id ? 'Đang đối chiếu...' : 'Đối chiếu on-chain'}
                      </span>
                    </button>
                  </div>
                  {result && (
                    <div
                      className={`alert ${result.ok ? 'alert-success' : 'alert-error'}`}
                      style={{ marginTop: 12 }}
                    >
                      <div>{result.message}</div>
                      {result.computedHash && (
                        <div className="hash-compare-inline">
                          <span>
                            DB (<code>keccak256</code>): <code>{result.computedHash}</code>
                          </span>
                          <span>
                            On-chain (Block #{result.blockNumber}): <code>{result.chainHash}</code>
                          </span>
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
