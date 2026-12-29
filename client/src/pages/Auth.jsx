import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import SimpleForm from '../components/SimpleForm';
import { BrandMark, IconShield, IconWallet, IconUsers } from '../components/Icons';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';

const email = ['email', 'Email', 'email'];
const pass = ['password', 'Mật khẩu', 'password'];

function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <div className="auth-brand">
          <span className="auth-brand-mark">
            <BrandMark size={24} />
          </span>
          <span>MedicalChain</span>
        </div>

        <div className="auth-pitch">
          <h1>Quản lý tài khoản và xác thực hồ sơ y tế</h1>
          <p>
            Nền tảng kết nối bệnh nhân, bác sĩ và quản trị viên với cơ chế xác thực ví
            điện tử và kiểm soát quyền truy cập minh bạch.
          </p>
          <div className="auth-features">
            <div className="auth-feature">
              <IconShield width={16} height={16} />
              <span>Phân quyền rõ ràng giữa bệnh nhân, bác sĩ và quản trị viên</span>
            </div>
            <div className="auth-feature">
              <IconWallet width={16} height={16} />
              <span>Liên kết ví MetaMask bằng chữ ký số an toàn</span>
            </div>
            <div className="auth-feature">
              <IconUsers width={16} height={16} />
              <span>Quy trình duyệt bác sĩ tập trung, theo dõi trạng thái trực tiếp</span>
            </div>
          </div>
        </div>

        <div className="auth-aside-foot">MedicalChain · Hệ thống hồ sơ y tế</div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-mobile-brand">
            <span className="brand-mark">
              <BrandMark size={20} />
            </span>
            <span>MedicalChain</span>
          </div>
          <h2 className="auth-card-title">{title}</h2>
          <p className="auth-card-sub">{subtitle}</p>
          {children}
          {footer && <div className="auth-links">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export function Login() {
  const { user, login } = useAuth();
  if (user) return <Navigate to="/" />;
  return (
    <AuthLayout
      title="Đăng nhập"
      subtitle="Nhập email và mật khẩu để truy cập tài khoản MedicalChain"
      footer={
        <>
          <Link to="/register">Tạo tài khoản mới</Link>
          <Link to="/forgot">Quên mật khẩu</Link>
        </>
      }
    >
      <SimpleForm
        embedded
        blockButton
        fields={[email, pass]}
        submit="Đăng nhập"
        onSubmit={login}
      />
    </AuthLayout>
  );
}

export function Register() {
  return (
    <AuthLayout
      title="Đăng ký tài khoản"
      subtitle="Tài khoản bác sĩ cần liên kết ví và chờ quản trị viên duyệt"
      footer={
        <>
          <span>Đã có tài khoản?</span>
          <Link to="/login">Đăng nhập</Link>
        </>
      }
    >
      <SimpleForm
        embedded
        blockButton
        initial={{ role: 'patient' }}
        submit="Tạo tài khoản"
        fields={[['fullName', 'Họ tên'], email, pass]}
        onSubmit={(v) => api('/auth/register', 'POST', v)}
      >
        {(v, setV) => (
          <label className="field">
            <span className="field-label">Vai trò</span>
            <select
              className="select"
              value={v.role}
              onChange={(e) => setV({ ...v, role: e.target.value })}
            >
              <option value="patient">Bệnh nhân</option>
              <option value="doctor">Bác sĩ</option>
            </select>
          </label>
        )}
      </SimpleForm>
    </AuthLayout>
  );
}

export function Forgot() {
  return (
    <AuthLayout
      title="Quên mật khẩu"
      subtitle="Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu"
      footer={
        <>
          <Link to="/login">Quay lại đăng nhập</Link>
          <Link to="/register">Đăng ký</Link>
        </>
      }
    >
      <SimpleForm
        embedded
        blockButton
        fields={[email]}
        submit="Gửi liên kết đặt lại"
        onSubmit={(v) => api('/auth/forgot-password', 'POST', v)}
      />
    </AuthLayout>
  );
}

export function Reset() {
  const [params] = useSearchParams();
  const go = useNavigate();
  return (
    <AuthLayout
      title="Đặt lại mật khẩu"
      subtitle="Thiết lập mật khẩu mới cho tài khoản của bạn"
      footer={<Link to="/login">Quay lại đăng nhập</Link>}
    >
      <SimpleForm
        embedded
        blockButton
        fields={[pass]}
        submit="Lưu mật khẩu mới"
        onSubmit={async (v) => {
          await api('/auth/reset-password', 'POST', {
            ...v,
            token: params.get('token'),
          });
          go('/login');
        }}
      />
    </AuthLayout>
  );
}
