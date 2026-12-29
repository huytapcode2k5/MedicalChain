import { useState } from 'react';
import { BrowserProvider } from 'ethers';
import SimpleForm from '../components/SimpleForm';
import { IconCheck, IconCopy, IconWallet } from '../components/Icons';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';

const ROLE_LABELS = {
  admin: 'Quản trị viên',
  doctor: 'Bác sĩ',
  patient: 'Bệnh nhân',
};

const STATUS_META = {
  active: { label: 'Hoạt động', cls: 'status-active' },
  pending: { label: 'Chờ duyệt', cls: 'status-pending' },
  locked: { label: 'Đã khóa', cls: 'status-locked' },
};

function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function shortAddr(addr) {
  if (!addr || addr.length < 12) return addr;
  return `${addr.slice(0, 10)}…${addr.slice(-8)}`;
}

export default function Profile() {
  const { user, refresh } = useAuth();
  const [msg, setMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const [linking, setLinking] = useState(false);
  const [copied, setCopied] = useState(false);

  const statusMeta = STATUS_META[user.status] || STATUS_META.active;

  const link = async () => {
    setLinking(true);
    setMsg('');
    setIsError(false);
    try {
      if (!window.ethereum) throw new Error('Chưa cài đặt MetaMask trên trình duyệt');
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      if (!accounts?.length) throw new Error('Chưa chọn tài khoản trong MetaMask');
      const signer = await new BrowserProvider(window.ethereum).getSigner(accounts[0]);
      const { data } = await api('/wallet/nonce', 'POST');
      const signature = await signer.signMessage(data.message);
      await api('/wallet/verify', 'POST', {
        address: await signer.getAddress(),
        signature,
      });
      await refresh();
      setMsg('Đã liên kết ví thành công');
    } catch (e) {
      const inner = e?.info?.error || e?.error || e;
      let text;
      if (e?.code === 'ACTION_REJECTED' || inner?.code === 4001) {
        text = 'Bạn đã từ chối yêu cầu trong MetaMask';
      } else if (inner?.code === 4100) {
        text = 'Tài khoản MetaMask hiện tại chưa được cấp quyền cho localhost:5173. Hãy mở MetaMask → bấm biểu tượng kết nối (hoặc All permissions) → chọn bật tài khoản này rồi thử lại';
      } else if (inner?.code === -32002) {
        text = 'MetaMask đang có một yêu cầu chờ xử lý. Hãy bấm biểu tượng MetaMask trên thanh công cụ trình duyệt để mở và xác nhận hoặc hủy trước';
      } else {
        text = inner?.message || e?.shortMessage || e?.message || 'Không thể liên kết ví';
      }
      setIsError(true);
      setMsg(text);
    } finally {
      setLinking(false);
    }
  };

  const copyWallet = async () => {
    if (!user.wallet) return;
    await navigator.clipboard.writeText(user.wallet).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="page-stack">
      <section className="card">
        <div className="profile-hero">
          <div className="profile-identity">
            <div className="avatar avatar-lg">{initials(user.fullName)}</div>
            <div style={{ minWidth: 0 }}>
              <h2 className="profile-name">{user.fullName}</h2>
              <p className="profile-email">{user.email}</p>
              <div className="profile-meta">
                <span className="role-tag">{ROLE_LABELS[user.role] || user.role}</span>
                <span className={`status-badge ${statusMeta.cls}`}>
                  <span className="status-dot" />
                  {statusMeta.label}
                </span>
              </div>
            </div>
          </div>
        </div>

        {user.status === 'pending' && (
          <div className="alert alert-info" style={{ marginTop: 16 }}>
            Tài khoản bác sĩ của bạn đang chờ quản trị viên duyệt. Hãy liên kết ví MetaMask
            để hoàn tất bước xác thực.
          </div>
        )}

        <div className="wallet-box">
          <div className="wallet-info">
            <div className="wallet-icon">
              <IconWallet />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="wallet-label">Ví MetaMask liên kết</div>
              {user.wallet ? (
                <div className="wallet-addr" title={user.wallet}>
                  {shortAddr(user.wallet)}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Chưa liên kết ví
                </div>
              )}
            </div>
          </div>

          {user.wallet ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={copyWallet}
            >
              {copied ? <IconCheck width={15} height={15} /> : <IconCopy width={15} height={15} />}
              <span>{copied ? 'Đã sao chép' : 'Sao chép địa chỉ'}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={link}
              disabled={linking}
            >
              <IconWallet width={15} height={15} />
              <span>{linking ? 'Đang kết nối...' : 'Liên kết ví'}</span>
            </button>
          )}
        </div>

        {msg && (
          <div
            className={`alert ${isError ? 'alert-error' : 'alert-success'}`}
            style={{ marginTop: 12 }}
            role="status"
          >
            {msg}
          </div>
        )}
      </section>

      <div className="two-col">
        <SimpleForm
          title="Thông tin cá nhân"
          description="Cập nhật họ tên, số điện thoại và ngày sinh"
          initial={user}
          submit="Lưu thay đổi"
          fields={[
            ['fullName', 'Họ tên'],
            ['phone', 'Số điện thoại'],
            ['dateOfBirth', 'Ngày sinh', 'date'],
          ]}
          onSubmit={async (v) => {
            const r = await api('/users/me', 'PUT', v);
            await refresh();
            return r;
          }}
        />
        <SimpleForm
          title="Đổi mật khẩu"
          description="Nên dùng mật khẩu mạnh tối thiểu 8 ký tự"
          submit="Cập nhật mật khẩu"
          fields={[
            ['oldPassword', 'Mật khẩu cũ', 'password'],
            ['newPassword', 'Mật khẩu mới', 'password'],
          ]}
          onSubmit={(v) => api('/users/me/password', 'PUT', v)}
        />
      </div>
    </div>
  );
}
