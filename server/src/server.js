require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { initSocket } = require('./sockets/notification.socket');

if (!process.env.JWT_SECRET) throw new Error('Thiếu JWT_SECRET trong .env');
const app = express();
app.use(cors({ origin: process.env.CLIENT_URL }), express.json());
app.use('/api', require('./routes'));
app.use((err, req, res, next) => {
  let status = err.status || 500, message = err.message;
  if (err.name === 'ZodError') { status = 400; message = err.issues[0].message; }
  else if (err.name === 'MulterError') {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Tệp tải lên tối đa 20 MB' : 'Thông tin tệp tải lên không hợp lệ';
  }
  else if ([2601, 2627].includes(err.number)) { status = 409; message = 'Email hoặc ví đã được dùng'; }
  else if (status === 500) { console.error(err); message = 'Lỗi máy chủ'; }
  res.status(status).json({ success: false, data: null, message });
});
const server = http.createServer(app);
initSocket(server);
server.listen(process.env.PORT || 4000, () => console.log('API chạy ở cổng', process.env.PORT || 4000));
