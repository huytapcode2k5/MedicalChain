import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';

export default function Stats() {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/admin/stats')
      .then((r) => setS(r.data))
      .catch((e) => setError(e.message));
  }, []);

  if (error) {
    return (
      <div className="alert alert-error" role="status">
        {error}
      </div>
    );
  }

  const patients = s?.patients ?? 0;
  const doctors = s?.doctors ?? 0;
  const pending = s?.pending ?? 0;
  const records = s?.records ?? 0;
  const allowed = s?.allowed ?? 0;
  const denied = s?.denied ?? 0;
  const totalAccess = allowed + denied;
  const allowedPct = totalAccess > 0 ? allowed / totalAccess : 0;
  const deniedPct = totalAccess > 0 ? denied / totalAccess : 0;

  return (
    <div className="page-stack">
      <section className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">Bệnh nhân</div>
          <div className="stat-value">{s ? patients : '—'}</div>
          <div className="stat-caption">Tài khoản bệnh nhân đã đăng ký</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Bác sĩ</div>
          <div className="stat-value">{s ? doctors : '—'}</div>
          <div className="stat-caption">Tổng tài khoản bác sĩ trên hệ thống</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Chờ duyệt</div>
          <div className={`stat-value${pending > 0 ? ' accent' : ''}`}>
            {s ? pending : '—'}
          </div>
          <div className="stat-caption">
            {pending > 0 ? (
              <Link to="/admin/users">Xem danh sách chờ duyệt</Link>
            ) : (
              'Không có tài khoản nào đang chờ'
            )}
          </div>
        </div>
      </section>

      <section className="stats-split">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Nhật ký truy cập hồ sơ</h2>
              <p className="card-desc">
                Tỷ lệ lượt truy cập được chấp nhận và bị từ chối
              </p>
            </div>
            <span className="role-tag mono tabular">{totalAccess} lượt</span>
          </div>

          <div className="bar-row">
            <div className="bar-row-head">
              <span className="bar-label">Lượt truy cập hợp lệ</span>
              <span className="bar-value">
                {s ? allowed : '—'} ({Math.round(allowedPct * 100)}%)
              </span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{ width: '100%', transform: `scaleX(${allowedPct})` }}
              />
            </div>
          </div>

          <div className="bar-row">
            <div className="bar-row-head">
              <span className="bar-label">Lượt bị từ chối</span>
              <span className="bar-value">
                {s ? denied : '—'} ({Math.round(deniedPct * 100)}%)
              </span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill danger"
                style={{ width: '100%', transform: `scaleX(${deniedPct})` }}
              />
            </div>
          </div>

          {s && totalAccess === 0 && (
            <p className="card-desc" style={{ marginTop: 20 }}>
              Chưa có lượt truy cập hồ sơ nào được ghi nhận.
            </p>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Tổng quan dữ liệu</h2>
              <p className="card-desc">Số liệu tổng hợp theo thời gian thực</p>
            </div>
          </div>
          <div className="summary-list">
            <div className="summary-row">
              <span className="summary-row-label">Hồ sơ đã xác nhận</span>
              <span className="summary-row-val">{s ? records : '—'}</span>
            </div>
            <div className="summary-row">
              <span className="summary-row-label">Bệnh nhân và bác sĩ</span>
              <span className="summary-row-val">{s ? patients + doctors : '—'}</span>
            </div>
            <div className="summary-row">
              <span className="summary-row-label">Lượt truy cập hợp lệ</span>
              <span className="summary-row-val">{s ? allowed : '—'}</span>
            </div>
            <div className="summary-row">
              <span className="summary-row-label">Lượt bị từ chối</span>
              <span className="summary-row-val">{s ? denied : '—'}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
