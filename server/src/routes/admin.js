const router = require('express').Router();
const { ethers } = require('ethers');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/http');
const { requireAuth, requireRole } = require('../middlewares/auth');
const { getIo } = require('../sockets/notification.socket');

router.use(requireAuth, requireRole('admin'));

async function checkTx(txHash, wallet, active) {
  if (process.env.SKIP_CHAIN === 'true') return;
  const provider = new ethers.JsonRpcProvider(process.env.RPC_URL);
  const receipt = await provider.getTransactionReceipt(String(txHash));
  const iface = new ethers.Interface(['event DoctorStatusChanged(address indexed doctor, bool active)']);
  const found = receipt?.status === 1 && receipt.logs.some((log) => {
    if (log.address.toLowerCase() !== process.env.CONTRACT_ADDRESS.toLowerCase()) return false;
    const e = iface.parseLog(log);
    return e && e.args.doctor.toLowerCase() === wallet.toLowerCase() && e.args.active === active;
  });
  if (!found) throw fail(400, 'Giao dịch blockchain không hợp lệ');
}

router.get('/users', async (req, res) => ok(res, await query(`SELECT UserId id, FullName fullName, Email email,
  Role role, Status status, WalletAddress wallet FROM Users ORDER BY CreatedAt DESC`)));

router.patch('/users/:id', async (req, res) => {
  const { status, txHash } = req.body;
  if (!['active', 'locked'].includes(status)) throw fail(400, 'Trạng thái không hợp lệ');
  const [u] = await query('SELECT UserId,Role,WalletAddress FROM Users WHERE UserId=@id', { id: Number(req.params.id) || 0 });
  if (!u || u.Role === 'admin') throw fail(400, 'Không thể đổi tài khoản này');
  if (u.Role === 'doctor') {
    if (!u.WalletAddress && status === 'active') throw fail(400, 'Bác sĩ chưa liên kết ví');
    if (u.WalletAddress) await checkTx(txHash, u.WalletAddress, status === 'active');
  }
  await query('UPDATE Users SET Status=@status WHERE UserId=@id', { status, id: u.UserId });
  if (status === 'locked') getIo()?.in(`user:${u.UserId}`).disconnectSockets();
  ok(res, null, 'Đã cập nhật');
});

router.get('/stats', async (req, res) => {
  const [s] = await query(`SELECT
    (SELECT COUNT(*) FROM Users WHERE Role='patient') patients,
    (SELECT COUNT(*) FROM Users WHERE Role='doctor') doctors,
    (SELECT COUNT(*) FROM Users WHERE Status='pending') pending,
    (SELECT COUNT(*) FROM MedicalRecords WHERE TxStatus='confirmed') records,
    (SELECT COUNT(*) FROM AccessLogs WHERE IsAllowed=1) allowed,
    (SELECT COUNT(*) FROM AccessLogs WHERE IsAllowed=0) denied`);
  ok(res, s);
});
module.exports = router;
