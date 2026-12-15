const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const UsuarioRepository = require('../repositories/usuario.repository');
const { asegurarUsuariosDemo } = require('../config/seed');
const { JWT_SECRET } = require('../middlewares/authMiddleware');

const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function firmarToken(usuario) {
  return jwt.sign(
    {
      sub: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
      rol: usuario.rol,
    },
    JWT_SECRET,
    { expiresIn: EXPIRES_IN }
  );
}

function limpiarListaTexto(entrada) {
  if (!Array.isArray(entrada)) return [];
  return [...new Set(entrada.map((item) => String(item || '').trim()).filter((v) => v.length > 0 && v.length <= 80))];
}

const AuthController = {
  // POST /api/auth/login
  async login(req, res) {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!EMAIL_REGEX.test(email) || password.length < 6) {
      return res.status(400).json({ mensaje: 'Ingresa un correo válido y una contraseña de al menos 6 caracteres' });
    }

    const usuario = await UsuarioRepository.buscarParaLogin(email);
    if (!usuario || !bcrypt.compareSync(password, usuario.password_hash)) {
      return res.status(401).json({ mensaje: 'Credenciales incorrectas' });
    }
    if (!usuario.activo) {
      return res.status(403).json({ mensaje: 'Tu cuenta se encuentra desactivada' });
    }

    const perfil = {
      id: usuario.id,
      rol: usuario.rol,
      nombre: usuario.nombre,
      email: usuario.email,
      alergias: usuario.alergias || [],
      condicionesCronicas: usuario.condiciones_cronicas || [],
    };

    return res.json({
      token: firmarToken(perfil),
      usuario: perfil,
    });
  },

  // POST /api/auth/registro (crea cuenta de PACIENTE en casa)
  async registro(req, res) {
    const nombre = String(req.body?.nombre || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (nombre.length < 2 || nombre.length > 100) {
      return res.status(400).json({ mensaje: 'El nombre debe tener entre 2 y 100 caracteres' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ mensaje: 'El correo electrónico no es válido' });
    }
    if (password.length < 6) {
      return res.status(400).json({ mensaje: 'La contraseña debe tener al menos 6 caracteres' });
    }
    if (await UsuarioRepository.emailExiste(email)) {
      return res.status(409).json({ mensaje: `Ya existe una cuenta registrada con ${email}` });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const alergias = limpiarListaTexto(req.body?.alergias);
    const condicionesCronicas = limpiarListaTexto(req.body?.condicionesCronicas);

    const nuevo = await UsuarioRepository.crearPaciente({
      nombre,
      email,
      passwordHash,
      alergias,
      condicionesCronicas,
    });

    return res.status(201).json({
      token: firmarToken(nuevo),
      usuario: nuevo,
    });
  },

  // GET /api/auth/perfil
  async perfil(req, res) {
    return res.json({ usuario: req.usuario });
  },

  // PATCH /api/auth/perfil (alergias y condiciones crónicas del paciente)
  async actualizarPerfil(req, res) {
    const nombre = req.body?.nombre !== undefined ? String(req.body.nombre).trim() : req.usuario.nombre;
    if (nombre.length < 2 || nombre.length > 100) {
      return res.status(400).json({ mensaje: 'El nombre debe tener entre 2 y 100 caracteres' });
    }
    const alergias = req.body?.alergias !== undefined ? limpiarListaTexto(req.body.alergias) : req.usuario.alergias;
    const condicionesCronicas =
      req.body?.condicionesCronicas !== undefined
        ? limpiarListaTexto(req.body.condicionesCronicas)
        : req.usuario.condicionesCronicas;

    const actualizado = await UsuarioRepository.actualizarPerfilClinico(req.usuario.id, {
      nombre,
      alergias,
      condicionesCronicas,
    });
    return res.json({ usuario: actualizado });
  },

  // POST /api/auth/seed (garantiza usuarios demo funcionales para pruebas)
  async seedDemo(req, res) {
    const usuarios = await asegurarUsuariosDemo();
    return res.json({
      mensaje: 'Usuarios de prueba verificados',
      credenciales: { claveComun: '123456', usuarios },
    });
  },
};

module.exports = AuthController;
