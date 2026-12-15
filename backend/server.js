require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');

const db = require('./src/config/db');
const { asegurarUsuariosDemo } = require('./src/config/seed');
const { inicializarSocket } = require('./src/config/socket');
const { authMiddleware } = require('./src/middlewares/authMiddleware');
const { rutaNoEncontrada, manejadorErrores } = require('./src/middlewares/validateMiddleware');

const authRoutes = require('./src/routes/auth.routes');
const catalogoRoutes = require('./src/routes/catalogo.routes');
const recetasRoutes = require('./src/routes/recetas.routes');
const tomasRoutes = require('./src/routes/tomas.routes');

const app = express();
const PORT = Number(process.env.PORT || 3001);
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:4200';

// 1. Middlewares globales
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json({ limit: '10mb' }));

// 2. Salud del servicio
app.get('/api/salud', (req, res) => {
  res.json({
    servicio: 'MedScan API',
    estado: 'operativo',
    geminiConfigurado: Boolean((process.env.GEMINI_API_KEY || '').trim()),
  });
});

// 3. Rutas públicas y protegidas
app.use('/api/auth', authRoutes);
app.use('/api/catalogo', authMiddleware, catalogoRoutes);
app.use('/api/recetas', authMiddleware, recetasRoutes);
app.use('/api/tomas', authMiddleware, tomasRoutes);

// 4. Manejo uniforme de 404 y errores
app.use(rutaNoEncontrada);
app.use(manejadorErrores);

const server = http.createServer(app);
inicializarSocket(server, CORS_ORIGIN);

async function iniciar() {
  await db.verificarEsquema();
  await asegurarUsuariosDemo();

  server.listen(PORT, () => {
    console.log(`MedScan API + Socket.IO escuchando en http://localhost:${PORT}`);
  });
}

iniciar().catch((err) => {
  console.error('No se pudo iniciar MedScan Backend:', err.message);
  process.exit(1);
});
