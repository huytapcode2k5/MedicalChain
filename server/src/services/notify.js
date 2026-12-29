const { query } = require('../config/db');
const { getIo } = require('../sockets/notification.socket');
// type: request | grant | revoke | access | emergency
async function notify(userId, type, message) {
  const [n] = await query(`INSERT Notifications(UserId,Type,Message)
    OUTPUT inserted.NotificationId id, inserted.Message message, inserted.IsRead isRead, inserted.CreatedAt createdAt
    VALUES(@userId,@type,@message)`, { userId, type, message });
  getIo()?.to(`user:${userId}`).emit('notification:new', n);
  return n;
}
module.exports = { notify };
