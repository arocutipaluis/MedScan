const RecetaRepository = require('../repositories/receta.repository');
const TomaRepository = require('../repositories/toma.repository');

function hoyLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function horariosPorFrecuencia(frecuenciaHoras) {
  if (frecuenciaHoras >= 24) return ['08:00'];
  if (frecuenciaHoras === 12) return ['08:00', '20:00'];
  if (frecuenciaHoras === 8) return ['07:00', '15:00', '23:00'];
  if (frecuenciaHoras === 6) return ['06:00', '12:00', '18:00', '23:30'];
  const cantidad = Math.max(1, Math.min(6, Math.floor(24 / frecuenciaHoras)));
  const paso = Math.floor(16 / cantidad);
  const horas = [];
  for (let i = 0; i < cantidad; i++) {
    const hh = String(Math.min(23, 7 + i * paso)).padStart(2, '0');
    horas.push(`${hh}:00`);
  }
  return horas;
}

function fechaDentroDeRango(fechaEmision, duracionDias, fechaObjetivo) {
  const inicio = new Date(`${fechaEmision}T00:00:00`);
  const fin = new Date(inicio);
  fin.setDate(fin.getDate() + Math.max(1, duracionDias) - 1);
  const objetivo = new Date(`${fechaObjetivo}T00:00:00`);
  return objetivo >= inicio && objetivo <= fin;
}

async function sincronizarTomasDelDia(usuarioId, fecha = hoyLocal()) {
  const recetas = await RecetaRepository.listarPorUsuario(usuarioId);
  const activas = recetas.filter((r) => r.activa);

  for (const receta of activas) {
    for (const med of receta.medicamentos) {
      if (!fechaDentroDeRango(receta.fechaEmision, med.duracionDias, fecha)) continue;
      const horas = horariosPorFrecuencia(med.frecuenciaHoras);
      for (const hora of horas) {
        await TomaRepository.insertarSiNoExiste({
          usuarioId,
          medicamentoRecetadoId: med.id,
          fechaProgramada: fecha,
          horaProgramada: hora,
        });
      }
    }
  }

  const tomas = await TomaRepository.listarPorFecha(usuarioId, fecha);
  const total = tomas.length;
  const tomadas = tomas.filter((t) => t.estado === 'TOMADA').length;
  const pendientes = tomas.filter((t) => t.estado === 'PENDIENTE').length;
  const omitidas = tomas.filter((t) => t.estado === 'OMITIDA').length;
  const porcentajeAdherencia = total > 0 ? Math.round((tomadas / total) * 100) : 0;

  return {
    fecha,
    resumen: { total, tomadas, pendientes, omitidas, porcentajeAdherencia },
    tomas,
  };
}

module.exports = {
  hoyLocal,
  sincronizarTomasDelDia,
};
