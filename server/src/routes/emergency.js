const router = require('express').Router();
const { ethers } = require('ethers');
const { z } = require('zod');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/http');
const chain = require('../utils/chain');
const { notify } = require('../services/notify');
const { requireAuth, requireRole } = require('../middlewares/auth');

router.use(requireAuth, requireRole('patient', 'doctor', 'admin'));

router.get('/', async (req, res) => {
  const filter = req.user.role === 'admin'
    ? ''
    : req.user.role === 'patient'
      ? 'WHERE e.PatientId=@id'
      : 'WHERE e.DoctorId=@id';
  ok(res, await query(`SELECT TOP 100 e.EmergencyId id, e.PatientId patientId, e.DoctorId doctorId,
      p.FullName patientName, p.Email patientEmail, d.FullName doctorName, d.Email doctorEmail,
      e.Reason reason, e.ReasonSalt reasonSalt, e.TxHash txHash, e.CreatedAt createdAt, e.ExpiresAt expiresAt
    FROM EmergencyAccess e
    JOIN Users p ON p.UserId=e.PatientId
    JOIN Users d ON d.UserId=e.DoctorId
    ${filter}
    ORDER BY e.EmergencyId DESC`, { id: req.user.id }));
});

router.get('/:id/verify', async (req, res) => {
  const id = Number(req.params.id) || 0;
  const [e] = await query(`SELECT e.EmergencyId id, e.PatientId patientId, e.DoctorId doctorId,
      e.Reason reason, e.ReasonSalt reasonSalt, e.TxHash txHash,
      p.WalletAddress patientWallet, d.WalletAddress doctorWallet
    FROM EmergencyAccess e
    JOIN Users p ON p.UserId=e.PatientId
    JOIN Users d ON d.UserId=e.DoctorId
    WHERE e.EmergencyId=@id`, { id });
  if (!e) throw fail(404, 'Không tìm thấy bản ghi truy cập khẩn cấp');
  if (req.user.role === 'patient' && e.patientId !== req.user.id) throw fail(403, 'Không có quyền');
  if (req.user.role === 'doctor' && e.doctorId !== req.user.id) throw fail(403, 'Không có quyền');
  if (!e.reasonSalt) throw fail(409, 'Bản ghi không có ReasonSalt để đối chiếu');
  if (!e.txHash) throw fail(409, 'Bản ghi chưa có mã giao dịch blockchain');
  if (process.env.SKIP_CHAIN === 'true') throw fail(409, 'Hệ thống đang tắt kết nối blockchain (SKIP_CHAIN=true)');

  const computedHash = ethers.solidityPackedKeccak256(['bytes32', 'string'], [e.reasonSalt, e.reason]);
  const event = await chain.getEventByTx(e.txHash, 'EmergencyAccessed');
  const chainHash = String(event.args.reasonHash);
  const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
  const hashMatches = same(computedHash, chainHash);
  const doctorMatches = same(event.args.doctor, e.doctorWallet) && same(event.from, e.doctorWallet);
  const patientMatches = same(event.args.patient, e.patientWallet);
  const valid = event.status === 1 && hashMatches && doctorMatches && patientMatches;

  ok(res, {
    valid,
    computedHash,
    chainHash,
    salt: e.reasonSalt,
    txHash: e.txHash,
    blockNumber: event.blockNumber,
    hashMatches,
    doctorMatches,
    patientMatches,
  }, valid
    ? 'Lý do khẩn cấp toàn vẹn, khớp chính xác với mã băm trên blockchain'
    : 'Cảnh báo: lý do trong database không khớp với giao dịch trên blockchain');
});

router.post('/', requireRole('doctor'), async (req, res) => {
  const b = z.object({ patientId: z.number().int().positive(), txHash: z.string(),
    reason: z.string().trim().min(10, 'Lý do tối thiểu 10 ký tự').max(500),
    salt: z.string().regex(/^0x[0-9a-f]{64}$/, 'Salt không hợp lệ') }).parse(req.body);
  const [p] = await query("SELECT UserId id, WalletAddress wallet FROM Users WHERE UserId=@id AND Role='patient'", { id: b.patientId });
  if (!p?.wallet) throw fail(404, 'Không tìm thấy bệnh nhân');
  // Lý do gửi lên phải đúng là lý do đã băm và ký trên chuỗi
  const reasonHash = ethers.solidityPackedKeccak256(['bytes32', 'string'], [b.salt, b.reason]);
  const event = await chain.verifyEvent(b.txHash, 'EmergencyAccessed', req.user.wallet,
    { patient: p.wallet, doctor: req.user.wallet, reasonHash });
  try {
    await query(`INSERT EmergencyAccess(PatientId,DoctorId,Reason,ReasonSalt,TxHash,ExpiresAt) VALUES(@p,@d,@r,@s,@tx,@exp)`,
      { p: p.id, d: req.user.id, r: b.reason, s: b.salt, tx: b.txHash, exp: new Date(Number(event.expiresAt) * 1000) });
  } catch (e) {
    if ([2601, 2627].includes(e.number)) return ok(res, null, 'Đã ghi nhận trước đó'); // gửi lại cùng giao dịch
    throw e;
  }
  await notify(p.id, 'emergency', `Bác sĩ ${req.user.fullName} đã truy cập khẩn cấp hồ sơ của bạn. Lý do: ${b.reason}`.slice(0, 500));
  ok(res, null, 'Đã mở quyền khẩn cấp trong 2 giờ');
});
module.exports = router;
