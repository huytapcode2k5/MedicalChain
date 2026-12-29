const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { ethers } = require('ethers');
const { z } = require('zod');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/http');
const { requireAuth } = require('../middlewares/auth');

router.put('/users/me', requireAuth, async (req, res) => {
  const b = z.object({ fullName: z.string().trim().min(2).max(100), phone: z.string().max(20).nullish(),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).nullish() }).parse(req.body);
  await query('UPDATE Users SET FullName=@n,Phone=@p,DateOfBirth=@d WHERE UserId=@id',
    { n: b.fullName, p: b.phone || null, d: b.dateOfBirth || null, id: req.user.id });
  ok(res, null, 'Đã lưu');
});

router.put('/users/me/password', requireAuth, async (req, res) => {
  const next = z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(72).parse(req.body.newPassword);
  const [u] = await query('SELECT PasswordHash FROM Users WHERE UserId=@id', { id: req.user.id });
  if (!(await bcrypt.compare(String(req.body.oldPassword), u.PasswordHash))) throw fail(400, 'Mật khẩu cũ không đúng');
  await query('UPDATE Users SET PasswordHash=@h WHERE UserId=@id', { h: await bcrypt.hash(next, 10), id: req.user.id });
  ok(res, null, 'Đã đổi mật khẩu');
});

const message = (id, nonce) => `Liên kết ví với MedicalChain\nTài khoản: ${id}\nMã: ${nonce}`;

router.post('/wallet/nonce', requireAuth, async (req, res) => {
  const nonce = crypto.randomBytes(16).toString('hex');
  await query('UPDATE Users SET WalletNonce=@nonce WHERE UserId=@id', { nonce, id: req.user.id });
  ok(res, { message: message(req.user.id, nonce) });
});

router.post('/wallet/verify', requireAuth, async (req, res) => {
  if (req.user.wallet) throw fail(409, 'Tài khoản đã liên kết ví');
  const [u] = await query('SELECT WalletNonce FROM Users WHERE UserId=@id', { id: req.user.id });
  if (!u.WalletNonce) throw fail(400, 'Hãy lấy mã mới');
  let signer;
  try { signer = ethers.verifyMessage(message(req.user.id, u.WalletNonce), req.body.signature); }
  catch { throw fail(400, 'Chữ ký không hợp lệ'); }
  if (signer.toLowerCase() !== String(req.body.address).toLowerCase()) throw fail(400, 'Chữ ký không khớp ví');
  await query('UPDATE Users SET WalletAddress=@w,WalletNonce=NULL WHERE UserId=@id', { w: signer, id: req.user.id });
  ok(res, null, 'Đã liên kết ví');
});
module.exports = router;
