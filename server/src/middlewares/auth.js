const jwt = require('jsonwebtoken');
const { query } = require('../config/db');
const { fail } = require('../utils/http');

async function userFromToken(token) {
  let id;
  try { ({ id } = jwt.verify(token, process.env.JWT_SECRET)); }
  catch { throw fail(401, 'Phiên đăng nhập không hợp lệ'); }
  const [u] = await query(`SELECT UserId id, FullName fullName, Email email, Role role, Status status,
    Phone phone, CONVERT(char(10), DateOfBirth, 23) dateOfBirth, WalletAddress wallet
    FROM Users WHERE UserId=@id`, { id });
  if (!u || u.status === 'locked') throw fail(401, 'Tài khoản không khả dụng');
  return u;
}
async function requireAuth(req, res, next) {
  req.user = await userFromToken((req.headers.authorization || '').replace('Bearer ', ''));
  next();
}
const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role) || req.user.status !== 'active') throw fail(403, 'Không có quyền');
  next();
};
module.exports = { requireAuth, requireRole, userFromToken };
