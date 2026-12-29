const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { z } = require('zod');
const router = require('express').Router();
const { query } = require('../config/db');
const { requireAuth, requireRole } = require('../middlewares/auth');
const upload = require('../middlewares/upload');
const { checkAccess } = require('../services/access');
const { encryptFile, decryptFile } = require('../utils/crypto');
const { fail, ok } = require('../utils/http');
const { notify } = require('../services/notify');
const chain = require('../utils/chain');

router.use('/records', requireAuth, requireRole('patient', 'doctor'));

const storageDir = path.resolve(__dirname, '../../storage');
const types = ['diagnosis', 'prescription', 'lab', 'other'];

function safeFileName(name) {
  return path.basename(String(name || 'medical-record')).replace(/[\u0000-\u001f]/g, '_').slice(0, 200);
}

function validDate(value) {
  const parsed = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value;
}

async function findRecord(id) {
  const [record] = await query(`SELECT RecordId id, PatientId patientId, DoctorId doctorId,
      RecordType recordType, Title title, VisitDate visitDate, VersionNo versionNo,
      PreviousRecordId previousRecordId, FilePath filePath, FileName fileName, FileHash fileHash,
      EncryptedKey encryptedKey, KeyIv keyIv, KeyAuthTag keyAuthTag, FileIv fileIv,
      FileAuthTag fileAuthTag, TxHash txHash, TxStatus txStatus, CreatedAt createdAt
    FROM MedicalRecords WHERE RecordId=@id`, { id });
  if (!record) throw fail(404, 'Không tìm thấy hồ sơ');
  return record;
}

async function logAccess(userId, recordId, action, allowed, emergency = false) {
  await query(`INSERT AccessLogs(UserId,RecordId,Action,IsAllowed,IsEmergency)
    VALUES(@userId,@recordId,@action,@allowed,@emergency)`,
  { userId, recordId, action, allowed, emergency });
}

async function authorize(user, record, action) {
  const access = await checkAccess(user, record.patientId);
  await logAccess(user.id, record.id, action, access.allowed, access.emergency);
  if (!access.allowed) throw fail(403, 'Bạn không có quyền truy cập hồ sơ này');
  if (record.txStatus !== 'confirmed') throw fail(409, 'Hồ sơ chưa được xác nhận trên blockchain');
  return access;
}

function publicRecord(record) {
  const {
    encryptedKey, keyIv, keyAuthTag, fileIv, fileAuthTag, filePath, ...safe
  } = record;
  return safe;
}

async function encryptedFileFor(record) {
  const filePath = path.resolve(storageDir, record.filePath);
  if (path.dirname(filePath) !== storageDir) throw fail(500, 'Đường dẫn lưu hồ sơ không hợp lệ');
  return fs.readFile(filePath);
}

async function verifiedPlaintext(record, patient) {
  const onChain = await chain.getRecord(record.id);
  const expectedHash = record.fileHash.toLowerCase();
  const chainHash = String(onChain.fileHash).toLowerCase().replace(/^0x/, '');
  if (String(onChain.patient).toLowerCase() !== patient.wallet.toLowerCase() || chainHash !== expectedHash) {
    return { valid: false, expectedHash, actualHash: null, plaintext: null };
  }

  let plaintext;
  try {
    plaintext = decryptFile(await encryptedFileFor(record), record);
  } catch (error) {
    if (error.code === 'ERR_OSSL_BAD_DECRYPT') {
      return { valid: false, expectedHash, actualHash: null, plaintext: null };
    }
    if (error.code === 'ENOENT') throw fail(409, 'Không tìm thấy tệp đã mã hóa trên máy chủ');
    throw error;
  }
  const actualHash = crypto.createHash('sha256').update(plaintext).digest('hex');
  return { valid: actualHash === expectedHash, expectedHash, actualHash, plaintext };
}

router.get('/records', async (req, res) => {
  const patientId = req.user.role === 'patient'
    ? req.user.id
    : Number(req.query.patientId);
  if (!Number.isInteger(patientId) || patientId <= 0) throw fail(400, 'Thiếu mã bệnh nhân');
  const access = await checkAccess(req.user, patientId);
  const rows = await query(`SELECT RecordId id, PatientId patientId, DoctorId doctorId,
      RecordType recordType, Title title, VisitDate visitDate, VersionNo versionNo,
      PreviousRecordId previousRecordId, FileName fileName, FileHash fileHash,
      TxHash txHash, TxStatus txStatus, CreatedAt createdAt
    FROM MedicalRecords WHERE PatientId=@patientId
      AND (TxStatus='confirmed' OR (@role='doctor' AND DoctorId=@userId))
      AND (@fromDate IS NULL OR VisitDate >= @fromDate)
      AND (@toDate IS NULL OR VisitDate <= @toDate)
      AND (@recordType IS NULL OR RecordType=@recordType)
    ORDER BY VisitDate DESC, RecordId DESC`,
  {
    patientId,
    role: req.user.role,
    userId: req.user.id,
    fromDate: req.query.from || null,
    toDate: req.query.to || null,
    recordType: types.includes(req.query.type) ? req.query.type : null,
  });
  if (!access.allowed) {
    await Promise.all(rows.map((record) => logAccess(req.user.id, record.id, 'view', false, false)));
    throw fail(403, 'Bạn không có quyền xem hồ sơ của bệnh nhân này');
  }
  ok(res, { records: rows.map(publicRecord), emergency: access.emergency });
});

router.post('/records', requireRole('doctor'), upload.single('file'), async (req, res) => {
  const body = z.object({
    patientId: z.coerce.number().int().positive(),
    recordType: z.enum(types),
    title: z.string().trim().min(2).max(200),
    visitDate: z.string().refine(validDate, 'Ngày khám không hợp lệ'),
    previousRecordId: z.union([z.literal(''), z.coerce.number().int().positive()]).optional(),
  }).parse(req.body);
  if (!req.file) throw fail(400, 'Vui lòng chọn tệp hồ sơ');
  if (!req.user.wallet) throw fail(400, 'Bạn chưa liên kết ví');

  const access = await checkAccess(req.user, body.patientId);
  if (!access.allowed || access.emergency) throw fail(403, 'Cần quyền truy cập thường để tạo hồ sơ');
  const [patient] = await query(`SELECT UserId id, WalletAddress wallet FROM Users
    WHERE UserId=@id AND Role='patient' AND Status='active'`, { id: body.patientId });
  if (!patient?.wallet) throw fail(404, 'Không tìm thấy bệnh nhân hoặc bệnh nhân chưa liên kết ví');

  const previousId = body.previousRecordId ? Number(body.previousRecordId) : null;
  let versionNo = 1;
  if (previousId) {
    const [previous] = await query(`SELECT RecordId id, PatientId patientId, VersionNo versionNo, TxStatus txStatus
      FROM MedicalRecords WHERE RecordId=@id`, { id: previousId });
    if (!previous || previous.patientId !== body.patientId || previous.txStatus !== 'confirmed') {
      throw fail(400, 'Phiên bản trước không hợp lệ');
    }
    versionNo = previous.versionNo + 1;
  }

  const encrypted = encryptFile(req.file.buffer);
  const storedName = `${crypto.randomUUID()}.enc`;
  await fs.mkdir(storageDir, { recursive: true });
  const fullPath = path.join(storageDir, storedName);
  await fs.writeFile(fullPath, encrypted.ciphertext, { flag: 'wx' });
  try {
    const [record] = await query(`INSERT MedicalRecords
      (PatientId,DoctorId,RecordType,Title,VisitDate,VersionNo,PreviousRecordId,FilePath,FileName,
       FileHash,EncryptedKey,KeyIv,KeyAuthTag,FileIv,FileAuthTag)
      OUTPUT inserted.RecordId id, inserted.FileHash fileHash
      VALUES(@patientId,@doctorId,@recordType,@title,@visitDate,@versionNo,@previousId,@filePath,@fileName,
       @fileHash,@encryptedKey,@keyIv,@keyAuthTag,@fileIv,@fileAuthTag)`,
    {
      patientId: body.patientId, doctorId: req.user.id, recordType: body.recordType, title: body.title,
      visitDate: new Date(`${body.visitDate}T00:00:00Z`), versionNo, previousId, filePath: storedName,
      fileName: safeFileName(req.file.originalname), fileHash: encrypted.fileHash,
      encryptedKey: encrypted.encryptedKey, keyIv: encrypted.keyIv, keyAuthTag: encrypted.keyAuthTag,
      fileIv: encrypted.fileIv, fileAuthTag: encrypted.fileAuthTag,
    });
    ok(res, { id: record.id, patientWallet: patient.wallet, fileHash: `0x${record.fileHash}`, previousRecordId: previousId },
      'Tệp đã mã hóa. Hãy xác nhận giao dịch ghi mã băm lên blockchain.');
  } catch (error) {
    await fs.unlink(fullPath).catch((cleanupError) => {
      if (cleanupError.code !== 'ENOENT') console.error('[records] Không xóa được tệp tạm', cleanupError);
    });
    if ([2601, 2627].includes(error.number)) throw fail(409, 'Phiên bản này đã được thay thế');
    throw error;
  }
});

router.post('/records/:id/confirm', requireRole('doctor'), async (req, res) => {
  const id = Number(req.params.id) || 0;
  const record = await findRecord(id);
  if (record.doctorId !== req.user.id) throw fail(403, 'Bạn không thể xác nhận hồ sơ của bác sĩ khác');
  const [patient] = await query('SELECT WalletAddress wallet FROM Users WHERE UserId=@id', { id: record.patientId });
  if (!patient?.wallet) throw fail(409, 'Bệnh nhân chưa liên kết ví');
  const fileHash = `0x${record.fileHash}`;
  await chain.verifyEvent(req.body.txHash, 'RecordAdded', req.user.wallet, {
    recordId: id, patient: patient.wallet, doctor: req.user.wallet,
    fileHash, previousId: record.previousRecordId || 0,
  });
  const result = await query(`UPDATE MedicalRecords SET TxHash=@tx, TxStatus='confirmed'
    OUTPUT inserted.RecordId id WHERE RecordId=@id AND DoctorId=@doctorId AND TxStatus='pending'`,
  { tx: req.body.txHash, id, doctorId: req.user.id });
  if (!result.length && record.txStatus !== 'confirmed') throw fail(409, 'Không thể cập nhật trạng thái hồ sơ');
  if (result.length) await notify(record.patientId, 'access', `Bác sĩ ${req.user.fullName} đã thêm hồ sơ y tế`);
  ok(res, null, 'Đã xác nhận hồ sơ trên blockchain');
});

router.get('/records/:id', async (req, res) => {
  const record = await findRecord(Number(req.params.id) || 0);
  await authorize(req.user, record, 'view');
  ok(res, publicRecord(record));
});

router.get('/records/:id/file', async (req, res) => {
  const record = await findRecord(Number(req.params.id) || 0);
  await authorize(req.user, record, 'download');
  const [patient] = await query('SELECT WalletAddress wallet FROM Users WHERE UserId=@id', { id: record.patientId });
  const verified = await verifiedPlaintext(record, patient);
  if (!verified.valid) throw fail(409, 'Tệp không toàn vẹn; không thể tải xuống');
  res.type('application/octet-stream');
  res.attachment(safeFileName(record.fileName));
  res.send(verified.plaintext);
});

router.get('/records/:id/verify', async (req, res) => {
  const record = await findRecord(Number(req.params.id) || 0);
  await authorize(req.user, record, 'verify');
  const [patient] = await query('SELECT WalletAddress wallet FROM Users WHERE UserId=@id', { id: record.patientId });
  const verified = await verifiedPlaintext(record, patient);
  ok(res, { valid: verified.valid, expectedHash: verified.expectedHash, actualHash: verified.actualHash },
    verified.valid ? 'Tệp toàn vẹn, mã băm khớp blockchain' : 'Tệp đã bị chỉnh sửa hoặc mã băm không khớp');
});

module.exports = router;
