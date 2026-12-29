import { shortHash } from '../utils/format';

const TEXT = {
  sign: 'Chờ bạn xác nhận trong MetaMask…',
  mine: 'Đã ký, chờ blockchain xác nhận…',
  save: 'Đã lên blockchain, server đang đối chiếu…',
};

export default function TxStatus({ tx }) {
  if (!tx.step) return null;
  const cls = tx.step === 'error' ? 'alert-error' : tx.step === 'done' ? 'alert-success' : 'alert-info';
  return (
    <div className={`alert ${cls}`} role="status">
      {TEXT[tx.step] || tx.message}
      {tx.hash && <> <code title={tx.hash}>{shortHash(tx.hash)}</code></>}
    </div>
  );
}
