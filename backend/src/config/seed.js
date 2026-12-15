require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');
const db = require('./db');

const USUARIOS_DEMO = [
  {
    rol: 'PACIENTE',
    nombre: 'María Fernanda Quispe',
    email: 'paciente@medscan.pe',
    alergias: ['Penicilina', 'Sulfas'],
    condicionesCronicas: ['Hipertensión arterial', 'Gastritis crónica'],
  },
  {
    rol: 'CUIDADOR',
    nombre: 'Carlos Mendoza (Cuidador)',
    email: 'cuidador@medscan.pe',
    alergias: [],
    condicionesCronicas: [],
  },
];

/**
 * Asegura que los usuarios de prueba existan y tengan contraseña "123456" válida.
 * Puede ejecutarse al arrancar el servidor o desde POST /api/auth/seed.
 */
async function asegurarUsuariosDemo() {
  const hash = bcrypt.hashSync('123456', 10);
  const creados = [];

  for (const u of USUARIOS_DEMO) {
    const rolRes = await db.query('SELECT id FROM roles WHERE nombre = $1', [u.rol]);
    if (rolRes.rowCount === 0) continue;
    const rolId = rolRes.rows[0].id;

    const { rows } = await db.query(
      `INSERT INTO usuarios (rol_id, nombre, email, password_hash, alergias, condiciones_cronicas, activo)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       ON CONFLICT (email) DO UPDATE
         SET password_hash = EXCLUDED.password_hash,
             activo = TRUE
       RETURNING id, nombre, email`,
      [rolId, u.nombre, u.email, hash, u.alergias, u.condicionesCronicas]
    );
    creados.push({ ...rows[0], rol: u.rol });
  }
  return creados;
}

/**
 * Crea medscan_db si no existe y ejecuta database/script.sql completo.
 */
async function inicializarBaseCompleta() {
  const cfg = {
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || '',
  };
  const dbName = process.env.PGDATABASE || 'medscan_db';

  const admin = new Client({ ...cfg, database: 'postgres' });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${dbName}"`);
    console.log(`Base de datos ${dbName} creada.`);
  }
  await admin.end();

  const sqlPath = path.resolve(__dirname, '../../../database/script.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const client = new Client({ ...cfg, database: dbName });
  await client.connect();
  const res = await client.query(sql);
  const last = Array.isArray(res) ? res[res.length - 1] : res;
  console.log('Tablas inicializadas:', last.rows);
  await client.end();

  await asegurarUsuariosDemo();
  console.log('Usuarios demo listos: paciente@medscan.pe / cuidador@medscan.pe (clave: 123456)');
}

if (require.main === module) {
  inicializarBaseCompleta()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Error ejecutando seed:', err.message);
      process.exit(1);
    });
}

module.exports = { asegurarUsuariosDemo, inicializarBaseCompleta };
