const { Server } = require('socket.io');
const { userFromToken } = require('../middlewares/auth');
let io;
function initSocket(server) {
  io = new Server(server, { cors: { origin: process.env.CLIENT_URL } });
  io.use(async (socket, next) => {
    try { socket.user = await userFromToken(socket.handshake.auth.token); next(); }
    catch (e) { next(e); }
  });
  io.on('connection', (s) => s.join(`user:${s.user.id}`));
}
const getIo = () => io;
module.exports = { initSocket, getIo };
