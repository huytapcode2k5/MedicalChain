const bcrypt = require('bcryptjs');
const { query } = require('./config/db');

(async () => {
  const hash = await bcrypt.hash('Demo@123', 10);
  for (const [name, email, role, status] of [
    ['Quản trị', 'admin@med.vn', 'admin', 'active'],
    ['BS. An', 'bs.an@med.vn', 'doctor', 'pending'],
    ['BS. Bình', 'bs.binh@med.vn', 'doctor', 'pending'],
    ['Nguyễn Lan', 'bn.lan@med.vn', 'patient', 'active'],
  ]) {
    await query(
      `IF NOT EXISTS (SELECT 1 FROM Users WHERE Email=@email)
        INSERT Users(FullName,Email,PasswordHash,Role,Status) VALUES(@name,@email,@hash,@role,@status)`,
      { name, email, hash, role, status }
    );
  }

  // Thông báo demo (idempotent, chạy lại không tạo bản trùng)
  const demoNotifications = [
    ['admin@med.vn', 'request', 'Bác sĩ BS. An đang chờ duyệt tài khoản', 0],
    ['admin@med.vn', 'request', 'Bác sĩ BS. Bình đang chờ duyệt tài khoản', 0],
    ['admin@med.vn', 'access', 'Hệ thống MedicalChain đã sẵn sàng hoạt động', 1],
    ['bn.lan@med.vn', 'access', 'Tài khoản đã kích hoạt. Hãy liên kết ví MetaMask để cấp quyền cho bác sĩ', 0],
  ];
  for (const [email, type, message, isRead] of demoNotifications) {
    await query(
      `DECLARE @uid INT = (SELECT UserId FROM Users WHERE Email=@email);
       IF @uid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Notifications WHERE UserId=@uid AND Message=@message)
         INSERT Notifications(UserId,Type,Message,IsRead) VALUES(@uid,@type,@message,@isRead)`,
      { email, type, message, isRead }
    );
  }

  console.log('Seed xong');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
