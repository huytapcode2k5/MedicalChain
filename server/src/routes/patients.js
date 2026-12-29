const router = require('express').Router();
const { query } = require('../config/db');
const { ok, fail } = require('../utils/http');
const qr = require('../utils/qr');
const { requireAuth, requireRole } = require('../middlewares/auth');
const { checkAccess } = require('../services/access');

router.get('/doctors', requireAuth, requireRole('patient'), async (req, res) => ok(res, await query(
  `SELECT UserId id, FullName fullName, Email email, WalletAddress wallet FROM Users
   WHERE Role='doctor' AND Status='active' AND WalletAddress IS NOT NULL ORDER BY FullName`)));

router.get('/patients/me/qr', requireAuth, requireRole('patient'), (req, res) => ok(res, { code: qr.encode(req.user.id) }));

// Tìm đúng một bệnh nhân: ?email= (khớp hoàn toàn) hoặc ?code= (từ mã QR)
router.get('/patients/search', requireAuth, requireRole('doctor'), async (req, res) => {
  const id = req.query.code ? qr.decode(req.query.code) : null;
  if (req.query.code && !id) throw fail(400, 'Mã QR không hợp lệ');
  const [p] = await query(`SELECT UserId id, FullName fullName, Email email, WalletAddress wallet,
      (SELECT COUNT(*) FROM AccessRequests r WHERE r.PatientId=u.UserId AND r.DoctorId=@doctorId AND r.Status='pending') pending
    FROM Users u WHERE Role='patient' AND Status='active' AND ${id ? 'UserId=@key' : 'Email=@key'}`,
  { doctorId: req.user.id, key: id || String(req.query.email || '').trim().toLowerCase() });
  if (!p) throw fail(404, 'Không tìm thấy bệnh nhân');
  ok(res, { ...p, pending: p.pending > 0, ...(await checkAccess(req.user, p.id)) });
});
module.exports = router;
