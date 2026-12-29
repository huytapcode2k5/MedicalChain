const crypto = require('crypto');
// Mã QR: MC-<id>-<chữ ký>. Có chữ ký nên không thể đổi số id để dò bệnh nhân khác.
const sign = (id) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`qr:${id}`).digest('hex').slice(0, 32);
const encode = (id) => `MC-${id}-${sign(id)}`;
function decode(code) {
  const m = /^MC-(\d{1,9})-([0-9a-f]{32})$/.exec(String(code).trim());
  if (!m || !crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(sign(Number(m[1]))))) return null;
  return Number(m[1]);
}
module.exports = { encode, decode };
