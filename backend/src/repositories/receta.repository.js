const db = require('../config/db');

function aMedicamentoRecetado(f) {
  return {
    id: f.id,
    recetaId: f.receta_id,
    catalogoId: f.catalogo_id,
    nombreLeido: f.nombre_leido,
    principioActivo: f.principio_activo,
    dosis: f.dosis,
    frecuenciaHoras: f.frecuencia_horas,
    duracionDias: f.duracion_dias,
    instrucciones: f.instrucciones,
    confianza: f.confianza,
    candidatos: Array.isArray(f.candidatos_json) ? f.candidatos_json : [],
    confirmado: Boolean(f.confirmado),
    grupoTerapeutico: f.grupo_terapeutico || null,
    claseAlergia: f.clase_alergia || null,
    advertenciaClave: f.advertencia_clave || null,
  };
}

function aReceta(f, medicamentos = []) {
  if (!f) return null;
  return {
    id: f.id,
    usuarioId: f.usuario_id,
    pacienteNombre: f.paciente_nombre || null,
    pacienteAlergias: f.paciente_alergias || [],
    pacienteCondiciones: f.paciente_condiciones || [],
    imagenRef: f.imagen_ref,
    medicoEmisor: f.medico_emisor,
    especialidad: f.especialidad,
    fechaEmision: f.fecha_emision,
    notasOcr: f.notas_ocr,
    estado: f.estado,
    activa: Boolean(f.activa),
    revisadoPor: f.revisado_por,
    revisadoPorNombre: f.revisor_nombre || null,
    revisadoEn: f.revisado_en,
    comentarioRevisor: f.comentario_revisor,
    creadoEn: f.creado_en,
    medicamentos,
  };
}

const SELECT_RECETA = `
  SELECT r.*,
         u.nombre AS paciente_nombre,
         u.alergias AS paciente_alergias,
         u.condiciones_cronicas AS paciente_condiciones,
         rev.nombre AS revisor_nombre
  FROM recetas r
  JOIN usuarios u ON u.id = r.usuario_id
  LEFT JOIN usuarios rev ON rev.id = r.revisado_por`;

const SELECT_MEDS = `
  SELECT mr.*,
         c.grupo_terapeutico,
         c.clase_alergia,
         c.advertencia_clave
  FROM medicamentos_recetados mr
  LEFT JOIN catalogo_medicamentos c ON c.id = mr.catalogo_id`;

const RecetaRepository = {
  async crearConMedicamentos({ usuarioId, imagenRef, medicoEmisor, especialidad, fechaEmision, notasOcr, estado, medicamentos }) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO recetas (usuario_id, imagen_ref, medico_emisor, especialidad, fecha_emision, notas_ocr, estado)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [usuarioId, imagenRef || null, medicoEmisor || null, especialidad || null, fechaEmision || new Date().toISOString().slice(0, 10), notasOcr || null, estado]
      );
      const recetaId = rows[0].id;

      for (const m of medicamentos) {
        await client.query(
          `INSERT INTO medicamentos_recetados
             (receta_id, catalogo_id, nombre_leido, principio_activo, dosis, frecuencia_horas, duracion_dias, instrucciones, confianza, candidatos_json, confirmado)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
          [
            recetaId,
            m.catalogoId || null,
            m.nombreLeido,
            m.principioActivo,
            m.dosis,
            m.frecuenciaHoras,
            m.duracionDias,
            m.instrucciones || null,
            m.confianza,
            JSON.stringify(m.candidatos || []),
            Boolean(m.confirmado),
          ]
        );
      }

      await client.query('COMMIT');
      return this.buscarPorId(recetaId);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async buscarPorId(id) {
    const { rows } = await db.query(`${SELECT_RECETA} WHERE r.id = $1`, [id]);
    if (rows.length === 0) return null;
    const medsRes = await db.query(`${SELECT_MEDS} WHERE mr.receta_id = $1 ORDER BY mr.id`, [id]);
    return aReceta(rows[0], medsRes.rows.map(aMedicamentoRecetado));
  },

  async listarPorUsuario(usuarioId) {
    const { rows } = await db.query(
      `${SELECT_RECETA} WHERE r.usuario_id = $1 ORDER BY r.creado_en DESC, r.id DESC`,
      [usuarioId]
    );
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const medsRes = await db.query(
      `${SELECT_MEDS} WHERE mr.receta_id = ANY($1) ORDER BY mr.receta_id, mr.id`,
      [ids]
    );
    const mapa = new Map();
    for (const m of medsRes.rows.map(aMedicamentoRecetado)) {
      const arr = mapa.get(m.recetaId) || [];
      arr.push(m);
      mapa.set(m.recetaId, arr);
    }
    return rows.map((r) => aReceta(r, mapa.get(r.id) || []));
  },

  async listarMedicamentosActivosUsuario(usuarioId, excluirRecetaId = null) {
    const params = [usuarioId];
    let filtro = 'WHERE r.usuario_id = $1 AND r.activa = TRUE';
    if (excluirRecetaId) {
      params.push(excluirRecetaId);
      filtro += ' AND r.id <> $2';
    }
    const { rows } = await db.query(
      `${SELECT_MEDS}
       JOIN recetas r ON r.id = mr.receta_id
       ${filtro}
       ORDER BY r.fecha_emision DESC, mr.id`,
      params
    );
    return rows.map(aMedicamentoRecetado);
  },

  async listarParaRevision(soloPendientes = false) {
    const where = soloPendientes ? "WHERE r.estado = 'EN_REVISION'" : "WHERE r.estado IN ('EN_REVISION', 'VALIDADA')";
    const { rows } = await db.query(
      `${SELECT_RECETA}
       ${where}
       ORDER BY CASE r.estado WHEN 'EN_REVISION' THEN 1 ELSE 2 END, r.creado_en DESC`
    );
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const medsRes = await db.query(
      `${SELECT_MEDS} WHERE mr.receta_id = ANY($1) ORDER BY mr.receta_id, mr.id`,
      [ids]
    );
    const mapa = new Map();
    for (const m of medsRes.rows.map(aMedicamentoRecetado)) {
      const arr = mapa.get(m.recetaId) || [];
      arr.push(m);
      mapa.set(m.recetaId, arr);
    }
    return rows.map((r) => aReceta(r, mapa.get(r.id) || []));
  },

  async buscarMedicamentoPorId(medId) {
    const { rows } = await db.query(`${SELECT_MEDS} WHERE mr.id = $1`, [medId]);
    return rows[0] ? aMedicamentoRecetado(rows[0]) : null;
  },

  async actualizarMedicamento(medId, datos) {
    const { rows } = await db.query(
      `UPDATE medicamentos_recetados
       SET catalogo_id = $1,
           nombre_leido = $2,
           principio_activo = $3,
           dosis = $4,
           frecuencia_horas = $5,
           duracion_dias = $6,
           instrucciones = $7,
           confianza = $8,
           confirmado = $9
       WHERE id = $10
       RETURNING id`,
      [
        datos.catalogoId ?? null,
        datos.nombreLeido,
        datos.principioActivo,
        datos.dosis,
        datos.frecuenciaHoras,
        datos.duracionDias,
        datos.instrucciones ?? null,
        datos.confianza,
        Boolean(datos.confirmado),
        medId,
      ]
    );
    return rows[0] ? this.buscarMedicamentoPorId(medId) : null;
  },

  async actualizarEstado(recetaId, { estado, revisadoPor = null, comentarioRevisor = null }) {
    if (revisadoPor) {
      await db.query(
        `UPDATE recetas
         SET estado = $1,
             revisado_por = $2,
             revisado_en = (now() AT TIME ZONE 'utc'),
             comentario_revisor = $3
         WHERE id = $4`,
        [estado, revisadoPor, comentarioRevisor, recetaId]
      );
    } else {
      await db.query('UPDATE recetas SET estado = $1 WHERE id = $2', [estado, recetaId]);
    }
    return this.buscarPorId(recetaId);
  },

  async actualizarActiva(recetaId, activa) {
    await db.query('UPDATE recetas SET activa = $1 WHERE id = $2', [activa, recetaId]);
    return this.buscarPorId(recetaId);
  },
};

module.exports = RecetaRepository;
