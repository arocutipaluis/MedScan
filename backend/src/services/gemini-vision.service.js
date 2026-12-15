const PROMPT_BASE = `Eres un experto en lectura OCR de recetas médicas manuscritas de Perú (vademécum comercial DIGEMID / Latinoamérica). NO das diagnósticos ni precios.

METODOLOGÍA OBLIGATORIA ANTES DE RESPONDER:
1. Lee primero el MEMBRETE y el SELLO del médico para identificar la ESPECIALIDAD MÉDICA exacta (ej. Oftalmología, Pediatría, Cardiología, Traumatología, Ginecología, Dermatología).
2. TODOS los medicamentos y sus candidatos DEBEN existir realmente en Perú/Latinoamérica y ser COHERENTES con esa especialidad (si el membrete es Oftalmología, solo considera colirios/gotas/ungüentos oftálmicos y su esquema clínico típico; jamás sugieras medicamentos de otra especialidad).
3. Separa visualmente la tinta del lapicero (azul o negra) de marcas de agua, sellos o logos grises impresos en el papel.
4. En caligrafía médica manuscrita, evalúa confusiones frecuentes de trazos: C↔F↔L, Z↔F↔T, x↔p↔r, d↔s, m↔n, a↔o, u↔e. Si aparece una barra '/' entre dos nombres, suelen ser marcas equivalentes o alternativas del mismo principio activo.
5. Contrasta prioritariamente cada renglón manuscrito contra el CATÁLOGO DE REFERENCIA PERUANO adjunto cuando la especialidad o las letras coincidan parcialmente (tolerando 1-2 letras confusas por caligrafía).
6. Si una palabra manuscrita es ambigua o no coincide con certeza con un medicamento real, usa confianza "BAJA" o "MEDIA" y entrega hasta 3 candidatos REALES de esa especialidad ordenados por probabilidad. NUNCA marques "ALTA" si estás adivinando un nombre comercial dudoso.
7. Si la receta no especifica frecuencia ni duración (solo cantidad como #01 o cx30), devuelve frecuenciaHoras: null y duracionDias: null.

Devuelve ÚNICAMENTE un objeto JSON válido con esta estructura exacta:
{
  "medicoEmisor": "Nombre del médico o null",
  "especialidad": "Especialidad médica exacta o null",
  "fechaEmision": "YYYY-MM-DD o null",
  "notasOcr": "Breve nota técnica de legibilidad y especialidad detectada",
  "medicamentos": [
    {
      "nombreLeido": "Marca comercial identificada o texto literal",
      "principioActivo": "Principio activo normalizado en español",
      "dosis": "Concentración y forma farmacéutica (ej. 5 mg/mL - Gotas oftálmicas)",
      "frecuenciaHoras": null,
      "duracionDias": null,
      "instrucciones": "Indicaciones escritas o cantidad (ej. Frasco #01)",
      "confianza": "ALTA | MEDIA | BAJA",
      "candidatos": [
        { "nombre": "Opción real 1", "principioActivo": "Principio 1", "probabilidad": 0.70 },
        { "nombre": "Opción real 2", "principioActivo": "Principio 2", "probabilidad": 0.20 }
      ]
    }
  ]
}`;

const ESCENARIOS_FALLBACK = {
  riesgo_completo: () => ({
    medicoEmisor: 'Dr. Ricardo Vargas Lazo',
    especialidad: 'Traumatología y Ortopedia',
    fechaEmision: new Date().toISOString().slice(0, 10),
    notasOcr: 'Modo fallback inteligente (sin cuota Gemini). Se detectó caligrafía manuscrita ambigua en el tercer ítem.',
    medicamentos: [
      {
        nombreLeido: 'Ibuprofeno 400 mg',
        principioActivo: 'Ibuprofeno',
        dosis: '400 mg (1 tableta)',
        frecuenciaHoras: 8,
        duracionDias: 5,
        instrucciones: 'Tomar después de las comidas',
        confianza: 'ALTA',
        candidatos: [],
      },
      {
        nombreLeido: 'Amoxicilina 500 mg',
        principioActivo: 'Amoxicilina',
        dosis: '500 mg (1 cápsula)',
        frecuenciaHoras: 8,
        duracionDias: 7,
        instrucciones: 'Completar el esquema de 7 días',
        confianza: 'MEDIA',
        candidatos: [
          { nombre: 'Amoxicilina 500 mg', principioActivo: 'Amoxicilina', probabilidad: 0.78 },
          { nombre: 'Azitromicina 500 mg', principioActivo: 'Azitromicina', probabilidad: 0.14 },
          { nombre: 'Cefalexina 500 mg', principioActivo: 'Cefalexina', probabilidad: 0.08 },
        ],
      },
      {
        nombreLeido: 'Dexam... 4 mg (trazo borroso)',
        principioActivo: 'Dexametasona',
        dosis: '4 mg (1 tableta)',
        frecuenciaHoras: 24,
        duracionDias: 3,
        instrucciones: 'Tomar por la mañana con desayuno',
        confianza: 'BAJA',
        candidatos: [
          { nombre: 'Dexametasona 4 mg', principioActivo: 'Dexametasona', probabilidad: 0.61 },
          { nombre: 'Diclofenaco 50 mg', principioActivo: 'Diclofenaco', probabilidad: 0.24 },
          { nombre: 'Prednisona 20 mg', principioActivo: 'Prednisona', probabilidad: 0.15 },
        ],
      },
    ],
  }),

  receta_segura: () => ({
    medicoEmisor: 'Dra. Patricia Morales Choque',
    especialidad: 'Medicina General',
    fechaEmision: new Date().toISOString().slice(0, 10),
    notasOcr: 'Modo fallback inteligente. Lectura nítida impresa, sin ambigüedades.',
    medicamentos: [
      {
        nombreLeido: 'Paracetamol 500 mg',
        principioActivo: 'Paracetamol',
        dosis: '500 mg (1 tableta)',
        frecuenciaHoras: 8,
        duracionDias: 4,
        instrucciones: 'Solo si presenta dolor o fiebre > 38 °C',
        confianza: 'ALTA',
        candidatos: [],
      },
      {
        nombreLeido: 'Cetirizina 10 mg',
        principioActivo: 'Cetirizina',
        dosis: '10 mg (1 tableta)',
        frecuenciaHoras: 24,
        duracionDias: 7,
        instrucciones: 'Tomar por la noche',
        confianza: 'ALTA',
        candidatos: [],
      },
    ],
  }),

  duda_manuscrita: () => ({
    medicoEmisor: 'Dr. Jorge Apaza Quispe',
    especialidad: 'Cardiología',
    fechaEmision: new Date().toISOString().slice(0, 10),
    notasOcr: 'Modo fallback inteligente. Trazo manuscrito en primera línea requiere confirmación.',
    medicamentos: [
      {
        nombreLeido: 'Clopid... 75 mg',
        principioActivo: 'Clopidogrel',
        dosis: '75 mg (1 tableta)',
        frecuenciaHoras: 24,
        duracionDias: 30,
        instrucciones: 'Una vez al día después del almuerzo',
        confianza: 'BAJA',
        candidatos: [
          { nombre: 'Clopidogrel 75 mg', principioActivo: 'Clopidogrel', probabilidad: 0.64 },
          { nombre: 'Clorfenamina 4 mg', principioActivo: 'Clorfenamina', probabilidad: 0.22 },
          { nombre: 'Claritromicina 500 mg', principioActivo: 'Claritromicina', probabilidad: 0.14 },
        ],
      },
      {
        nombreLeido: 'Atorvastatina 20 mg',
        principioActivo: 'Atorvastatina',
        dosis: '20 mg (1 tableta)',
        frecuenciaHoras: 24,
        duracionDias: 30,
        instrucciones: 'Tomar por la noche',
        confianza: 'ALTA',
        candidatos: [],
      },
    ],
  }),
};

function construirPromptConCatalogo(catalogoReferencia = []) {
  if (!Array.isArray(catalogoReferencia) || catalogoReferencia.length === 0) {
    return PROMPT_BASE;
  }
  const lineas = catalogoReferencia.map(
    (c) => `- ${c.nombreComercial} => ${c.principioActivo} (${c.concentracion}, ${c.formaFarmaceutica}, ${c.grupoTerapeutico})`
  );
  return `${PROMPT_BASE}\n\nCATÁLOGO DE REFERENCIA PERUANO (PostgreSQL medscan_db):\n${lineas.join('\n')}`;
}

function normalizarRespuestaIa(crudo) {
  const hoy = new Date().toISOString().slice(0, 10);
  const meds = Array.isArray(crudo?.medicamentos) ? crudo.medicamentos : [];
  const validos = meds
    .filter((m) => m && (m.nombreLeido || m.principioActivo))
    .map((m) => {
      const rawFreq = Number(m.frecuenciaHoras);
      const rawDias = Number(m.duracionDias);
      const freq = Number.isInteger(rawFreq) && rawFreq >= 1 ? Math.min(168, rawFreq) : 12;
      const dias = Number.isInteger(rawDias) && rawDias >= 1 ? Math.min(365, rawDias) : 7;
      const conf = ['ALTA', 'MEDIA', 'BAJA'].includes(String(m.confianza || '').toUpperCase())
        ? String(m.confianza).toUpperCase()
        : 'MEDIA';
      const candidatos = Array.isArray(m.candidatos)
        ? m.candidatos.slice(0, 3).map((c) => ({
            nombre: String(c.nombre || '').slice(0, 120),
            principioActivo: String(c.principioActivo || c.nombre || '').slice(0, 120),
            probabilidad: Number(c.probabilidad) > 0 ? Math.min(1, Number(c.probabilidad)) : 0.33,
          }))
        : [];

      return {
        nombreLeido: String(m.nombreLeido || m.principioActivo).trim().slice(0, 140),
        principioActivo: String(m.principioActivo || m.nombreLeido).trim().slice(0, 120),
        dosis: String(m.dosis || '1 unidad').trim().slice(0, 80),
        frecuenciaHoras: freq,
        duracionDias: dias,
        instrucciones: m.instrucciones ? String(m.instrucciones).trim().slice(0, 260) : null,
        confianza: conf,
        candidatos,
      };
    });

  return {
    medicoEmisor: crudo?.medicoEmisor ? String(crudo.medicoEmisor).trim().slice(0, 120) : 'No especificado',
    especialidad: crudo?.especialidad ? String(crudo.especialidad).trim().slice(0, 80) : null,
    fechaEmision: /^\d{4}-\d{2}-\d{2}$/.test(String(crudo?.fechaEmision || '')) ? crudo.fechaEmision : hoy,
    notasOcr: crudo?.notasOcr ? String(crudo.notasOcr).trim() : null,
    medicamentos: validos,
  };
}

function limpiarBase64(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return { base64: '', mimeType: 'image/jpeg' };
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { mimeType: 'image/jpeg', base64: dataUrl };
}

async function analizarRecetaConVision({ imageBase64, mimeType, escenarioDemo, catalogoReferencia = [] }) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const primaryModel = (process.env.GEMINI_MODEL || 'gemini-3-flash-preview').trim();
  const modelosCandidatos = [...new Set([primaryModel, 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-flash-latest'])];

  if (!apiKey || escenarioDemo) {
    const key = ESCENARIOS_FALLBACK[escenarioDemo] ? escenarioDemo : 'riesgo_completo';
    const datos = normalizarRespuestaIa(ESCENARIOS_FALLBACK[key]());
    return {
      ...datos,
      fuenteOcr: 'FALLBACK_INTELIGENTE',
      avisoMotor: apiKey
        ? 'Análisis generado en modo demostración clínica.'
        : 'GEMINI_API_KEY no configurada: análisis generado en modo fallback inteligente para pruebas.',
    };
  }

  const limpio = limpiarBase64(imageBase64);
  const tipo = mimeType || limpio.mimeType;
  const promptCompleto = construirPromptConCatalogo(catalogoReferencia);

  const body = {
    contents: [
      {
        parts: [
          { text: promptCompleto },
          {
            inline_data: {
              mime_type: tipo,
              data: limpio.base64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  };

  let ultimoError = 'Sin respuesta de Gemini Vision';
  for (const model of modelosCandidatos) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(35000),
      });

      if (!res.ok) {
        ultimoError = `${model} HTTP ${res.status}`;
        continue;
      }

      const payload = await res.json();
      const texto = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!texto) {
        ultimoError = `${model} devolvió respuesta vacía`;
        continue;
      }

      const jsonLimpio = texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(jsonLimpio);
      const datos = normalizarRespuestaIa(parsed);
      if (datos.medicamentos.length === 0) {
        ultimoError = `${model} no detectó medicamentos estructurados`;
        continue;
      }

      return {
        ...datos,
        fuenteOcr: `GEMINI_VISION (${model})`,
        avisoMotor: null,
      };
    } catch (err) {
      ultimoError = `${model}: ${err.message}`;
    }
  }

  console.warn(`[MedScan Vision] Fallback activado (${ultimoError})`);
  const datos = normalizarRespuestaIa(ESCENARIOS_FALLBACK.riesgo_completo());
  return {
    ...datos,
    fuenteOcr: 'FALLBACK_INTELIGENTE',
    avisoMotor: 'El servicio Gemini Vision no respondió o superó cuota; se activó el modo fallback inteligente.',
  };
}

module.exports = { analizarRecetaConVision };
