const jwt = require('jsonwebtoken');
const UsuarioRepository = require('../repositories/usuario.repository');

const JWT_SECRET = process.env.JWT_SECRET || 'medscan-dev-secret-cambiar-en-produccion';

function extraerBearer(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

async function authMiddleware(req, res, next) {
  const token = extraerBearer(req);
  if (!token) {
    return res.status(401).json({ mensaje: 'No se proporcionó token de autenticación' });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ mensaje: 'Sesión inválida o expirada. Vuelve a iniciar sesión.' });
  }

  const usuario = await UsuarioRepository.buscarPorId(payload.sub);
  if (!usuario || !usuario.activo) {
    return res.status(401).json({ mensaje: 'Usuario no disponible o desactivado' });
  }

  req.usuario = usuario;
  return next();
}

module.exports = { authMiddleware, JWT_SECRET };
