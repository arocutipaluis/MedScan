# MedScan — Lector de Recetas Médicas, Detector de Interacciones y Cronograma de Tomas

> **Aviso informativo:** MedScan es una herramienta personal de apoyo para el paciente y su familia en casa. No realiza diagnósticos médicos ni reemplaza la evaluación de un profesional de salud.

MedScan es una aplicación web Full Stack diseñada para ayudar a los pacientes a interpretar sus recetas médicas manuscritas o impresas, cruzar sus principios activos contra tratamientos activos y alergias declaradas en PostgreSQL, recibir apoyo en tiempo real de un **cuidador familiar** cuando existen dudas o alertas graves y organizar su calendario visual de recetas y cronograma diario de tomas con soporte offline (PWA).

---

## 1. Requisitos previos

- **Node.js** `>= 20.x` y `npm`
- **PostgreSQL** `>= 15.x` ejecutándose localmente
- *(Opcional)* Clave de API de **Google Gemini Vision** (`GEMINI_API_KEY`). Si no se configura, MedScan activa automáticamente un modo fallback inteligente para pruebas y sustentación sin interrupciones.

---

## 2. Instalación y ejecución desde cero

### Paso 1 — Configurar variables de entorno del Backend

En la carpeta `backend/`, copia `.env.example` a `.env` y ajusta las credenciales de tu instancia local de PostgreSQL:

```env
PORT=3001
JWT_SECRET=reemplazar-por-clave-segura
JWT_EXPIRES_IN=24h

PGHOST=localhost
PGPORT=5432
PGDATABASE=medscan_db
PGUSER=postgres
PGPASSWORD=tu_password_postgres

GEMINI_API_KEY=
GEMINI_MODEL=gemini-3-flash-preview

CORS_ORIGIN=http://localhost:4200
```

### Paso 2 — Instalar dependencias e inicializar PostgreSQL (`medscan_db`)

```bash
cd backend
npm install
npm run seed
```

El script `npm run seed` crea la base de datos `medscan_db` si no existe, ejecuta `database/script.sql` (7 tablas relacionales, restricciones `PK`/`FK`/`UNIQUE`/`CHECK`, 57 medicamentos frecuentes en Perú y 24 interacciones farmacológicas conocidas) y garantiza los usuarios de prueba con contraseñas cifradas con `bcrypt`.

*(Alternativamente puedes ejecutar `database/script.sql` directamente en pgAdmin sobre `medscan_db` y luego `npm run seed` para actualizar las claves demo).*

### Paso 3 — Iniciar el Backend (API REST + Socket.IO)

```bash
cd backend
npm start
```

El servidor quedará activo en `http://localhost:3001` (salud verificable en `GET http://localhost:3001/api/salud`).

### Paso 4 — Instalar e iniciar el Frontend (Angular Standalone + PWA)

En una segunda terminal:

```bash
cd frontend
npm install
npm start
```

Abre `http://localhost:4200` en tu navegador.

---

## 3. Credenciales de prueba

| Rol | Correo | Contraseña | Vista principal |
|---|---|---|---|
| `PACIENTE` | `paciente@medscan.pe` | `123456` | Tomas de hoy (`/cronograma` — vista inicial), Escáner visual (`/escaner`), Recetas y calendario mensual (`/recetas`), Mis alergias (`/perfil`), Guía visual (`/catalogo`) |
| `CUIDADOR` | `cuidador@medscan.pe` | `123456` | Panel en vivo de apoyo familiar (`/cuidador`), Guía visual (`/catalogo`) |

La pantalla de acceso incluye botones rápidos para iniciar sesión con ambos perfiles demo.

---

## 4. Documentación técnica (`docs/`)

- [`docs/01-arquitectura-y-carpetas.md`](docs/01-arquitectura-y-carpetas.md) — Arquitectura por capas, árbol de carpetas y decisiones de diseño UX/UI.
- [`docs/02-diccionario-de-datos.md`](docs/02-diccionario-de-datos.md) — Diagrama ER y diccionario completo de las 7 tablas de PostgreSQL.
- [`docs/03-api-rest-y-socketio.md`](docs/03-api-rest-y-socketio.md) — Referencia de endpoints REST, roles, códigos HTTP y eventos Socket.IO.
- [`docs/04-flujo-diferenciador-sustentacion.md`](docs/04-flujo-diferenciador-sustentacion.md) — Guion técnico paso a paso para las diapositivas de sustentación.
