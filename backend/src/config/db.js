const { Pool, types } = require('pg');

// Devolver DATE y TIMESTAMP como texto limpio para evitar desfases de zona horaria.
types.setTypeParser(1082, (val) => val);
types.setTypeParser(1114, (val) => val);

const pool = new Pool({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'medscan_db',
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || '',
});

const TABLAS_ESPERADAS = [
  'roles',
  'usuarios',
  'catalogo_medicamentos',
  'interacciones_conocidas',
  'recetas',
  'medicamentos_recetados',
  'tomas_programadas',
];

async function query(sql, params = []) {
  return pool.query(sql, params);
}

async function verificarEsquema() {
  const { rows } = await pool.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = ANY($1)`,
    [TABLAS_ESPERADAS]
  );
  const encontradas = new Set(rows.map((r) => r.table_name));
  const faltantes = TABLAS_ESPERADAS.filter((t) => !encontradas.has(t));
  if (faltantes.length > 0) {
    throw new Error(
      `Faltan tablas en PostgreSQL (${process.env.PGDATABASE || 'medscan_db'}): ${faltantes.join(', ')}. ` +
        'Ejecuta database/script.sql o npm run seed antes de iniciar.'
    );
  }
}

module.exports = { pool, query, verificarEsquema };
