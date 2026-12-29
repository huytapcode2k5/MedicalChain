import { useState } from 'react';

export default function SimpleForm({
  title,
  description,
  fields,
  initial = {},
  submit,
  onSubmit,
  children,
  embedded = false,
  blockButton = false,
}) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setIsError(false);
    try {
      const res = await onSubmit(v);
      setMsg(res?.message || '');
    } catch (err) {
      setIsError(true);
      setMsg(err.message || 'Có lỗi xảy ra');
    } finally {
      setBusy(false);
    }
  };

  const formContent = (
    <form className="form-stack" onSubmit={send}>
      {fields.map(([name, label, type = 'text']) => (
        <label className="field" key={name}>
          <span className="field-label">{label}</span>
          <input
            className="input"
            type={type}
            value={v[name] || ''}
            required={!['phone', 'dateOfBirth'].includes(name)}
            placeholder={
              name === 'phone'
                ? '0901 234 567'
                : name === 'fullName'
                  ? 'Nguyễn Văn A'
                  : type === 'email'
                    ? 'ten@benhvien.vn'
                    : type === 'password'
                      ? 'Tối thiểu 8 ký tự'
                      : ''
            }
            onChange={(e) => setV({ ...v, [name]: e.target.value })}
          />
        </label>
      ))}
      {children?.(v, setV)}
      {msg && (
        <div
          className={`alert ${isError ? 'alert-error' : 'alert-success'}`}
          role="status"
        >
          {msg}
        </div>
      )}
      <div className="form-actions">
        <button
          className={`btn btn-primary${blockButton ? ' btn-block' : ''}`}
          type="submit"
          disabled={busy}
        >
          {busy ? 'Đang xử lý...' : submit}
        </button>
      </div>
    </form>
  );

  if (embedded) return formContent;

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">{title}</h2>
          {description && <p className="card-desc">{description}</p>}
        </div>
      </div>
      {formContent}
    </div>
  );
}
