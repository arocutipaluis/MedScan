const db = require('../config/db');

function aMedicamento(f) {
  if (!f) return null;
  return {
    id: f.id,
    nombreComercial: f.nombre_comercial,
    principioActivo: f.principio_activo,
    concentracion: f.concentracion,
    formaFarmaceutica: f.forma_farmaceutica,
    grupoTerapeutico: f.grupo_terapeutico,
    claseAlergia: f.clase_alergia,
    indicacionResumen: f.indicacion_resumen,
    advertenciaClave: f.advertencia_clave,
  };
}

const CatalogoRepository = {
  async listarTodos(filtro = '') {
    if (filtro && filtro.trim()) {
      const like = `%${filtro.trim()}%`;
      const { rows } = await db.query(
        `SELECT * FROM catalogo_medicamentos
         WHERE nombre_comercial ILIKE $1
            OR principio_activo ILIKE $1
            OR grupo_terapeutico ILIKE $1
         ORDER BY principio_activo, concentracion`,
        [like]
      );
      return rows.map(aMedicamento);
    }
    const { rows } = await db.query(
      'SELECT * FROM catalogo_medicamentos ORDER BY principio_activo, concentracion'
    );
    return rows.map(aMedicamento);
  },

  async buscarPorId(id) {
    const { rows } = await db.query('SELECT * FROM catalogo_medicamentos WHERE id = $1', [id]);
    return aMedicamento(rows[0]);
  },
};

module.exports = CatalogoRepository;
