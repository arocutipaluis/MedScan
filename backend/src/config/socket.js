const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

let io = null;

function inicializarSocket(httpServer, corsOrigin) {
  io = new Server(httpServer, {
    cors: {
      origin: corsOrigin || '*',
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) {
      return next(new Error('Token requerido para conexión en tiempo real'));
    }
    try {
      const secret = process.env.JWT_SECRET || 'medscan-dev-secret-cambiar-en-produccion';
      const payload = jwt.verify(token, secret);
      socket.usuario = {
        id: payload.sub,
        nombre: payload.nombre,
        email: payload.email,
        rol: payload.rol,
      };
      return next();
    } catch {
      return next(new Error('Token inválido o expirado'));
    }
  });

  io.on('connection', (socket) => {
    const { id, rol } = socket.usuario;
    socket.join(`usuario:${id}`);
    socket.join(`rol:${rol}`);
    socket.emit('conexion:confirmada', { usuarioId: id, rol });
  });

  return io;
}

function emitirRevisionSolicitada(payload) {
  if (!io) return;
  io.to('rol:CUIDADOR').emit('receta:revision_solicitada', payload);
}

function emitirRecetaValidada(usuarioId, payload) {
  if (!io) return;
  io.to(`usuario:${usuarioId}`).emit('receta:validada', payload);
  io.to('rol:CUIDADOR').emit('receta:validada', payload);
}

module.exports = {
  inicializarSocket,
  emitirRevisionSolicitada,
  emitirRecetaValidada,
};
