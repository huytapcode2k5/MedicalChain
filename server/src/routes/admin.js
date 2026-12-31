const router = require('express').Router();
const { query } = require('../config/db');
const { ok, fail } = require('../utils/http');
const chain = require('../utils/chain');
const { requireAuth, requireRole } = require('../middlewares/auth');
const { getIo } = require('../sockets/notification.socket');

router.use(requireAuth, requireRole('admin'));

router.get('/users', async (req, res) => ok(res, await query(`SELECT UserId id, FullName fullName, Email email,
  Role role, Status status, WalletAddress wallet FROM Users ORDER BY CreatedAt DESC`)));

router.patch('/users/:id', async (req, res) => {
  const { status, txHash } = req.body;
  if (!['active', 'locked'].includes(status)) throw fail(400, 'Trạng thái không hợp lệ');
  const [u] = await query('SELECT UserId,Role,WalletAddress FROM Users WHERE UserId=@id', { id: Number(req.params.id) || 0 });
  if (!u || u.Role === 'admin') throw fail(400, 'Không thể đổi tài khoản này');
  if (u.Role === 'doctor') {
    if (!u.WalletAddress && status === 'active') throw fail(400, 'Bác sĩ chưa liên kết ví');
    if (u.WalletAddress && process.env.SKIP_CHAIN !== 'true') {
      await chain.verifyEvent(txHash, 'DoctorStatusChanged', req.user.wallet, {
        doctor: u.WalletAddress,
        active: status === 'active',
      });
    }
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

router.get('/chain-events', async (req, res) => {
  if (process.env.SKIP_CHAIN === 'true') {
    return ok(res, {
      skipped: true,
      contractAddress: process.env.CONTRACT_ADDRESS || '',
      adminAddress: '',
      chainId: Number(process.env.CHAIN_ID) || 31337,
      blockNumber: 0,
      events: [],
    });
  }
  const [data, users] = await Promise.all([
    chain.getChainEvents(),
    query('SELECT UserId id, FullName fullName, Email email, Role role, WalletAddress wallet FROM Users WHERE WalletAddress IS NOT NULL'),
  ]);
  const byWallet = {};
  for (const u of users) {
    byWallet[u.wallet.toLowerCase()] = { id: u.id, fullName: u.fullName, email: u.email, role: u.role };
  }
  const events = data.events.map((ev) => ({
    ...ev,
    fromUser: ev.from ? byWallet[ev.from.toLowerCase()] || null : null,
    doctorUser: ev.args.doctor ? byWallet[ev.args.doctor.toLowerCase()] || null : null,
    patientUser: ev.args.patient ? byWallet[ev.args.patient.toLowerCase()] || null : null,
  }));
  ok(res, { ...data, events });
});
module.exports = router;
