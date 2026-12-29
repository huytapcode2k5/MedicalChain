const router = require('express').Router();
const { z } = require('zod');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/http');
const chain = require('../utils/chain');
const { notify } = require('../services/notify');
const { requireAuth, requireRole } = require('../middlewares/auth');

router.use(requireAuth, requireRole('patient', 'doctor'));
const patientOnly = requireRole('patient');
const doctorOnly = requireRole('doctor');
const grantBody = z.object({ doctorId: z.number().int().positive(), txHash: z.string() });

async function findDoctor(id) {
  const [d] = await query(`SELECT UserId id, FullName fullName, WalletAddress wallet FROM Users
    WHERE UserId=@id AND Role='doctor'`, { id });
  if (!d?.wallet) throw fail(404, 'Không tìm thấy bác sĩ');
  return d;
}

// Lưu quyền sau khi đối chiếu giao dịch; đồng thời duyệt yêu cầu đang chờ của bác sĩ đó
async function saveGrant(patient, doctorId, txHash) {
  const doctor = await findDoctor(doctorId);
  const event = await chain.verifyEvent(txHash, 'AccessGranted', patient.wallet, { patient: patient.wallet, doctor: doctor.wallet });
  // Chặn gửi lại giao dịch cũ: trạng thái hiện tại trên chuỗi phải đúng như sự kiện
  const now = await chain.getGrant(patient.wallet, doctor.wallet);
  const expiresAt = Number(event.expiresAt);
  if (!now.active || now.expiresAt !== expiresAt) throw fail(409, 'Quyền trên blockchain đã thay đổi sau giao dịch này');
  const [before] = await query(`SELECT GrantTxHash tx FROM AccessGrants
    WHERE PatientId=@p AND DoctorId=@d AND RevokedAt IS NULL`, { p: patient.id, d: doctorId });
  await query(`UPDATE AccessGrants SET ExpiresAt=@exp, GrantTxHash=@tx, GrantedAt=SYSUTCDATETIME()
      WHERE PatientId=@p AND DoctorId=@d AND RevokedAt IS NULL;
    IF @@ROWCOUNT=0 INSERT AccessGrants(PatientId,DoctorId,ExpiresAt,GrantTxHash) VALUES(@p,@d,@exp,@tx);
    UPDATE AccessRequests SET Status='approved', RespondedAt=SYSUTCDATETIME()
      WHERE PatientId=@p AND DoctorId=@d AND Status='pending';`,
  { p: patient.id, d: doctorId, exp: expiresAt ? new Date(expiresAt * 1000) : null, tx: txHash });
  if (before?.tx !== txHash) await notify(doctorId, 'grant', `Bệnh nhân ${patient.fullName} đã cấp quyền xem hồ sơ cho bạn`);
}

router.get('/grants', async (req, res) => {
  const mine = req.user.role === 'patient' ? 'PatientId' : 'DoctorId';
  const rows = await query(`SELECT TOP 100 g.GrantId id, g.PatientId patientId, g.DoctorId doctorId,
      p.FullName patientName, p.Email patientEmail, d.FullName doctorName, d.Email doctorEmail,
      p.WalletAddress patientWallet, d.WalletAddress doctorWallet,
      g.ExpiresAt expiresAt, g.GrantedAt grantedAt, g.RevokedAt revokedAt, g.GrantTxHash grantTxHash, g.RevokeTxHash revokeTxHash
    FROM AccessGrants g JOIN Users p ON p.UserId=g.PatientId JOIN Users d ON d.UserId=g.DoctorId
    WHERE g.${mine}=@id ORDER BY g.GrantId DESC`, { id: req.user.id });
  // Quyền còn hiệu lực hay không là do contract trả lời, database chỉ để hiển thị
  ok(res, await Promise.all(rows.map(async (g) => ({
    ...g, active: !g.revokedAt && await chain.hasAccess(g.patientWallet, g.doctorWallet),
  }))));
});

router.post('/grants', patientOnly, async (req, res) => {
  const b = grantBody.parse(req.body);
  await saveGrant(req.user, b.doctorId, b.txHash);
  ok(res, null, 'Đã cấp quyền');
});

router.post('/revoke', patientOnly, async (req, res) => {
  const b = grantBody.parse(req.body);
  const doctor = await findDoctor(b.doctorId);
  await chain.verifyEvent(b.txHash, 'AccessRevoked', req.user.wallet, { patient: req.user.wallet, doctor: doctor.wallet });
  if ((await chain.getGrant(req.user.wallet, doctor.wallet)).active) throw fail(409, 'Quyền đã được cấp lại sau giao dịch này');
  const changed = await query(`UPDATE AccessGrants SET RevokedAt=SYSUTCDATETIME(), RevokeTxHash=@tx OUTPUT inserted.GrantId
    WHERE PatientId=@p AND DoctorId=@d AND RevokedAt IS NULL`, { p: req.user.id, d: b.doctorId, tx: b.txHash });
  if (changed.length) await notify(b.doctorId, 'revoke', `Bệnh nhân ${req.user.fullName} đã thu hồi quyền xem hồ sơ`);
  ok(res, null, 'Đã thu hồi quyền');
});

router.get('/requests', async (req, res) => {
  const mine = req.user.role === 'patient' ? 'PatientId' : 'DoctorId';
  ok(res, await query(`SELECT TOP 100 r.RequestId id, r.PatientId patientId, r.DoctorId doctorId, r.Reason reason, r.Status status,
      r.CreatedAt createdAt, r.RespondedAt respondedAt, p.FullName patientName, d.FullName doctorName, d.Email doctorEmail,
      d.WalletAddress doctorWallet
    FROM AccessRequests r JOIN Users p ON p.UserId=r.PatientId JOIN Users d ON d.UserId=r.DoctorId
    WHERE r.${mine}=@id ORDER BY r.RequestId DESC`, { id: req.user.id }));
});

router.post('/requests', doctorOnly, async (req, res) => {
  const b = z.object({ patientId: z.number().int().positive(),
    reason: z.string().trim().min(5, 'Lý do tối thiểu 5 ký tự').max(500) }).parse(req.body);
  if (!req.user.wallet) throw fail(400, 'Bạn chưa liên kết ví');
  const [p] = await query(`SELECT UserId id, WalletAddress wallet FROM Users
    WHERE UserId=@id AND Role='patient' AND Status='active'`, { id: b.patientId });
  if (!p) throw fail(404, 'Không tìm thấy bệnh nhân');
  if (await chain.hasAccess(p.wallet, req.user.wallet)) throw fail(409, 'Bạn đang có quyền với bệnh nhân này');
  try {
    await query('INSERT AccessRequests(PatientId,DoctorId,Reason) VALUES(@p,@d,@r)', { p: p.id, d: req.user.id, r: b.reason });
  } catch (e) {
    if ([2601, 2627].includes(e.number)) throw fail(409, 'Bạn đã gửi yêu cầu, đang chờ bệnh nhân duyệt');
    throw e;
  }
  await notify(p.id, 'request', `Bác sĩ ${req.user.fullName} xin quyền xem hồ sơ của bạn`);
  ok(res, null, 'Đã gửi yêu cầu');
});

// approved: kèm txHash của grantAccess. rejected: không cần giao dịch
router.patch('/requests/:id', patientOnly, async (req, res) => {
  const b = z.object({ status: z.enum(['approved', 'rejected']), txHash: z.string().optional() }).parse(req.body);
  const [r] = await query('SELECT DoctorId doctorId, Status status FROM AccessRequests WHERE RequestId=@id AND PatientId=@p',
    { id: Number(req.params.id) || 0, p: req.user.id });
  if (!r) throw fail(404, 'Không tìm thấy yêu cầu');
  if (r.status !== 'pending') throw fail(409, 'Yêu cầu này đã được xử lý');
  if (b.status === 'approved') {
    await saveGrant(req.user, r.doctorId, b.txHash);
    return ok(res, null, 'Đã duyệt yêu cầu');
  }
  const done = await query(`UPDATE AccessRequests SET Status='rejected', RespondedAt=SYSUTCDATETIME() OUTPUT inserted.RequestId
    WHERE RequestId=@id AND Status='pending'`, { id: Number(req.params.id) });
  if (!done.length) throw fail(409, 'Yêu cầu này đã được xử lý');
  await notify(r.doctorId, 'request', `Bệnh nhân ${req.user.fullName} đã từ chối yêu cầu của bạn`);
  ok(res, null, 'Đã từ chối');
});
module.exports = router;
