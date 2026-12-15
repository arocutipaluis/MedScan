# 03. API REST y Eventos Socket.IO — MedScan

Base URL local del backend: `http://localhost:3001/api`  
Servidor WebSocket (Socket.IO): `http://localhost:3001`

---

## 1. Convenciones de autenticación y códigos HTTP

- Todas las rutas protegidas requieren cabecera `Authorization: Bearer <JWT>`.
- Códigos HTTP manejados de forma uniforme:
  - `200 OK`: Consulta o actualización exitosa.
  - `201 Created`: Recurso creado (registro de paciente o receta escaneada).
  - `400 Bad Request`: Validación de entrada fallida (formato de correo, ID no numérico, rango inválido o JSON mal formado).
  - `401 Unauthorized`: Token ausente, expirado o credenciales incorrectas.
  - `403 Forbidden`: Usuario autenticado cuyo rol no tiene permiso para el recurso o intenta acceder a datos de otro paciente.
  - `404 Not Found`: Ruta o registro inexistente.
  - `409 Conflict`: Correo ya registrado o conflicto de unicidad.
  - `500 Internal Server Error`: Error no controlado capturado por `manejadorErrores`.

---

## 2. Endpoints REST

### 2.1 Salud y Autenticación (`/api/salud`, `/api/auth`)

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `GET` | `/api/salud` | Público | Verifica disponibilidad del servicio y si `GEMINI_API_KEY` está configurada |
| `POST` | `/api/auth/login` | Público | Autentica con `email` y `password`, devuelve `{ token, usuario }` |
| `POST` | `/api/auth/registro` | Público | Crea cuenta de `PACIENTE` con alergias y condiciones crónicas iniciales (`201`) |
| `POST` | `/api/auth/seed` | Público | Garantiza los usuarios demo (`paciente@medscan.pe` y `cuidador@medscan.pe`) |
| `GET` | `/api/auth/perfil` | Autenticado | Devuelve el perfil clínico actual del usuario autenticado |
| `PATCH` | `/api/auth/perfil` | Autenticado | Actualiza nombre, arreglo de `alergias` y `condicionesCronicas` |

### 2.2 Catálogo Farmacológico (`/api/catalogo`)

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `GET` | `/api/catalogo?q=texto` | Autenticado | Lista o filtra los 44 medicamentos frecuentes por nombre comercial, principio activo o grupo |
| `GET` | `/api/catalogo/interacciones` | Autenticado | Lista las 22 interacciones conocidas ordenadas por severidad (`GRAVE` → `MODERADA` → `LEVE`) |

### 2.3 Recetas, Escáner IA y Apoyo Familiar (`/api/recetas`)

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `POST` | `/api/recetas/escanear` | `PACIENTE` | Recibe `imagenBase64` (o `multipart/form-data` en campo `imagen`) y opcional `escenarioDemo`. Ejecuta Gemini Vision/Fallback, vincula catálogo, corre motor de interacciones/alergias, guarda en PostgreSQL, sincroniza tomas y emite `receta:revision_solicitada` si hay alerta grave o confianza `BAJA` (`201`) |
| `GET` | `/api/recetas` | `PACIENTE` | Lista el historial de recetas del paciente con sus medicamentos y resumen de alertas |
| `GET` | `/api/recetas/:id` | `PACIENTE` (dueño) o `CUIDADOR` | Devuelve receta completa, alertas vigentes y bandera `requiereRevisionHumana` |
| `PATCH` | `/api/recetas/:id/medicamentos/:medId` | `PACIENTE` (dueño) o `CUIDADOR` | Edita un medicamento o aplica uno de los Top-3 candidatos, re-vincula al catálogo, recalcula alertas y actualiza el cronograma del día |
| `POST` | `/api/recetas/:id/solicitar-revision` | `PACIENTE` (dueño) | Cambia estado a `EN_REVISION` y notifica en tiempo real vía Socket.IO al rol `CUIDADOR` |
| `PATCH` | `/api/recetas/:id/estado-activo` | `PACIENTE` (dueño) | Activa o archiva (`{ activa: boolean }`) una receta del calendario y cruce activo |
| `GET` | `/api/recetas/revision/bandeja?soloPendientes=true\|false` | `CUIDADOR` | Lista la cola de recetas `EN_REVISION` (y opcionalmente `VALIDADA`) con alergias del paciente y alertas evaluadas |
| `POST` | `/api/recetas/:id/validar` | `CUIDADOR` | Aplica correcciones opcionales, guarda `comentarioRevisor`, cambia estado a `VALIDADA`, sincroniza tomas y emite `receta:validada` al paciente en vivo |

### 2.4 Cronograma Diario y Adherencia (`/api/tomas`)

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `GET` | `/api/tomas/hoy?fecha=YYYY-MM-DD` | `PACIENTE` | Sincroniza de forma idempotente y devuelve las tomas programadas del día + resumen de adherencia |
| `PATCH` | `/api/tomas/:id` | `PACIENTE` (dueño) | Cambia estado de una toma a `TOMADA`, `PENDIENTE` u `OMITIDA` (con nota opcional) |
| `GET` | `/api/tomas/adherencia?dias=7` | `PACIENTE` | Devuelve porcentaje global y desglose diario de cumplimiento de los últimos `N` días (1–30) |

---

## 3. Protocolo en tiempo real (Socket.IO)

### 3.1 Autenticación y Salas
Al conectar, el cliente Angular envía el JWT en `auth: { token }`. El middleware de `src/config/socket.js` verifica la firma y suscribe el socket automáticamente a dos salas aisladas:
- `usuario:<id>` — notificaciones privadas del paciente.
- `rol:<PACIENTE|CUIDADOR>` — difusión dirigida al panel del cuidador familiar.

### 3.2 Eventos emitidos por el servidor

| Evento | Sala destino | Disparador | Payload clave |
|---|---|---|---|
| `conexion:confirmada` | Socket entrante | Conexión JWT exitosa | `{ usuarioId, rol }` |
| `receta:revision_solicitada` | `rol:CUIDADOR` | Escaneo con alerta `GRAVE` / confianza `BAJA`, o clic en *"Pedir apoyo a mi cuidador"* | `{ recetaId, pacienteNombre, medicoEmisor, motivo, alertasGraves, medicamentosBajaConfianza, creadoEn }` |
| `receta:validada` | `usuario:<pacienteId>` y `rol:CUIDADOR` | Cuidador confirma en `POST /api/recetas/:id/validar` | `{ recetaId, estado: 'VALIDADA', revisadoPorNombre, comentarioRevisor, revisadoEn }` |
