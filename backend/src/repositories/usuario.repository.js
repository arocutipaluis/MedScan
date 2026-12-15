const db = require('../config/db');

function aUsuario(fila) {
  if (!fila) return null;
  return {
    id: fila.id,
    rol: fila.rol,
    nombre: fila.nombre,
    email: fila.email,
    alergias: fila.alergias || [],
    condicionesCronicas: fila.condiciones_cronicas || [],
    activo: Boolean(fila.activo),
    creadoEn: fila.creado_en,
  };
}

const UsuarioRepository = {
  async buscarParaLogin(email) {
    const { rows } = await db.query(
      `SELECT u.id, u.nombre, u.email, u.password_hash, u.alergias, u.condiciones_cronicas,
              u.activo, u.creado_en, r.nombre AS rol
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       WHERE LOWER(u.email) = LOWER($1)`,
      [email]
    );
    return rows[0] || null;
  },

  async buscarPorId(id) {
    const { rows } = await db.query(
      `SELECT u.id, u.nombre, u.email, u.alergias, u.condiciones_cronicas,
              u.activo, u.creado_en, r.nombre AS rol
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       WHERE u.id = $1`,
      [id]
    );
    return aUsuario(rows[0]);
  },

  async emailExiste(email) {
    const { rows } = await db.query('SELECT id FROM usuarios WHERE LOWER(email) = LOWER($1)', [email]);
    return rows.length > 0;
  },

  async crearPaciente({ nombre, email, passwordHash, alergias = [], condicionesCronicas = [] }) {
    const rolRes = await db.query("SELECT id FROM roles WHERE nombre = 'PACIENTE'");
    const rolId = rolRes.rows[0].id;
    const { rows } = await db.query(
      `INSERT INTO usuarios (rol_id, nombre, email, password_hash, alergias, condiciones_cronicas)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [rolId, nombre, email.toLowerCase(), passwordHash, alergias, condicionesCronicas]
    );
    return this.buscarPorId(rows[0].id);
  },

  async actualizarPerfilClinico(id, { nombre, alergias, condicionesCronicas }) {
    await db.query(
      `UPDATE usuarios
       SET nombre = $1,
           alergias = $2,
           condiciones_cronicas = $3
       WHERE id = $4`,
      [nombre, alergias, condicionesCronicas, id]
    );
    return this.buscarPorId(id);
  },
};

module.exports = UsuarioRepository;
