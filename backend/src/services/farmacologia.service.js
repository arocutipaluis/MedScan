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

function dividirMarcas(texto) {
  return normalizar(texto)
    .split(/[\/,;()]+/)
    .map((s) => s.replace(/\b\d+(\.\d+)?\s*(mg|ml|mcg|g|%)\b/g, '').trim())
    .filter((s) => s.length >= 3);
}

function distanciaLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + costo);
    }
  }
  return dp[m][n];
}

function similitudTexto(a, b) {
  const s1 = normalizar(a);
  const s2 = normalizar(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  const maxLen = Math.max(s1.length, s2.length);
  return 1 - distanciaLevenshtein(s1, s2) / maxLen;
}

function coincidePrincipio(candidato, referencia) {
  const a = normalizar(candidato);
  const b = normalizar(referencia);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

function puntuacionCatalogo(med, itemCatalogo, especialidadNorm) {
  const variantesMed = [...new Set([...dividirMarcas(med.nombreLeido), ...dividirMarcas(med.principioActivo)])];
  const variantesCat = [
    ...new Set([...dividirMarcas(itemCatalogo.nombreComercial), ...dividirMarcas(itemCatalogo.principioActivo)]),
  ];

  let mejor = 0;
  for (const vm of variantesMed) {
    for (const vc of variantesCat) {
      if (vm === vc) {
        mejor = Math.max(mejor, 1);
      } else if (vm.length >= 4 && vc.length >= 4 && (vm.includes(vc) || vc.includes(vm))) {
        mejor = Math.max(mejor, 0.9);
      } else {
        mejor = Math.max(mejor, similitudTexto(vm, vc));
      }
    }
  }

  // Bono de coherencia por especialidad (ej. Oftalmología -> gotas/oftálmico)
  if (especialidadNorm && especialidadNorm.includes('oftalm')) {
    const infoCat = normalizar(`${itemCatalogo.grupoTerapeutico} ${itemCatalogo.formaFarmaceutica}`);
    if (infoCat.includes('oftalm') || infoCat.includes('ocular') || infoCat.includes('glaucoma')) {
      mejor = Math.min(1, mejor + 0.08);
    }
  }

  return mejor;
}

/**
 * Enlaza cada medicamento detectado con el catálogo oficial de PostgreSQL.
 * Si no hay coincidencia exacta, aplica verificación difusa (Levenshtein) para
 * frenar alucinaciones del OCR y sugerir candidatos verificados del catálogo.
 */
async function vincularConCatalogo(medicamentos, especialidad = null) {
  const catalogo = await CatalogoRepository.listarTodos();
  const espNorm = normalizar(especialidad);

  return medicamentos.map((med) => {
    const matchExacto = catalogo.find(
      (c) =>
        coincidePrincipio(med.principioActivo, c.principioActivo) ||
        dividirMarcas(med.nombreLeido).some((vm) =>
          dividirMarcas(c.nombreComercial).some((vc) => vm === vc || (vm.length >= 5 && (vm.includes(vc) || vc.includes(vm))))
        ) ||
        coincidePrincipio(med.nombreLeido, c.principioActivo)
    );

    if (matchExacto) {
      return {
        ...med,
        catalogoId: matchExacto.id,
        principioActivo: matchExacto.principioActivo,
        claseAlergia: matchExacto.claseAlergia || null,
        grupoTerapeutico: matchExacto.grupoTerapeutico || null,
      };
    }

    // Verificación difusa anti-alucinación contra el catálogo oficial
    const rankeados = catalogo
      .map((c) => ({ item: c, score: puntuacionCatalogo(med, c, espNorm) }))
      .filter((x) => x.score >= 0.58)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    if (rankeados.length > 0 && rankeados[0].score >= 0.78) {
      const top = rankeados[0].item;
      const candidatosCat = rankeados.map((r) => ({
        nombre: r.item.nombreComercial,
        principioActivo: r.item.principioActivo,
        probabilidad: Number(Math.min(0.95, r.score).toFixed(2)),
      }));
      return {
        ...med,
        catalogoId: top.id,
        principioActivo: top.principioActivo,
        claseAlergia: top.claseAlergia || null,
        grupoTerapeutico: top.grupoTerapeutico || null,
        confianza: med.confianza === 'ALTA' ? 'MEDIA' : med.confianza,
        candidatos: candidatosCat,
      };
    }

    // Nombre no encontrado en el catálogo: degradar confianza si el LLM estaba sobreconfiado
    const candidatosCombinados =
      rankeados.length > 0
        ? rankeados.map((r) => ({
            nombre: r.item.nombreComercial,
            principioActivo: r.item.principioActivo,
            probabilidad: Number(r.score.toFixed(2)),
          }))
        : med.candidatos || [];

    return {
      ...med,
      catalogoId: med.catalogoId || null,
      claseAlergia: med.claseAlergia || null,
      grupoTerapeutico: med.grupoTerapeutico || null,
      confianza: med.confianza === 'ALTA' && rankeados.length > 0 ? 'MEDIA' : med.confianza,
      candidatos: candidatosCombinados,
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
