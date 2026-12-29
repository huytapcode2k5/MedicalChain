const router = require('express').Router();
const { query } = require('../config/db');
const { ok } = require('../utils/http');
const { requireAuth } = require('../middlewares/auth');

router.get('/', requireAuth, async (req, res) => ok(res, await query(`SELECT TOP 30 NotificationId id,
  Message message, IsRead isRead, CreatedAt createdAt FROM Notifications
  WHERE UserId=@u ORDER BY NotificationId DESC`, { u: req.user.id })));

router.patch('/:id/read', requireAuth, async (req, res) => {
  await query('UPDATE Notifications SET IsRead=1 WHERE NotificationId=@id AND UserId=@u',
    { id: Number(req.params.id) || 0, u: req.user.id });
  ok(res);
});
module.exports = router;
