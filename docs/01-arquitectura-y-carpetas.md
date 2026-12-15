# 01. Arquitectura y Estructura de Carpetas — MedScan

## 1. Visión general de la arquitectura

MedScan implementa una arquitectura Full Stack desacoplada de tres capas con comunicación síncrona vía **API REST (JSON + JWT)** y comunicación bidireccional en tiempo real mediante **Socket.IO**, respaldada por **PostgreSQL** como única fuente de verdad clínica y por **HTML5 Canvas + caché local PWA** en el cliente.

```mermaid
flowchart LR
  subgraph Client["Frontend Angular Standalone + PWA (Puerto 4200)"]
    UI["Vistas Visuales\n(Escáner / Calendario / Cuidador)"]
    Canvas["Preprocesamiento HTML5 Canvas\n(Grises, Contraste, Binarización)"]
    Guards["authGuard + roleGuard\n+ httpInterceptor (Bearer)"]
    Cache["Service Worker + localStorage\n(Cronograma Offline)"]
    UI --> Canvas
    UI --> Guards
    UI --> Cache
  end

  subgraph Server["Backend Node.js + Express 5 + Socket.IO (Puerto 3001)"]
    MW["Middlewares\n(auth, role, validate)"]
    CTRL["Controllers\n(auth, recetas, tomas, catalogo)"]
    SRV["Services\n(gemini-vision, farmacologia, cronograma)"]
    REPO["Repositories\n(SQL parametrizado pg)"]
    IO["Socket.IO\n(salas usuario:id y rol:ROL)"]
    MW --> CTRL --> SRV --> REPO
    CTRL --> IO
  end

  subgraph External["Persistencia e IA"]
    PG[("PostgreSQL\nmedscan_db (7 tablas)")]
    Gem["Google Gemini Vision API\n(+ Fallback inteligente)"]
  end

  Guards -- "REST JSON + JWT" --> MW
  UI <-- "WebSocket en vivo" --> IO
  SRV -- "Imagen procesada" --> Gem
  REPO -- "Queries parametrizadas $1..$n" --> PG
```

---

## 2. Separación de responsabilidades en Backend (`backend/`)

```text
backend/
├── .env.example                 # Plantilla limpia de variables de entorno (sin secretos reales)
├── package.json                 # Dependencias (express, pg, bcryptjs, jsonwebtoken, socket.io, multer)
├── server.js                    # Punto de entrada HTTP + Express + Socket.IO
└── src/
    ├── config/
    │   ├── db.js                # Pool pg, parseo limpio de DATE/TIMESTAMP y verificación de esquema
    │   ├── seed.js              # Creación de medscan_db, ejecución de script.sql y usuarios demo bcrypt
    │   └── socket.js            # Autenticación JWT en handshake Socket.IO y salas por usuario y rol
    ├── middlewares/
    │   ├── authMiddleware.js    # Valida Bearer JWT y carga usuario/alergias vigentes desde PostgreSQL
    │   ├── roleMiddleware.js    # Control de autorización por rol (403 si no corresponde)
    │   └── validateMiddleware.js# Validación de IDs numéricos, 404 uniforme y manejador global de errores
    ├── repositories/
    │   ├── usuario.repository.js     # Consultas de usuarios, login y perfil clínico
    │   ├── catalogo.repository.js    # Búsqueda y listado del catálogo de 44 medicamentos
    │   ├── interaccion.repository.js # Lectura ordenada de interacciones farmacológicas conocidas
    │   ├── receta.repository.js      # Transacciones BEGIN/COMMIT de recetas y medicamentos recetados
    │   └── toma.repository.js        # Tomas programadas idempotentes y resumen de adherencia 7 días
    ├── services/
    │   ├── gemini-vision.service.js  # Llamada a Gemini Vision con JSON estricto + fallback automático
    │   ├── farmacologia.service.js   # Vinculación a catálogo + cruce de alergias, duplicidad e interacciones
    │   └── cronograma.service.js     # Generación de horarios diarios por frecuencia y cálculo de adherencia
    ├── controllers/
    │   ├── auth.controller.js        # Login, registro, perfil clínico y seed demo
    │   ├── catalogo.controller.js    # Consulta de medicamentos e interacciones conocidas
    │   ├── recetas.controller.js     # Escaneo, edición, solicitud de apoyo y confirmación familiar
    │   └── tomas.controller.js       # Cronograma del día, marcado de estado y adherencia
    └── routes/
        ├── auth.routes.js
        ├── catalogo.routes.js
        ├── recetas.routes.js
        └── tomas.routes.js
```

**Por qué esta separación por capas:**
- Los **routes** solo declaran endpoints y aplican middlewares (`authMiddleware`, `roleMiddleware`, `validarIdParam`).
- Los **controllers** validan entradas HTTP, coordinan servicios y responden con códigos semánticos (`200`, `201`, `400`, `401`, `403`, `404`, `409`).
- Los **services** concentran la lógica de negocio clínica (visión artificial, motor de interacciones y horarios de dosis) sin acoplarse a Express.
- Los **repositories** encapsulan todas las consultas SQL parametrizadas (`$1, $2...`) contra PostgreSQL, evitando inyección SQL y duplicación.

---

## 3. Estructura del Frontend (`frontend/`)

```text
frontend/
├── angular.json
├── package.json
├── public/
│   ├── assets/images/           # Fondo visual Login, fotografía familiar (PDM) e ilustraciones SVG
│   ├── manifest.webmanifest     # Manifiesto PWA instalable
│   ├── icon.svg                 # Ícono vectorial de MedScan
│   └── sw.js                    # Service Worker (Network-first + caché de respaldo)
└── src/
    ├── index.html               # Carga tipografías Plus Jakarta Sans + IBM Plex Mono y manifiesto PWA
    ├── main.ts                  # Bootstrap standalone y registro del Service Worker
    ├── styles.css               # Sistema de tokens clínicos oscuros de alto contraste y componentes base
    └── app/
        ├── app.config.ts        # provideRouter + provideHttpClient(withInterceptors([httpInterceptor]))
        ├── app.routes.ts        # Rutas lazy-loaded con loadComponent, authGuard y roleGuard
        ├── app.ts / .html / .css# Shell operativo: sidebar desktop, menú grid móvil, canal Socket.IO y aviso clínico
        ├── core/
        │   ├── config/api.config.ts
        │   ├── models/          # Contratos TypeScript estrictos (auth, receta, toma, catalogo)
        │   ├── guards/          # auth.guard.ts y role.guard.ts
        │   ├── interceptors/    # http.interceptor.ts (Bearer JWT + manejo 401/403/500)
        │   └── services/        # auth, socket, recetas, tomas (con caché offline), catalogo
        └── features/
            ├── auth/login/      # Acceso con fondo ilustrado, fotografía familiar y tarjetas demo
            ├── escaner/         # Vista dividida Foto/Canvas HTML5 vs Semáforo visual y tarjetas Top-3
            ├── cronograma/      # Anillo SVG de adherencia, tira de 7 días, franjas Mañana/Tarde/Noche y caché offline
            ├── recetas/         # Calendario mensual interactivo de tratamientos + tarjetas visuales con miniaturas
            ├── perfil/          # Gestión visual de alergias y condiciones crónicas
            ├── cuidador/        # Panel en vivo exclusivo del CUIDADOR familiar (roleGuard)
            └── catalogo/        # Guía visual de 44 medicamentos con íconos por forma y 22 interacciones
```

---

## 4. Decisiones de diseño UX/UI (SaaS Clínico-Asistencial)

- **Cero estética genérica ni administrativa:** No existe banner promocional, ni módulos de citas, inventario, stock o ventas. La aplicación abre directo en tareas operativas del paciente en casa.
- **Paleta clínica oscura exclusiva de alto contraste:** Fondo profundo `#091012`, tarjetas `#111b1e`, calendario destacado `#071318` con borde cian y acento clínico `#2ec4c4`. Los colores semánticos (rojo `#ff6b6b`, ámbar `#f5b43b`, verde `#34d399`) se reservan únicamente para semáforos de severidad, confianza OCR y cumplimiento de tomas.
- **Tipografía legible para dosis:** `Plus Jakarta Sans` para lectura general e `IBM Plex Mono` con `font-variant-numeric: tabular-nums` para horarios, concentraciones y porcentajes de adherencia.
- **Responsive verificado:** Sin desbordamiento horizontal en escritorio (`1440px`), tablet (`768px`) ni móvil (`375px`), con menú adaptativo y vistas divididas que apilan limpiamente en pantallas pequeñas.
