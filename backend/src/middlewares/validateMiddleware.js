function validarId(paramName = 'id') {
  return (req, res, next) => {
    const valor = Number(req.params[paramName]);
    if (!Number.isInteger(valor) || valor <= 0) {
      return res.status(400).json({ mensaje: `El parámetro ${paramName} debe ser un número entero positivo` });
    }
    return next();
  };
}

function validarCamposRequeridos(campos) {
  return (req, res, next) => {
    const cuerpo = req.body ?? {};
    const faltantes = campos.filter((campo) => {
      const v = cuerpo[campo];
      return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    });
    if (faltantes.length > 0) {
      return res.status(400).json({
        mensaje: `Campos obligatorios faltantes: ${faltantes.join(', ')}`,
      });
    }
    return next();
  };
}

function rutaNoEncontrada(req, res) {
  return res.status(404).json({ mensaje: `Ruta no encontrada: ${req.method} ${req.originalUrl}` });
}

function manejadorErrores(err, req, res, next) {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ mensaje: 'El cuerpo de la petición no es un JSON válido' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ mensaje: 'La imagen supera el tamaño máximo permitido (10 MB)' });
  }
  if (err?.code === '23505') {
    return res.status(409).json({ mensaje: 'Ya existe un registro con esos datos únicos' });
  }
  if (err?.code === '23503') {
    return res.status(400).json({ mensaje: 'Referencia inválida a un recurso inexistente' });
  }
  if (err?.code === '23514') {
    return res.status(400).json({ mensaje: 'Los valores enviados incumplen las restricciones de negocio' });
  }
  console.error('[MedScan Error]', err);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
}

module.exports = {
  validarId,
  validarCamposRequeridos,
  rutaNoEncontrada,
  manejadorErrores,
};
