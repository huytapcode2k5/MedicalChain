const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { z } = require('zod');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/http');
const { requireAuth } = require('../middlewares/auth');

const password = z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(72);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

router.post('/register', async (req, res) => {
  const b = z.object({ fullName: z.string().trim().min(2).max(100), email: z.string().email().max(150),
    password, role: z.enum(['patient', 'doctor']) }).parse(req.body);
  await query(`INSERT Users(FullName,Email,PasswordHash,Role,Status) VALUES(@fullName,@email,@hash,@role,@status)`,
    { fullName: b.fullName, email: b.email.toLowerCase(), role: b.role,
      hash: await bcrypt.hash(b.password, 10), status: b.role === 'doctor' ? 'pending' : 'active' });
  ok(res, null, b.role === 'doctor' ? 'Đã đăng ký, chờ quản trị duyệt' : 'Đăng ký thành công');
});

router.post('/login', async (req, res) => {
  const [u] = await query(`SELECT UserId id, FullName fullName, Email email, PasswordHash, Role role, Status status,
    Phone phone, CONVERT(char(10), DateOfBirth, 23) dateOfBirth, WalletAddress wallet
    FROM Users WHERE Email=@email`,
    { email: String(req.body.email || '').toLowerCase() });
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.PasswordHash)))
    throw fail(401, 'Sai email hoặc mật khẩu');
  if (u.status === 'locked') throw fail(403, 'Tài khoản đã bị khóa');
  const { PasswordHash, ...user } = u;
  const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES || '1d' });
  ok(res, { token, user });
});

router.get('/me', requireAuth, (req, res) => ok(res, req.user));

router.post('/forgot-password', async (req, res) => {
  const email = String(req.body.email || '').toLowerCase();
  const [u] = await query('SELECT UserId FROM Users WHERE Email=@email', { email });
  if (u) {
    const token = crypto.randomBytes(32).toString('hex');
    await query(`INSERT PasswordResets(UserId,TokenHash,ExpiresAt)
      VALUES(@id,@hash,DATEADD(MINUTE,30,SYSUTCDATETIME()))`, { id: u.UserId, hash: sha(token) });
    const link = `${process.env.CLIENT_URL}/reset?token=${token}`;
    if (!process.env.SMTP_URL) console.log('[DEV] Link đặt lại:', link);
    else nodemailer.createTransport(process.env.SMTP_URL)
      .sendMail({ from: 'no-reply@med.vn', to: email, subject: 'Đặt lại mật khẩu', text: link })
      .catch(console.error);
  }
  ok(res, null, 'Nếu email tồn tại, link đặt lại đã được gửi');
});

router.post('/reset-password', async (req, res) => {
  const hash = await bcrypt.hash(password.parse(req.body.password), 10);
  const [r] = await query(`UPDATE PasswordResets SET UsedAt=SYSUTCDATETIME() OUTPUT inserted.UserId
    WHERE TokenHash=@t AND UsedAt IS NULL AND ExpiresAt>SYSUTCDATETIME()`, { t: sha(String(req.body.token)) });
  if (!r) throw fail(400, 'Link không hợp lệ hoặc đã hết hạn');
  await query('UPDATE Users SET PasswordHash=@hash WHERE UserId=@id', { hash, id: r.UserId });
  ok(res, null, 'Đã đổi mật khẩu');
});
module.exports = router;
