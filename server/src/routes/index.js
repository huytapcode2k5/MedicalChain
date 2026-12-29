const router = require('express').Router();
router.use('/auth', require('./auth'));
router.use('/admin', require('./admin'));
router.use('/notifications', require('./notifications'));
router.use(require('./users'));
router.use('/access', require('./access'));
router.use('/emergency', require('./emergency'));
router.use(require('./patients'));
// C: thêm route của mình ở đây
module.exports = router;
