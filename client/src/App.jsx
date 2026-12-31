import { useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import NotificationBell from './components/NotificationBell';
import {
  BrandMark,
  IconBlocks,
  IconChart,
  IconClose,
  IconFileText,
  IconKey,
  IconLogout,
  IconMenu,
  IconQr,
  IconUser,
  IconUsers,
} from './components/Icons';
import { Login, Register, Forgot, Reset } from './pages/Auth';
import Profile from './pages/Profile';
import Users from './pages/admin/Users';
import Stats from './pages/admin/Stats';
import Explorer from './pages/admin/Explorer';
import Access from './pages/patient/Access';
import MyQr from './pages/patient/MyQr';
import Patients from './pages/doctor/Patients';
import Records from './pages/Records';
import Logs from './pages/Logs';

const ROLE_LABELS = {
  admin: 'Quản trị viên',
  doctor: 'Bác sĩ',
  patient: 'Bệnh nhân',
};

const ROLE_LINKS = {
  patient: [
    ['/records', 'Hồ sơ y tế', IconFileText],
    ['/access', 'Quyền truy cập', IconKey],
    ['/my-qr', 'Mã QR của tôi', IconQr],
    ['/logs', 'Lịch sử truy cập', IconChart],
  ],
  doctor: [['/patients', 'Bệnh nhân', IconUsers], ['/logs', 'Lịch sử truy cập', IconChart]],
};

const PAGE_TITLES = {
  '/': 'Hồ sơ cá nhân',
  '/admin/users': 'Quản lý người dùng',
  '/admin/stats': 'Thống kê hệ thống',
  '/admin/explorer': 'Giao dịch Blockchain',
  '/access': 'Quyền truy cập',
  '/my-qr': 'Mã QR của tôi',
  '/patients': 'Bệnh nhân',
  '/records': 'Hồ sơ y tế',
  '/logs': 'Lịch sử truy cập',
};

function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function Protected({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading-screen">Đang tải dữ liệu...</div>;
  if (!user) return <Navigate to="/login" />;
  if (role && user.role !== role) return <Navigate to="/" />;
  return children;
}

function AppShell({ user, logout, children }) {
  const [navOpen, setNavOpen] = useState(false);
  const { pathname } = useLocation();
  const title = PAGE_TITLES[pathname] || (pathname.endsWith('/records') ? 'Hồ sơ bệnh nhân' : 'MedicalChain');

  const close = () => setNavOpen(false);

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop${navOpen ? ' open' : ''}`}
        onClick={close}
        aria-hidden="true"
      />
      <aside className={`sidebar${navOpen ? ' open' : ''}`}>
        <div className="brand" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="brand-mark">
              <BrandMark size={22} />
            </span>
            <span>MedicalChain</span>
          </div>
          {navOpen && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={close}
              aria-label="Đóng menu"
            >
              <IconClose />
            </button>
          )}
        </div>

        <div className="sidebar-section-label">Tài khoản</div>
        <nav className="sidebar-nav">
          <NavLink
            to="/"
            end
            onClick={close}
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            <IconUser />
            <span>Hồ sơ cá nhân</span>
          </NavLink>
        </nav>

        {user.status === 'active' && ROLE_LINKS[user.role] && (
          <>
            <div className="sidebar-section-label">Hồ sơ y tế</div>
            <nav className="sidebar-nav">
              {ROLE_LINKS[user.role].map(([to, label, Icon]) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={close}
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  <Icon />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </>
        )}

        {user.role === 'admin' && (
          <>
            <div className="sidebar-section-label">Quản trị</div>
            <nav className="sidebar-nav">
              <NavLink
                to="/admin/users"
                onClick={close}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                <IconUsers />
                <span>Người dùng</span>
              </NavLink>
              <NavLink
                to="/admin/stats"
                onClick={close}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                <IconChart />
                <span>Thống kê</span>
              </NavLink>
              <NavLink
                to="/admin/explorer"
                onClick={close}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                <IconBlocks />
                <span>Blockchain</span>
              </NavLink>
            </nav>
          </>
        )}

        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar avatar-sm">{initials(user.fullName)}</div>
            <div className="user-chip-info">
              <div className="user-chip-name">{user.fullName}</div>
              <div className="user-chip-role">{ROLE_LABELS[user.role] || user.role}</div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%' }}
            onClick={logout}
          >
            <IconLogout width={16} height={16} />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost btn-icon menu-btn"
              onClick={() => setNavOpen(true)}
              aria-label="Mở menu"
            >
              <IconMenu />
            </button>
            <h1 className="page-heading">{title}</h1>
          </div>
          <div className="topbar-right">
            <NotificationBell key={user.id} />
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

export default function App() {
  const { user, loading, logout } = useAuth();
  const { pathname } = useLocation();
  const isAuthPage = ['/login', '/register', '/forgot', '/reset'].includes(pathname);

  if (isAuthPage || !user) {
    if (loading && !isAuthPage) {
      return <div className="loading-screen">Đang tải dữ liệu...</div>;
    }
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/reset" element={<Reset />} />
        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>
    );
  }

  return (
    <AppShell user={user} logout={logout}>
      <Routes>
        <Route
          path="/"
          element={
            <Protected>
              <Profile />
            </Protected>
          }
        />
        <Route
          path="/admin/users"
          element={
            <Protected role="admin">
              <Users />
            </Protected>
          }
        />
        <Route
          path="/admin/stats"
          element={
            <Protected role="admin">
              <Stats />
            </Protected>
          }
        />
        <Route
          path="/admin/explorer"
          element={
            <Protected role="admin">
              <Explorer />
            </Protected>
          }
        />
        <Route path="/access" element={<Protected role="patient"><Access /></Protected>} />
        <Route path="/my-qr" element={<Protected role="patient"><MyQr /></Protected>} />
        <Route path="/patients" element={<Protected role="doctor"><Patients /></Protected>} />
        <Route path="/records" element={<Protected role="patient"><Records /></Protected>} />
        <Route path="/patients/:patientId/records" element={<Protected role="doctor"><Records /></Protected>} />
        <Route path="/logs" element={<Protected><Logs /></Protected>} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </AppShell>
  );
}
