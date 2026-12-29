const { query } = require('../config/db');
const chain = require('../utils/chain');

/**
 * Người dùng có được xem hồ sơ của bệnh nhân không. C gọi hàm này trước khi trả hồ sơ.
 * Quyền lấy từ contract. Riêng khẩn cấp phải có thêm dòng EmergencyAccess còn hạn,
 * để bác sĩ gọi thẳng contract mà không khai báo với server thì vẫn bị chặn.
 * @returns {{ allowed: boolean, emergency: boolean }}
 */
async function checkAccess(user, patientId) {
  if (user.status !== 'active') return { allowed: false, emergency: false };
  if (user.role === 'patient') return { allowed: user.id === patientId, emergency: false };
  if (user.role !== 'doctor' || !user.wallet) return { allowed: false, emergency: false };

  const [p] = await query(`SELECT WalletAddress wallet,
    (SELECT MAX(ExpiresAt) FROM EmergencyAccess WHERE PatientId=@patientId AND DoctorId=@doctorId) emergencyUntil
    FROM Users WHERE UserId=@patientId AND Role='patient'`, { patientId, doctorId: user.id });
  if (!p?.wallet) return { allowed: false, emergency: false };
  if (await chain.hasAccess(p.wallet, user.wallet)) return { allowed: true, emergency: false };
  const emergency = p.emergencyUntil > new Date() && await chain.hasEmergency(p.wallet, user.wallet);
  return { allowed: emergency, emergency };
}
module.exports = { checkAccess };
