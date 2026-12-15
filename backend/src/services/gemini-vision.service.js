const PROMPT_SISTEMA = `Eres un asistente especializado en lectura OCR de recetas médicas en Perú (NO das diagnósticos médicos).
Analiza la imagen de la receta y devuelve ÚNICAMENTE un objeto JSON válido con esta estructura exacta:
{
  "medicoEmisor": "Nombre del médico o null",
  "especialidad": "Especialidad médica o null",
  "fechaEmision": "YYYY-MM-DD o null",
  "notasOcr": "Breve nota técnica de legibilidad de la imagen",
  "medicamentos": [
    {
      "nombreLeido": "Texto literal leído en la receta",
      "principioActivo": "Principio activo normalizado en español (ej. Amoxicilina, Ibuprofeno, Losartán)",
      "dosis": "Concentración y cantidad por toma (ej. 500 mg (1 tableta))",
      "frecuenciaHoras": 8,
      "duracionDias": 7,
      "instrucciones": "Indicaciones breves (ej. Tomar después de las comidas)",
      "confianza": "ALTA | MEDIA | BAJA",
      "candidatos": [
        { "nombre": "Opción probable 1", "principioActivo": "Principio 1", "probabilidad": 0.65 },
        { "nombre": "Opción probable 2", "principioActivo": "Principio 2", "probabilidad": 0.25 },
        { "nombre": "Opción probable 3", "principioActivo": "Principio 3", "probabilidad": 0.10 }
      ]
    }
  ]
}
Reglas estrictas:
- Si la caligrafía es difícil o ambigua en un renglón, usa confianza "BAJA" o "MEDIA" e incluye hasta 3 candidatos ordenados por probabilidad.
- Si la letra es clara, usa confianza "ALTA" y candidatos [].
- frecuenciaHoras debe ser un entero entre 1 y 168. duracionDias entre 1 y 365.
- Nunca inventes diagnósticos ni precios.`;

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

async function analizarRecetaConVision({ imageBase64, mimeType, escenarioDemo }) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const primaryModel = (process.env.GEMINI_MODEL || 'gemini-3-flash-preview').trim();
  const modelosCandidatos = [...new Set([primaryModel, 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-flash-latest'])];

  // Si se solicita explícitamente un escenario demo o no hay API key, usar fallback inteligente.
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

  const body = {
    contents: [
      {
        parts: [
          { text: PROMPT_SISTEMA },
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
      temperature: 0.15,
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
        signal: AbortSignal.timeout(30000),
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
