const { z } = require('zod');
const router = require('express').Router();
const { query } = require('../config/db');
const { requireAuth, requireRole } = require('../middlewares/auth');
const { ok } = require('../utils/http');

router.get('/logs', requireAuth, requireRole('patient', 'doctor'), async (req, res) => {
  const filters = z.object({
    patientId: z.coerce.number().int().positive().optional(),
    recordId: z.coerce.number().int().positive().optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }).parse(req.query);
  const rows = await query(`SELECT TOP 300 l.LogId id, l.UserId userId, l.RecordId recordId,
      l.Action action, l.IsAllowed isAllowed, l.IsEmergency isEmergency, l.CreatedAt createdAt,
      r.Title title, r.PatientId patientId, p.FullName patientName, u.FullName userName
    FROM AccessLogs l JOIN MedicalRecords r ON r.RecordId=l.RecordId
      JOIN Users p ON p.UserId=r.PatientId JOIN Users u ON u.UserId=l.UserId
    WHERE (@patientId IS NULL OR r.PatientId=@patientId)
      AND (@recordId IS NULL OR l.RecordId=@recordId)
      AND (@fromDate IS NULL OR l.CreatedAt >= @fromDate)
      AND (@toDate IS NULL OR l.CreatedAt < DATEADD(day,1,@toDate))
      AND ((@role='patient' AND r.PatientId=@userId) OR (@role='doctor' AND l.UserId=@userId))
    ORDER BY l.CreatedAt DESC`, {
    patientId: filters.patientId || null, recordId: filters.recordId || null,
    fromDate: filters.from || null, toDate: filters.to || null,
    role: req.user.role, userId: req.user.id,
  });
  ok(res, rows);
});

module.exports = router;
