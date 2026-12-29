# MedicalChain
1. Database: chạy `database/medical_records.sql`, rồi các file trong `database/migrations/` bằng SSMS (bật SQL Server Authentication và TCP/IP).
2. contracts: `npm install`, `npm run node` (giữ cửa sổ này mở). Cửa sổ khác: `npm run deploy`.
3. server: copy .env.example thành .env, `npm install`, `npm run seed`, `npm run dev`
4. client: copy .env.example thành .env, `npm install`, `npm run dev` → http://localhost:5173

Địa chỉ contract trong .env.example đúng khi deploy là giao dịch đầu tiên trên mạng Hardhat mới khởi động. Nếu khác, chép địa chỉ mà `npm run deploy` in ra.
Khởi động lại mạng Hardhat thì phải deploy lại, admin duyệt lại bác sĩ và bệnh nhân cấp lại quyền.

Tài khoản demo (mật khẩu Demo@123): admin@med.vn, bs.an@med.vn, bs.binh@med.vn, bn.lan@med.vn.
Ví: nhập các ví thử mà `npm run node` in ra vào MetaMask. **Admin phải dùng ví số 0** (ví deploy contract).
Bác sĩ seed ở trạng thái chờ: đăng nhập, liên kết ví, rồi admin duyệt.

## Cho B, C
- Thêm route ở routes/index.js, dùng requireAuth/requireRole và notify(userId, type, message).
- C: trước khi trả hồ sơ, gọi `checkAccess(req.user, patientId)` trong `server/src/services/access.js` → `{ allowed, emergency }`.
- C: xác nhận addRecord bằng `verifyEvent(txHash, 'RecordAdded', req.user.wallet, { recordId, patient, fileHash })` trong `server/src/utils/chain.js`. `fileHash` là SHA-256 có `0x` ở đầu.
- C: ở client dùng `useTx()` trong `client/src/hooks/useContract.js`, hiển thị bằng `<TxStatus />`.
- Test contract: `cd contracts && npm test`.
