const RecetaRepository = require('../repositories/receta.repository');
const UsuarioRepository = require('../repositories/usuario.repository');
const { analizarRecetaConVision } = require('../services/gemini-vision.service');
const { vincularConCatalogo, evaluarAlertasClinicas } = require('../services/farmacologia.service');
const { sincronizarTomasDelDia } = require('../services/cronograma.service');
const { emitirRevisionSolicitada, emitirRecetaValidada } = require('../config/socket');

const RecetasController = {
  // POST /api/recetas/escanear (base64 doble imagen o multipart/form-data + opcional escenarioDemo)
  async escanear(req, res) {
    let imageBase64 = req.body?.imagenBase64 || '';
    const imagenOriginalBase64 = req.body?.imagenOriginalBase64 || null;
    let mimeType = req.body?.mimeType || 'image/jpeg';
    const escenarioDemo = req.body?.escenarioDemo || null;

    if (req.file) {
      mimeType = req.file.mimetype || 'image/jpeg';
      imageBase64 = `data:${mimeType};base64,${req.file.buffer.toString('base64')}`;
    }

    if (!imageBase64 && !imagenOriginalBase64 && !escenarioDemo) {
      return res.status(400).json({ mensaje: 'Sube una fotografía de la receta o selecciona una muestra de prueba' });
    }

    // 1. Extracción libre con Gemini Vision recibiendo original + versión con realce automático
    const extraccion = await analizarRecetaConVision({
      imageBase64,
      imagenOriginalBase64,
      mimeType,
      escenarioDemo,
    });

    // 2. Vincular contra catálogo en PostgreSQL únicamente para seguridad farmacológica (sin sesgar OCR)
    const vinculados = await vincularConCatalogo(extraccion.medicamentos, extraccion.especialidad);

    // 3. Cruce farmacológico híbrido (interacciones + duplicidad + alergias del paciente)
    const evaluacion = await evaluarAlertasClinicas({
      usuarioId: req.usuario.id,
      alergias: req.usuario.alergias,
      medicamentosReceta: vinculados,
    });

    const estadoInicial = evaluacion.requiereRevisionHumana ? 'EN_REVISION' : 'PROCESADA';

    // Guardamos la imagen original limpia como referencia visual
    const fotoParaGuardar = imagenOriginalBase64 || imageBase64;
    const imagenGuardar = fotoParaGuardar && fotoParaGuardar.length <= 2_800_000 ? fotoParaGuardar : null;

    const receta = await RecetaRepository.crearConMedicamentos({
      usuarioId: req.usuario.id,
      imagenRef: imagenGuardar,
      medicoEmisor: extraccion.medicoEmisor,
      especialidad: extraccion.especialidad,
      fechaEmision: extraccion.fechaEmision,
      notasOcr: extraccion.notasOcr,
      estado: estadoInicial,
      medicamentos: vinculados.map((m) => ({
        ...m,
        confirmado: m.confianza === 'ALTA' && !evaluacion.requiereRevisionHumana,
      })),
    });

    // Sincronizar tomas de hoy inmediatamente
    await sincronizarTomasDelDia(req.usuario.id);

    // 4. Si tiene confianza BAJA o interacción GRAVE, notificar en tiempo real al Cuidador Familiar
    if (estadoInicial === 'EN_REVISION') {
      emitirRevisionSolicitada({
        recetaId: receta.id,
        pacienteNombre: req.usuario.nombre,
        medicoEmisor: receta.medicoEmisor,
        motivo: evaluacion.resumen.graves > 0
          ? `Interacción o alergia grave (${evaluacion.resumen.graves})`
          : 'Medicamento con legibilidad baja',
        alertasGraves: evaluacion.resumen.graves,
        medicamentosBajaConfianza: receta.medicamentos.filter((m) => m.confianza === 'BAJA').length,
        creadoEn: receta.creadoEn,
      });
    }

    return res.status(201).json({
      receta,
      alertas: evaluacion.alertas,
      resumenAlertas: evaluacion.resumen,
      requiereRevisionHumana: evaluacion.requiereRevisionHumana,
      fuenteOcr: extraccion.fuenteOcr,
      avisoMotor: extraccion.avisoMotor,
    });
  },

  // GET /api/recetas (historial del paciente autenticado)
  async listarMias(req, res) {
    const recetas = await RecetaRepository.listarPorUsuario(req.usuario.id);
    const enriquecidas = await Promise.all(
      recetas.map(async (r) => {
        const evalClinica = await evaluarAlertasClinicas({
          usuarioId: req.usuario.id,
          alergias: req.usuario.alergias,
          medicamentosReceta: r.medicamentos,
          excluirRecetaId: r.id,
        });
        return {
          ...r,
          resumenAlertas: evalClinica.resumen,
        };
      })
    );
    return res.json(enriquecidas);
  },

  // GET /api/recetas/:id
  async obtenerPorId(req, res) {
    const receta = await RecetaRepository.buscarPorId(Number(req.params.id));
    if (!receta) {
      return res.status(404).json({ mensaje: 'Receta no encontrada' });
    }
    if (req.usuario.rol === 'PACIENTE' && receta.usuarioId !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'No tienes permiso para ver la receta de otro paciente' });
    }

    const dueno = await UsuarioRepository.buscarPorId(receta.usuarioId);
    const evaluacion = await evaluarAlertasClinicas({
      usuarioId: receta.usuarioId,
      alergias: dueno?.alergias || [],
      medicamentosReceta: receta.medicamentos,
      excluirRecetaId: receta.id,
    });

    return res.json({
      receta,
      alertas: evaluacion.alertas,
      resumenAlertas: evaluacion.resumen,
      requiereRevisionHumana: evaluacion.requiereRevisionHumana,
    });
  },

  // PATCH /api/recetas/:id/medicamentos/:medId (paciente corrige/elige candidato o cuidador corrige)
  async actualizarMedicamento(req, res) {
    const recetaId = Number(req.params.id);
    const medId = Number(req.params.medId);
    const receta = await RecetaRepository.buscarPorId(recetaId);
    if (!receta) return res.status(404).json({ mensaje: 'Receta no encontrada' });
    if (req.usuario.rol === 'PACIENTE' && receta.usuarioId !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'No tienes permiso para modificar esta receta' });
    }

    const actual = receta.medicamentos.find((m) => m.id === medId);
    if (!actual) return res.status(404).json({ mensaje: 'Medicamento no encontrado en esta receta' });

    const nombreLeido = String(req.body?.nombreLeido ?? actual.nombreLeido).trim();
    const principioActivo = String(req.body?.principioActivo ?? actual.principioActivo).trim();
    const dosis = String(req.body?.dosis ?? actual.dosis).trim();
    const frecuenciaHoras = Number(req.body?.frecuenciaHoras ?? actual.frecuenciaHoras);
    const duracionDias = Number(req.body?.duracionDias ?? actual.duracionDias);
    const instrucciones = req.body?.instrucciones !== undefined
      ? (String(req.body.instrucciones).trim() || null)
      : actual.instrucciones;

    if (!nombreLeido || !principioActivo || !dosis) {
      return res.status(400).json({ mensaje: 'Nombre, principio activo y dosis son obligatorios' });
    }
    if (!Number.isInteger(frecuenciaHoras) || frecuenciaHoras < 1 || frecuenciaHoras > 168) {
      return res.status(400).json({ mensaje: 'La frecuencia debe ser un número entero entre 1 y 168 horas' });
    }
    if (!Number.isInteger(duracionDias) || duracionDias < 1 || duracionDias > 365) {
      return res.status(400).json({ mensaje: 'La duración debe ser un número entero entre 1 y 365 días' });
    }

    const [vinculado] = await vincularConCatalogo([{ nombreLeido, principioActivo }]);
    const nuevaConfianza = req.body?.confianza && ['ALTA', 'MEDIA', 'BAJA'].includes(req.body.confianza)
      ? req.body.confianza
      : 'ALTA';

    await RecetaRepository.actualizarMedicamento(medId, {
      catalogoId: vinculado.catalogoId,
      nombreLeido,
      principioActivo: vinculado.principioActivo,
      dosis,
      frecuenciaHoras,
      duracionDias,
      instrucciones,
      confianza: nuevaConfianza,
      confirmado: req.body?.confirmado !== undefined ? Boolean(req.body.confirmado) : true,
    });

    const recetaActualizada = await RecetaRepository.buscarPorId(recetaId);
    const dueno = await UsuarioRepository.buscarPorId(recetaActualizada.usuarioId);
    const evaluacion = await evaluarAlertasClinicas({
      usuarioId: recetaActualizada.usuarioId,
      alergias: dueno?.alergias || [],
      medicamentosReceta: recetaActualizada.medicamentos,
      excluirRecetaId: recetaActualizada.id,
    });

    await sincronizarTomasDelDia(recetaActualizada.usuarioId);

    return res.json({
      receta: recetaActualizada,
      alertas: evaluacion.alertas,
      resumenAlertas: evaluacion.resumen,
      requiereRevisionHumana: evaluacion.requiereRevisionHumana,
    });
  },

  // POST /api/recetas/:id/solicitar-revision (Paciente solicita validación humana en vivo)
  async solicitarRevision(req, res) {
    const recetaId = Number(req.params.id);
    const receta = await RecetaRepository.buscarPorId(recetaId);
    if (!receta) return res.status(404).json({ mensaje: 'Receta no encontrada' });
    if (receta.usuarioId !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'Solo el dueño de la receta puede solicitar revisión' });
    }

    const actualizada = await RecetaRepository.actualizarEstado(recetaId, { estado: 'EN_REVISION' });
    const evaluacion = await evaluarAlertasClinicas({
      usuarioId: req.usuario.id,
      alergias: req.usuario.alergias,
      medicamentosReceta: actualizada.medicamentos,
      excluirRecetaId: actualizada.id,
    });

    emitirRevisionSolicitada({
      recetaId: actualizada.id,
      pacienteNombre: req.usuario.nombre,
      medicoEmisor: actualizada.medicoEmisor,
      motivo: req.body?.motivo ? String(req.body.motivo).trim().slice(0, 180) : 'Validación solicitada por el paciente',
      alertasGraves: evaluacion.resumen.graves,
      medicamentosBajaConfianza: actualizada.medicamentos.filter((m) => m.confianza === 'BAJA').length,
      creadoEn: actualizada.creadoEn,
    });

    return res.json({
      receta: actualizada,
      alertas: evaluacion.alertas,
      resumenAlertas: evaluacion.resumen,
    });
  },

  // PATCH /api/recetas/:id/estado-activo (activar o archivar receta del cronograma)
  async cambiarActiva(req, res) {
    const recetaId = Number(req.params.id);
    const receta = await RecetaRepository.buscarPorId(recetaId);
    if (!receta) return res.status(404).json({ mensaje: 'Receta no encontrada' });
    if (receta.usuarioId !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'No tienes permiso sobre esta receta' });
    }
    const activa = Boolean(req.body?.activa);
    const actualizada = await RecetaRepository.actualizarActiva(recetaId, activa);
    return res.json({ receta: actualizada });
  },

  // GET /api/recetas/revision/bandeja (Solo CUIDADOR)
  async bandejaRevision(req, res) {
    const soloPendientes = req.query.soloPendientes === 'true';
    const recetas = await RecetaRepository.listarParaRevision(soloPendientes);
    const enriquecidas = await Promise.all(
      recetas.map(async (r) => {
        const evalClinica = await evaluarAlertasClinicas({
          usuarioId: r.usuarioId,
          alergias: r.pacienteAlergias || [],
          medicamentosReceta: r.medicamentos,
          excluirRecetaId: r.id,
        });
        return {
          ...r,
          alertas: evalClinica.alertas,
          resumenAlertas: evalClinica.resumen,
        };
      })
    );
    return res.json(enriquecidas);
  },

  // POST /api/recetas/:id/validar (Solo CUIDADOR confirma/corrige en vivo)
  async validarReceta(req, res) {
    const recetaId = Number(req.params.id);
    const receta = await RecetaRepository.buscarPorId(recetaId);
    if (!receta) return res.status(404).json({ mensaje: 'Receta no encontrada' });

    const comentario = String(req.body?.comentarioRevisor || '').trim();
    if (comentario.length > 500) {
      return res.status(400).json({ mensaje: 'El comentario no puede superar 500 caracteres' });
    }

    // Confirmar medicamentos actualizados si vienen en el cuerpo
    const correcciones = Array.isArray(req.body?.medicamentos) ? req.body.medicamentos : [];
    for (const c of correcciones) {
      const actual = receta.medicamentos.find((m) => m.id === Number(c.id));
      if (!actual) continue;
      const nombreLeido = String(c.nombreLeido || actual.nombreLeido).trim();
      const principioActivo = String(c.principioActivo || actual.principioActivo).trim();
      const dosis = String(c.dosis || actual.dosis).trim();
      const frecuenciaHoras = Number(c.frecuenciaHoras || actual.frecuenciaHoras);
      const duracionDias = Number(c.duracionDias || actual.duracionDias);
      const [vinc] = await vincularConCatalogo([{ nombreLeido, principioActivo }]);
      await RecetaRepository.actualizarMedicamento(actual.id, {
        catalogoId: vinc.catalogoId,
        nombreLeido,
        principioActivo: vinc.principioActivo,
        dosis,
        frecuenciaHoras,
        duracionDias,
        instrucciones: c.instrucciones !== undefined ? c.instrucciones : actual.instrucciones,
        confianza: 'ALTA',
        confirmado: true,
      });
    }

    const validada = await RecetaRepository.actualizarEstado(recetaId, {
      estado: 'VALIDADA',
      revisadoPor: req.usuario.id,
      comentarioRevisor: comentario || 'Receta revisada y confirmada junto al cuidador familiar.',
    });

    const dueno = await UsuarioRepository.buscarPorId(validada.usuarioId);
    const evaluacion = await evaluarAlertasClinicas({
      usuarioId: validada.usuarioId,
      alergias: dueno?.alergias || [],
      medicamentosReceta: validada.medicamentos,
      excluirRecetaId: validada.id,
    });

    await sincronizarTomasDelDia(validada.usuarioId);

    emitirRecetaValidada(validada.usuarioId, {
      recetaId: validada.id,
      estado: validada.estado,
      revisadoPorNombre: req.usuario.nombre,
      comentarioRevisor: validada.comentarioRevisor,
      revisadoEn: validada.revisadoEn,
    });

    return res.json({
      receta: validada,
      alertas: evaluacion.alertas,
      resumenAlertas: evaluacion.resumen,
    });
  },
};

module.exports = RecetasController;
