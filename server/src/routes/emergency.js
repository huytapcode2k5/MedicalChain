const router = require('express').Router();
const { ethers } = require('ethers');
const { z } = require('zod');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/http');
const chain = require('../utils/chain');
const { notify } = require('../services/notify');
const { requireAuth, requireRole } = require('../middlewares/auth');

router.use(requireAuth, requireRole('patient', 'doctor'));

router.get('/', async (req, res) => {
  const mine = req.user.role === 'patient' ? 'PatientId' : 'DoctorId';
  ok(res, await query(`SELECT TOP 100 e.EmergencyId id, e.PatientId patientId, p.FullName patientName, d.FullName doctorName,
      e.Reason reason, e.TxHash txHash, e.CreatedAt createdAt, e.ExpiresAt expiresAt
    FROM EmergencyAccess e JOIN Users p ON p.UserId=e.PatientId JOIN Users d ON d.UserId=e.DoctorId
    WHERE e.${mine}=@id ORDER BY e.EmergencyId DESC`, { id: req.user.id }));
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
