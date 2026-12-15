const db = require('../config/db');

function aToma(f) {
  return {
    id: f.id,
    usuarioId: f.usuario_id,
    medicamentoRecetadoId: f.medicamento_recetado_id,
    recetaId: f.receta_id,
    nombreMedicamento: f.nombre_leido,
    principioActivo: f.principio_activo,
    dosis: f.dosis,
    instrucciones: f.instrucciones,
    confianza: f.confianza,
    estadoReceta: f.estado_receta,
    fechaProgramada: f.fecha_programada,
    horaProgramada: String(f.hora_programada).slice(0, 5),
    estado: f.estado,
    tomadaEn: f.tomada_en,
    nota: f.nota,
  };
}

const SELECT_TOMA = `
  SELECT t.*,
         mr.receta_id,
         mr.nombre_leido,
         mr.principio_activo,
         mr.dosis,
         mr.instrucciones,
         mr.confianza,
         r.estado AS estado_receta
  FROM tomas_programadas t
  JOIN medicamentos_recetados mr ON mr.id = t.medicamento_recetado_id
  JOIN recetas r ON r.id = mr.receta_id`;

const TomaRepository = {
  async listarPorFecha(usuarioId, fecha) {
    const { rows } = await db.query(
      `${SELECT_TOMA}
       WHERE t.usuario_id = $1 AND t.fecha_programada = $2 AND r.activa = TRUE
       ORDER BY t.hora_programada ASC, t.id ASC`,
      [usuarioId, fecha]
    );
    return rows.map(aToma);
  },

  async insertarSiNoExiste({ usuarioId, medicamentoRecetadoId, fechaProgramada, horaProgramada }) {
    await db.query(
      `INSERT INTO tomas_programadas (usuario_id, medicamento_recetado_id, fecha_programada, hora_programada)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (medicamento_recetado_id, fecha_programada, hora_programada) DO NOTHING`,
      [usuarioId, medicamentoRecetadoId, fechaProgramada, horaProgramada]
    );
  },

  async buscarPorId(id) {
    const { rows } = await db.query(`${SELECT_TOMA} WHERE t.id = $1`, [id]);
    return rows[0] ? aToma(rows[0]) : null;
  },

  async actualizarEstado(id, estado, nota = null) {
    const tomadaEnSql = estado === 'TOMADA' ? "(now() AT TIME ZONE 'utc')" : 'NULL';
    await db.query(
      `UPDATE tomas_programadas
       SET estado = $1,
           tomada_en = ${tomadaEnSql},
           nota = COALESCE($2, nota)
       WHERE id = $3`,
      [estado, nota, id]
    );
    return this.buscarPorId(id);
  },

  async resumenUltimosDias(usuarioId, dias = 7) {
    const { rows } = await db.query(
      `SELECT fecha_programada AS fecha,
              COUNT(*) AS total,
              COUNT(*) FILTER (WHERE estado = 'TOMADA') AS tomadas,
              COUNT(*) FILTER (WHERE estado = 'PENDIENTE') AS pendientes,
              COUNT(*) FILTER (WHERE estado = 'OMITIDA') AS omitidas
       FROM tomas_programadas
       WHERE usuario_id = $1
         AND fecha_programada >= CURRENT_DATE - ($2::int - 1)
         AND fecha_programada <= CURRENT_DATE
       GROUP BY fecha_programada
       ORDER BY fecha_programada ASC`,
      [usuarioId, dias]
    );
    return rows.map((r) => ({
      fecha: r.fecha,
      total: Number(r.total),
      tomadas: Number(r.tomadas),
      pendientes: Number(r.pendientes),
      omitidas: Number(r.omitidas),
    }));
  },
};

module.exports = TomaRepository;
