const ok = (res, data = null, message = '') => res.json({ success: true, data, message });
const fail = (status, message) => Object.assign(new Error(message), { status });
module.exports = { ok, fail };
