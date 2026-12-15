const TomaRepository = require('../repositories/toma.repository');
const { hoyLocal, sincronizarTomasDelDia } = require('../services/cronograma.service');

const FECHA_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ESTADOS_VALIDOS = ['PENDIENTE', 'TOMADA', 'OMITIDA'];

const TomasController = {
  // GET /api/tomas/hoy?fecha=YYYY-MM-DD
  async obtenerDelDia(req, res) {
    const fecha = req.query.fecha ? String(req.query.fecha).trim() : hoyLocal();
    if (!FECHA_REGEX.test(fecha)) {
      return res.status(400).json({ mensaje: 'La fecha debe tener el formato YYYY-MM-DD' });
    }
    const cronograma = await sincronizarTomasDelDia(req.usuario.id, fecha);
    return res.json(cronograma);
  },

  // PATCH /api/tomas/:id  { estado: 'TOMADA' | 'PENDIENTE' | 'OMITIDA', nota? }
  async cambiarEstado(req, res) {
    const id = Number(req.params.id);
    const estado = String(req.body?.estado || '').toUpperCase();
    if (!ESTADOS_VALIDOS.includes(estado)) {
      return res.status(400).json({ mensaje: `El estado debe ser uno de: ${ESTADOS_VALIDOS.join(', ')}` });
    }

    const toma = await TomaRepository.buscarPorId(id);
    if (!toma) return res.status(404).json({ mensaje: 'Toma programada no encontrada' });
    if (toma.usuarioId !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'No puedes modificar tomas de otro paciente' });
    }

    const nota = req.body?.nota !== undefined ? String(req.body.nota).trim().slice(0, 240) : null;
    const actualizada = await TomaRepository.actualizarEstado(id, estado, nota);
    return res.json({ toma: actualizada });
  },

  // GET /api/tomas/adherencia?dias=7
  async adherencia(req, res) {
    const dias = req.query.dias ? Number(req.query.dias) : 7;
    if (!Number.isInteger(dias) || dias < 1 || dias > 30) {
      return res.status(400).json({ mensaje: 'dias debe ser un número entero entre 1 y 30' });
    }
    const historial = await TomaRepository.resumenUltimosDias(req.usuario.id, dias);
    const total = historial.reduce((acc, d) => acc + d.total, 0);
    const tomadas = historial.reduce((acc, d) => acc + d.tomadas, 0);
    return res.json({
      dias,
      porcentajeGlobal: total > 0 ? Math.round((tomadas / total) * 100) : 0,
      total,
      tomadas,
      historial,
    });
  },
};

module.exports = TomasController;
