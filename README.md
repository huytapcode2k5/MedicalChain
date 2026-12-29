# MedicalChain – phần người B
1. Chạy database/medical_records.sql trong SSMS (bật SQL Server Authentication và TCP/IP).
2. server: copy .env.example thành .env, `npm install`, `npm run seed`, `npm run dev`
3. client: copy .env.example thành .env, `npm install`, `npm run dev` → http://localhost:5173

Tài khoản demo (mật khẩu Demo@123): admin@med.vn, bs.an@med.vn, bn.lan@med.vn.
Bác sĩ seed ở trạng thái chờ: đăng nhập, liên kết ví, rồi admin duyệt.
Chưa có contract của A: giữ SKIP_CHAIN=true và VITE_SKIP_CHAIN=true.
Cần A: `setDoctor(address,bool)` và `event DoctorStatusChanged(address indexed doctor, bool active)`.
A, C: thêm route ở routes/index.js, dùng requireAuth/requireRole và notify(userId, type, message).
