const CatalogoRepository = require('../repositories/catalogo.repository');
const InteraccionRepository = require('../repositories/interaccion.repository');
const RecetaRepository = require('../repositories/receta.repository');

function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function coincidePrincipio(candidato, referencia) {
  const a = normalizar(candidato);
  const b = normalizar(referencia);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/**
 * Enlaza cada medicamento detectado con el catálogo oficial de PostgreSQL
 * para obtener su principio activo normalizado, grupo terapéutico y clase de alergia.
 */
async function vincularConCatalogo(medicamentos) {
  const catalogo = await CatalogoRepository.listarTodos();
  return medicamentos.map((med) => {
    const match = catalogo.find(
      (c) =>
        coincidePrincipio(med.principioActivo, c.principioActivo) ||
        coincidePrincipio(med.nombreLeido, c.nombreComercial) ||
        coincidePrincipio(med.nombreLeido, c.principioActivo)
    );
    return {
      ...med,
      catalogoId: match ? match.id : med.catalogoId || null,
      principioActivo: match ? match.principioActivo : med.principioActivo,
      claseAlergia: match ? match.claseAlergia : med.claseAlergia || null,
      grupoTerapeutico: match ? match.grupoTerapeutico : med.grupoTerapeutico || null,
    };
  });
}

/**
 * Motor de Cruce Farmacológico y Validación Híbrida:
 * 1. Alergias declaradas del paciente vs principio activo y clase farmacológica.
 * 2. Duplicidad de principio activo entre esta receta y recetas activas previas.
 * 3. Interacciones farmacológicas conocidas en PostgreSQL (intra-receta e inter-receta).
 */
async function evaluarAlertasClinicas({ usuarioId, alergias = [], medicamentosReceta = [], excluirRecetaId = null }) {
  const [catalogo, interacciones, activosPrevios] = await Promise.all([
    CatalogoRepository.listarTodos(),
    InteraccionRepository.listarTodas(),
    RecetaRepository.listarMedicamentosActivosUsuario(usuarioId, excluirRecetaId),
  ]);

  const enriquecer = (m) => {
    if (m.claseAlergia) return m;
    const cat = catalogo.find((c) => c.id === m.catalogoId || coincidePrincipio(m.principioActivo, c.principioActivo));
    return { ...m, claseAlergia: cat?.claseAlergia || null };
  };

  const actuales = medicamentosReceta.map(enriquecer);
  const previos = activosPrevios.map(enriquecer);

  const alertas = [];
  const vistas = new Set();
  const agregarAlerta = (clave, alerta) => {
    if (vistas.has(clave)) return;
    vistas.add(clave);
    alertas.push(alerta);
  };

  // 1. Cruce de alergias del paciente
  for (const med of actuales) {
    for (const alergia of alergias) {
      const hit =
        coincidePrincipio(med.principioActivo, alergia) ||
        coincidePrincipio(med.nombreLeido, alergia) ||
        (med.claseAlergia && coincidePrincipio(med.claseAlergia, alergia));
      if (hit) {
        agregarAlerta(`ALERGIA:${normalizar(med.principioActivo)}:${normalizar(alergia)}`, {
          tipo: 'ALERGIA',
          severidad: 'GRAVE',
          medicamentoA: med.principioActivo,
          medicamentoB: `Alergia declarada: ${alergia}`,
          origen: 'PERFIL_PACIENTE',
          explicacion: `${med.nombreLeido} (${med.principioActivo}) pertenece al grupo o principio al que declaraste alergia (${alergia}).`,
          recomendacion: 'No inicies este medicamento sin consultar antes con tu médico tratante.',
        });
      }
    }
  }

  // 2. Duplicidad de principio activo (dentro de la receta y frente a tratamientos activos)
  for (let i = 0; i < actuales.length; i++) {
    for (let j = i + 1; j < actuales.length; j++) {
      if (normalizar(actuales[i].principioActivo) === normalizar(actuales[j].principioActivo)) {
        agregarAlerta(`DUP_INTRA:${normalizar(actuales[i].principioActivo)}`, {
          tipo: 'DUPLICIDAD',
          severidad: 'MODERADA',
          medicamentoA: actuales[i].nombreLeido,
          medicamentoB: actuales[j].nombreLeido,
          origen: 'MISMA_RECETA',
          explicacion: `Ambos ítems contienen el mismo principio activo (${actuales[i].principioActivo}), lo que puede provocar sobredosis accidental.`,
          recomendacion: 'Verifica con tu médico tratante si corresponde conservar solo uno.',
        });
      }
    }
    for (const prev of previos) {
      if (normalizar(actuales[i].principioActivo) === normalizar(prev.principioActivo)) {
        agregarAlerta(`DUP_PREV:${normalizar(actuales[i].principioActivo)}`, {
          tipo: 'DUPLICIDAD',
          severidad: 'MODERADA',
          medicamentoA: actuales[i].nombreLeido,
          medicamentoB: `${prev.nombreLeido} (receta activa #${prev.recetaId})`,
          origen: 'TRATAMIENTO_ACTIVO',
          explicacion: `Ya tienes una receta activa con ${prev.principioActivo}. Tomar ambos a la vez duplica la dosis diaria.`,
          recomendacion: 'Confirma si la nueva receta reemplaza a la anterior.',
        });
      }
    }
  }

  // 3. Interacciones conocidas (intra-receta + contra tratamientos activos previos)
  const evaluarPar = (medA, medB, origen) => {
    for (const inter of interacciones) {
      const matchDirecto =
        coincidePrincipio(medA.principioActivo, inter.principioA) &&
        coincidePrincipio(medB.principioActivo, inter.principioB);
      const matchInverso =
        coincidePrincipio(medA.principioActivo, inter.principioB) &&
        coincidePrincipio(medB.principioActivo, inter.principioA);
      if (matchDirecto || matchInverso) {
        const parKey = [normalizar(inter.principioA), normalizar(inter.principioB)].sort().join('|');
        agregarAlerta(`INT:${parKey}`, {
          tipo: 'INTERACCION',
          severidad: inter.severidad,
          medicamentoA: medA.principioActivo,
          medicamentoB: origen === 'TRATAMIENTO_ACTIVO' ? `${medB.principioActivo} (activo)` : medB.principioActivo,
          origen,
          explicacion: inter.explicacion,
          recomendacion: inter.recomendacion,
        });
      }
    }
  };

  for (let i = 0; i < actuales.length; i++) {
    for (let j = i + 1; j < actuales.length; j++) {
      evaluarPar(actuales[i], actuales[j], 'MISMA_RECETA');
    }
    for (const prev of previos) {
      evaluarPar(actuales[i], prev, 'TRATAMIENTO_ACTIVO');
    }
  }

  const peso = { GRAVE: 1, MODERADA: 2, LEVE: 3 };
  alertas.sort((a, b) => (peso[a.severidad] || 9) - (peso[b.severidad] || 9));

  const tieneGrave = alertas.some((a) => a.severidad === 'GRAVE');
  const tieneBajaConfianza = actuales.some((m) => m.confianza === 'BAJA');

  return {
    alertas,
    resumen: {
      total: alertas.length,
      graves: alertas.filter((a) => a.severidad === 'GRAVE').length,
      moderadas: alertas.filter((a) => a.severidad === 'MODERADA').length,
      leves: alertas.filter((a) => a.severidad === 'LEVE').length,
    },
    requiereRevisionHumana: tieneGrave || tieneBajaConfianza,
  };
}

module.exports = {
  vincularConCatalogo,
  evaluarAlertasClinicas,
  normalizar,
};
