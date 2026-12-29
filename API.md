Phản hồi: { success, data, message }. Header: Authorization: Bearer <token>
POST /api/auth/register {fullName,email,password,role: patient|doctor}
POST /api/auth/login {email,password} → {token,user}
GET  /api/auth/me
POST /api/auth/forgot-password {email} | /reset-password {token,password}
PUT  /api/users/me {fullName,phone,dateOfBirth} | /me/password {oldPassword,newPassword}
POST /api/wallet/nonce → {message} | /verify {address,signature}
GET  /api/admin/users | PATCH /api/admin/users/:id {status: active|locked, txHash}
GET  /api/admin/stats
GET  /api/notifications | PATCH /api/notifications/:id/read
Socket: auth {token}, sự kiện notification:new

## Người A: quyền truy cập
GET  /api/doctors (bệnh nhân) → bác sĩ đã duyệt và có ví
GET  /api/patients/me/qr (bệnh nhân) → {code}
GET  /api/patients/search?email= hoặc ?code= (bác sĩ) → {id,fullName,email,wallet,pending,allowed,emergency}
GET  /api/access/grants → danh sách của mình, `active` đọc từ contract
POST /api/access/grants {doctorId,txHash} | /api/access/revoke {doctorId,txHash} (bệnh nhân)
GET  /api/access/requests | POST {patientId,reason} (bác sĩ)
PATCH /api/access/requests/:id {status: approved|rejected, txHash khi approved} (bệnh nhân)
GET  /api/emergency | POST {patientId,reason,salt,txHash} (bác sĩ); reasonHash = keccak256(bytes32 salt, string reason)
