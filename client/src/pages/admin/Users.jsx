import { useEffect, useMemo, useState } from 'react';
import { BrowserProvider, Contract } from 'ethers';
import { IconSearch, IconUsers } from '../../components/Icons';
import { api } from '../../api/client';

const ROLE_LABELS = {
  admin: 'Quản trị',
  doctor: 'Bác sĩ',
  patient: 'Bệnh nhân',
};

const STATUS_META = {
  active: { label: 'Hoạt động', cls: 'status-active' },
  pending: { label: 'Chờ duyệt', cls: 'status-pending' },
  locked: { label: 'Đã khóa', cls: 'status-locked' },
};

const FILTERS = [
  ['all', 'Tất cả'],
  ['doctor', 'Bác sĩ'],
  ['patient', 'Bệnh nhân'],
  ['pending', 'Chờ duyệt'],
];

function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function shortAddr(addr) {
  if (!addr) return null;
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

async function setDoctorOnChain(wallet, active) {
  if (import.meta.env.VITE_SKIP_CHAIN === 'true') return null;
  const signer = await new BrowserProvider(window.ethereum).getSigner();
  const contract = new Contract(
    import.meta.env.VITE_CONTRACT_ADDRESS,
    ['function setDoctor(address doctor, bool active)'],
    signer
  );
  const tx = await contract.setDoctor(wallet, active);
  await tx.wait();
  return tx.hash;
}

export default function Users() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [msg, setMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = () =>
    api('/admin/users')
      .then((r) => setUsers(r.data))
      .catch((e) => {
        setIsError(true);
        setMsg(e.message);
      });

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'doctor' && u.role !== 'doctor') return false;
      if (filter === 'patient' && u.role !== 'patient') return false;
      if (filter === 'pending' && u.status !== 'pending') return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.wallet || '').toLowerCase().includes(q)
      );
    });
  }, [users, search, filter]);

  const change = async (u, status) => {
    setBusyId(u.id);
    setIsError(false);
    setMsg('Đang cập nhật trạng thái...');
    try {
      if (status === 'active' && u.role === 'doctor' && !u.wallet) {
        throw new Error('Bác sĩ chưa liên kết ví MetaMask');
      }
      const txHash =
        u.role === 'doctor' && u.wallet
          ? await setDoctorOnChain(u.wallet, status === 'active')
          : null;
      await api(`/admin/users/${u.id}`, 'PATCH', { status, txHash });
      setMsg(`Đã cập nhật trạng thái cho ${u.fullName}`);
      await load();
    } catch (e) {
      setIsError(true);
      setMsg(e.shortMessage || e.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page-stack">
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Danh sách tài khoản</h2>
            <p className="card-desc">
              Duyệt bác sĩ đã liên kết ví hoặc khóa quyền truy cập tài khoản
            </p>
          </div>
          <span className="role-tag mono tabular">{users.length} tài khoản</span>
        </div>

        <div className="toolbar">
          <div className="search-box">
            <IconSearch width={16} height={16} />
            <input
              className="input"
              type="search"
              placeholder="Tìm theo tên, email hoặc địa chỉ ví"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="filter-tabs" role="tablist" aria-label="Lọc tài khoản">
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

        {msg && (
          <div
            className={`alert ${isError ? 'alert-error' : 'alert-success'}`}
            style={{ marginBottom: 16 }}
            role="status"
          >
            {msg}
          </div>
        )}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Người dùng</th>
                <th>Vai trò</th>
                <th>Trạng thái</th>
                <th>Ví MetaMask</th>
                <th className="th-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state">
                      <IconUsers />
                      <span>Không tìm thấy tài khoản phù hợp</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const st = STATUS_META[u.status] || STATUS_META.active;
                  const short = shortAddr(u.wallet);
                  const disabled = busyId === u.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="cell-user">
                          <div className="avatar avatar-sm">{initials(u.fullName)}</div>
                          <div>
                            <div className="cell-user-name">{u.fullName}</div>
                            <div className="cell-user-email">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="role-tag">{ROLE_LABELS[u.role] || u.role}</span>
                      </td>
                      <td>
                        <span className={`status-badge ${st.cls}`}>
                          <span className="status-dot" />
                          {st.label}
                        </span>
                      </td>
                      <td>
                        {short ? (
                          <code title={u.wallet}>{short}</code>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                            Chưa liên kết
                          </span>
                        )}
                      </td>
                      <td>
                        {u.role !== 'admin' && (
                          <div className="cell-actions">
                            {u.status !== 'active' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={disabled}
                                onClick={() => change(u, 'active')}
                              >
                                {u.status === 'pending' ? 'Duyệt' : 'Mở khóa'}
                              </button>
                            )}
                            {u.status !== 'locked' && (
                              <button
                                type="button"
                                className="btn btn-danger-ghost btn-sm"
                                disabled={disabled}
                                onClick={() => change(u, 'locked')}
                              >
                                Khóa
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
