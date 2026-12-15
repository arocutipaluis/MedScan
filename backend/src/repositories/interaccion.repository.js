const db = require('../config/db');

function aInteraccion(f) {
  return {
    id: f.id,
    principioA: f.principio_a,
    principioB: f.principio_b,
    severidad: f.severidad,
    explicacion: f.explicacion,
    recomendacion: f.recomendacion,
  };
}

const InteraccionRepository = {
  async listarTodas() {
    const { rows } = await db.query(
      `SELECT * FROM interacciones_conocidas
       ORDER BY CASE severidad WHEN 'GRAVE' THEN 1 WHEN 'MODERADA' THEN 2 ELSE 3 END, principio_a`
    );
    return rows.map(aInteraccion);
  },
};

module.exports = InteraccionRepository;
