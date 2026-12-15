# 02. Diccionario de Datos y Modelo Relacional — `medscan_db`

La base de datos PostgreSQL `medscan_db` está definida en [`database/script.sql`](../database/script.sql) con **7 tablas normalizadas**, integridad referencial estricta (`PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `CHECK`), índices para consultas frecuentes y datos semilla orientados al contexto peruano.

---

## 1. Diagrama Entidad–Relación (ER)

```mermaid
erDiagram
  ROLES ||--o{ USUARIOS : "asigna rol"
  USUARIOS ||--o{ RECETAS : "sube recetas"
  USUARIOS ||--o{ RECETAS : "valida como revisor"
  USUARIOS ||--o{ TOMAS_PROGRAMADAS : "cumple dosis"
  RECETAS ||--o{ MEDICAMENTOS_RECETADOS : "contiene"
  CATALOGO_MEDICAMENTOS ||--o{ MEDICAMENTOS_RECETADOS : "normaliza"
  MEDICAMENTOS_RECETADOS ||--o{ TOMAS_PROGRAMADAS : "genera horarios"

  ROLES {
    serial id PK
    varchar codigo UK
    varchar nombre
    text descripcion
  }

  USUARIOS {
    serial id PK
    integer rol_id FK
    varchar nombre
    varchar email UK
    varchar password_hash
    text_arr alergias
    text_arr condiciones_cronicas
    boolean activo
    timestamp creado_en
  }

  CATALOGO_MEDICAMENTOS {
    serial id PK
    varchar nombre_comercial
    varchar principio_activo
    varchar concentracion
    varchar forma_farmaceutica
    varchar grupo_terapeutico
    varchar clase_alergia
    text indicacion_resumen
    text advertencia_clave
  }

  INTERACCIONES_CONOCIDAS {
    serial id PK
    varchar principio_a
    varchar principio_b
    varchar severidad
    text explicacion
    text recomendacion
  }

  RECETAS {
    serial id PK
    integer usuario_id FK
    text imagen_ref
    varchar medico_emisor
    varchar especialidad
    date fecha_emision
    text notas_ocr
    varchar estado
    boolean activa
    integer revisado_por FK
    timestamp revisado_en
    text comentario_revisor
    timestamp creado_en
  }

  MEDICAMENTOS_RECETADOS {
    serial id PK
    integer receta_id FK
    integer catalogo_id FK
    varchar nombre_leido
    varchar principio_activo
    varchar dosis
    integer frecuencia_horas
    integer duracion_dias
    text instrucciones
    varchar confianza
    jsonb candidatos_json
    boolean confirmado
  }

  TOMAS_PROGRAMADAS {
    serial id PK
    integer usuario_id FK
    integer medicamento_recetado_id FK
    date fecha_programada
    time hora_programada
    varchar estado
    timestamp tomada_en
    text nota
  }
```

---

## 2. Diccionario de tablas

### 2.1 `roles` (2 registros semilla)
Define los perfiles autorizados dentro de la plataforma.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Identificador del rol |
| `nombre` | `VARCHAR(30)` | `NOT NULL UNIQUE`, `CHECK (nombre IN ('PACIENTE', 'CUIDADOR'))` | Código de autorización usado en JWT y `roleGuard` |
| `nombre` | `VARCHAR(80)` | `NOT NULL` | Nombre legible del rol |
| `descripcion` | `TEXT` | `NOT NULL` | Alcance operativo del rol |

### 2.2 `usuarios` (2 cuentas demo semilla)
Almacena pacientes en casa y cuidadores familiares de apoyo, incluyendo el perfil de salud del paciente.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Identificador único del usuario |
| `rol_id` | `INTEGER` | `NOT NULL REFERENCES roles(id)` | Rol asignado |
| `nombre` | `VARCHAR(100)` | `NOT NULL`, `CHECK (length(trim(nombre)) >= 2)` | Nombre completo |
| `email` | `VARCHAR(120)` | `NOT NULL UNIQUE` | Correo electrónico de acceso |
| `password_hash` | `VARCHAR(120)` | `NOT NULL` | Hash `bcrypt` (nunca texto plano) |
| `alergias` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Alergias declaradas (ej. `Penicilina`, `Sulfas`) usadas por el motor farmacológico |
| `condiciones_cronicas` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Condiciones base del paciente visibles para el revisor |
| `activo` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Permite deshabilitar una cuenta |
| `creado_en` | `TIMESTAMP` | `NOT NULL DEFAULT (now() AT TIME ZONE 'utc')` | Fecha de registro |

### 2.3 `catalogo_medicamentos` (44 medicamentos semilla de uso frecuente en Perú)
Referencia clínica oficial (sin precios ni inventario) para normalizar principios activos y clases de alergia.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Identificador del medicamento |
| `nombre_comercial` | `VARCHAR(120)` | `NOT NULL` | Nombre frecuente en receta peruana (ej. Amoxil, Apronax, Panadol) |
| `principio_activo` | `VARCHAR(120)` | `NOT NULL` | Denominación común internacional (ej. Amoxicilina, Naproxeno) |
| `concentracion` | `VARCHAR(60)` | `NOT NULL` | Concentración estándar (ej. `500 mg`) |
| `forma_farmaceutica` | `VARCHAR(60)` | `NOT NULL` | Tableta, cápsula, jarabe, inhalador, etc. |
| `grupo_terapeutico` | `VARCHAR(100)` | `NOT NULL` | Familia terapéutica (AINE, Antibiótico, Antihipertensivo, etc.) |
| `clase_alergia` | `VARCHAR(80)` | `NULL` | Clase alergénica (ej. `Penicilina`, `AINE`, `Sulfas`, `Macrólidos`) para detectar alergias cruzadas |
| `indicacion_resumen` | `TEXT` | `NOT NULL` | Resumen breve informativo |
| `advertencia_clave` | `TEXT` | `NULL` | Precaución relevante de uso en casa |
| *(Índice/Unique)* | `UNIQUE(nombre_comercial, concentracion)` | — | Evita duplicados en el catálogo |

### 2.4 `interacciones_conocidas` (22 pares semilla)
Base de conocimiento determinística evaluada en el backend cada vez que se escanea o edita una receta.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Identificador del par de interacción |
| `principio_a` | `VARCHAR(120)` | `NOT NULL` | Primer principio activo |
| `principio_b` | `VARCHAR(120)` | `NOT NULL`, `CHECK (lower(principio_a) <> lower(principio_b))` | Segundo principio activo |
| `severidad` | `VARCHAR(20)` | `NOT NULL`, `CHECK (severidad IN ('LEVE', 'MODERADA', 'GRAVE'))` | Nivel del semáforo de seguridad |
| `explicacion` | `TEXT` | `NOT NULL` | Explicación clara en español del riesgo clínico |
| `recomendacion` | `TEXT` | `NOT NULL` | Orientación concreta para el paciente |
| *(Unique)* | `UNIQUE(principio_a, principio_b)` | — | Garantiza unicidad del par |

### 2.5 `recetas` (2 recetas semilla)
Historial de recetas cargadas por cada paciente y estado de su validación farmacéutica.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Identificador de la receta |
| `usuario_id` | `INTEGER` | `NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE` | Paciente propietario |
| `imagen_ref` | `TEXT` | `NULL` | Data URL / referencia de la imagen procesada |
| `medico_emisor` | `VARCHAR(120)` | `NULL` | Nombre del médico leído en la receta |
| `especialidad` | `VARCHAR(100)` | `NULL` | Especialidad médica si figura |
| `fecha_emision` | `DATE` | `NOT NULL DEFAULT CURRENT_DATE` | Fecha base para calcular días de tratamiento |
| `notas_ocr` | `TEXT` | `NULL` | Observaciones de legibilidad devueltas por visión artificial |
| `estado` | `VARCHAR(20)` | `NOT NULL DEFAULT 'PROCESADA'`, `CHECK (estado IN ('PROCESADA', 'EN_REVISION', 'VALIDADA'))` | Ciclo de vida de la receta |
| `activa` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Indica si participa en el cruce farmacológico y cronograma diario |
| `revisado_por` | `INTEGER` | `NULL REFERENCES usuarios(id)` | Cuidador familiar que confirmó la revisión |
| `revisado_en` | `TIMESTAMP` | `NULL` | Momento de validación |
| `comentario_revisor` | `TEXT` | `NULL` | Nota clínica enviada al paciente |
| `creado_en` | `TIMESTAMP` | `NOT NULL DEFAULT (now() AT TIME ZONE 'utc')` | Timestamp de creación |

### 2.6 `medicamentos_recetados` (3 ítems semilla)
Ítems estructurados extraídos de cada receta, incluyendo incertidumbre OCR y top-3 candidatos.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Identificador del ítem |
| `receta_id` | `INTEGER` | `NOT NULL REFERENCES recetas(id) ON DELETE CASCADE` | Receta padre |
| `catalogo_id` | `INTEGER` | `NULL REFERENCES catalogo_medicamentos(id)` | Enlace al catálogo oficial si hubo coincidencia |
| `nombre_leido` | `VARCHAR(140)` | `NOT NULL` | Texto leído directamente de la receta |
| `principio_activo` | `VARCHAR(120)` | `NOT NULL` | Principio activo normalizado o editable |
| `dosis` | `VARCHAR(80)` | `NOT NULL` | Dosis indicada (ej. `500 mg (1 tableta)`) |
| `frecuencia_horas` | `INTEGER` | `NOT NULL CHECK (frecuencia_horas BETWEEN 1 AND 168)` | Intervalo entre tomas en horas |
| `duracion_dias` | `INTEGER` | `NOT NULL CHECK (duracion_dias BETWEEN 1 AND 365)` | Duración del tratamiento |
| `instrucciones` | `TEXT` | `NULL` | Indicaciones adicionales (ej. "con alimentos") |
| `confianza` | `VARCHAR(10)` | `NOT NULL DEFAULT 'ALTA'`, `CHECK (confianza IN ('ALTA', 'MEDIA', 'BAJA'))` | Nivel de certeza del lector OCR |
| `candidatos_json` | `JSONB` | `NOT NULL DEFAULT '[]'::jsonb` | Hasta 3 candidatos probables (`nombre`, `principioActivo`, `probabilidad`) |
| `confirmado` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Marca si el paciente o su cuidador confirmó la lectura |

### 2.7 `tomas_programadas` (4 tomas semilla)
Registro diario de adherencia generado automáticamente desde las recetas activas.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Identificador de la toma |
| `usuario_id` | `INTEGER` | `NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE` | Paciente propietario |
| `medicamento_recetado_id` | `INTEGER` | `NOT NULL REFERENCES medicamentos_recetados(id) ON DELETE CASCADE` | Medicamento origen |
| `fecha_programada` | `DATE` | `NOT NULL` | Día de la toma |
| `hora_programada` | `TIME` | `NOT NULL` | Hora calculada según `frecuencia_horas` |
| `estado` | `VARCHAR(15)` | `NOT NULL DEFAULT 'PENDIENTE'`, `CHECK (estado IN ('PENDIENTE', 'TOMADA', 'OMITIDA'))` | Estado de cumplimiento |
| `tomada_en` | `TIMESTAMP` | `NULL` | Hora exacta en que se marcó como `TOMADA` |
| `nota` | `TEXT` | `NULL` | Nota opcional del paciente |
| *(Unique)* | `UNIQUE(medicamento_recetado_id, fecha_programada, hora_programada)` | — | Garantiza sincronización idempotente (`ON CONFLICT DO NOTHING`) |
