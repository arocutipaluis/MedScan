/**
 * Fábrica de middlewares por rol.
 * Uso: roleMiddleware('CUIDADOR') o roleMiddleware('PACIENTE', 'CUIDADOR').
 */
function roleMiddleware(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.usuario) {
      return res.status(401).json({ mensaje: 'Autenticación requerida' });
    }
    if (!rolesPermitidos.includes(req.usuario.rol)) {
      return res.status(403).json({
        mensaje: `Acceso restringido: tu rol (${req.usuario.rol}) no tiene permiso para esta acción.`,
      });
    }
    return next();
  };
}

module.exports = { roleMiddleware };
