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
