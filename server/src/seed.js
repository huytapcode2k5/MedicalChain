const bcrypt = require('bcryptjs');
const { query } = require('./config/db');
(async () => {
  const hash = await bcrypt.hash('Demo@123', 10);
  for (const [name, email, role, status] of [
    ['Quản trị', 'admin@med.vn', 'admin', 'active'],
    ['BS. An', 'bs.an@med.vn', 'doctor', 'pending'],
    ['BS. Bình', 'bs.binh@med.vn', 'doctor', 'pending'],
    ['Nguyễn Lan', 'bn.lan@med.vn', 'patient', 'active'],
  ]) await query(`IF NOT EXISTS (SELECT 1 FROM Users WHERE Email=@email)
      INSERT Users(FullName,Email,PasswordHash,Role,Status) VALUES(@name,@email,@hash,@role,@status)`,
    { name, email, hash, role, status });
  console.log('Seed xong');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
