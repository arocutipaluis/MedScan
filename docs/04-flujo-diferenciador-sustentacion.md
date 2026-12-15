# 04. Flujo Diferenciador y Guía para Diapositivas de Sustentación

Este documento resume el **pensamiento de producto** (Sección 2 de la rúbrica) y el **flujo técnico paso a paso del diferenciador** de MedScan para armar directamente las diapositivas y el guion de demostración en vivo.

---

## 1. Fundamento de producto (para las primeras diapositivas)

1. **¿Qué problema real resuelve?**
   En Perú, muchos pacientes reciben recetas manuscritas difíciles de leer y toman varios medicamentos de distintas consultas sin saber si existe una alergia cruzada (por ejemplo, penicilina vs. amoxicilina) o una interacción peligrosa (por ejemplo, losartán + AINE como naproxeno/ibuprofeno), además de olvidar horarios de dosis en casa.
2. **¿Quién es el usuario objetivo?**
   - **Rol 1 — Paciente en casa (`PACIENTE`):** Persona que necesita entender su receta, verificar seguridad antes de tomarla y visualizar sus dosis en un calendario mensual y cronograma diario.
   - **Rol 2 — Cuidador Familiar (`CUIDADOR`):** Familiar o cuidador de apoyo en casa (por ejemplo hijo/a o cónyuge de un adulto mayor) que recibe en vivo únicamente los casos ambiguos (letra dudosa) o con alertas graves para ayudar a confirmar los medicamentos.
3. **¿Cuál es la propuesta de valor?**
   Convertir una fotografía de receta en un plan de tomas seguro y comprensible en segundos, combinando IA visual con reglas clínicas verificables en PostgreSQL y respaldo humano en tiempo real.
4. **¿Qué hace técnicamente diferenciador a MedScan?**
   El encadenamiento **HTML5 Canvas (cliente) → Gemini Vision JSON estricto (+ Fallback) → Motor determinístico de cruce farmacológico en PostgreSQL → Validación farmacéutica en tiempo real por Socket.IO → Cronograma PWA con respaldo offline**.
5. **Delimitación estricta del dominio:**
   No es un ERP de clínicas ni un sistema de ventas de farmacia: no incluye citas, historias clínicas institucionales, stock, precios ni carrito. Incluye aviso visible de herramienta informativa de apoyo.

---

## 2. Flujo paso a paso del diferenciador técnico

```mermaid
sequenceDiagram
  actor P as Paciente (Angular + Canvas)
  participant API as Backend Node/Express
  participant IA as Gemini Vision / Fallback
  participant PG as PostgreSQL (medscan_db)
  participant IO as Socket.IO
  actor F as Cuidador Familiar

  P->>P: 1. Sube foto o muestra y aplica filtros HTML5 Canvas<br/>(Grises, Contraste 135%, Binarización)
  P->>API: 2. POST /api/recetas/escanear (imagen procesada base64 + JWT)
  API->>IA: 3. Solicita JSON estricto (fármacos, dosis, frecuencia, confianza, top-3)
  IA-->>API: 4. Medicamentos detectados (incluye ítems BAJA confianza + candidatos)
  API->>PG: 5. Vincula catálogo (44 meds) + cruza alergias + recetas activas + 22 interacciones
  PG-->>API: 6. Alertas GRAVE/MODERADA/LEVE + guarda receta y tomas del día
  API->>IO: 7. Si hay alerta GRAVE o confianza BAJA -> emite receta:revision_solicitada
  IO-->>F: 8. Llega en vivo al Panel del Cuidador Familiar
  API-->>P: 9. Muestra vista dividida: Foto vs Semáforo de alertas y botones Top-3
  F->>API: 10. POST /api/recetas/:id/validar (corrige principio activo + comentario)
  API->>PG: 11. Actualiza estado a VALIDADA y recalcula tomas
  API->>IO: 12. Emite receta:validada a sala usuario:<pacienteId>
  IO-->>P: 13. Notificación en vivo al Paciente sin recargar página
```

### Paso 1 — Preprocesamiento en el navegador (HTML5 Canvas)
Antes de consumir red o tokens de IA, `escaner.ts` manipula los píxeles de la imagen directamente en `<canvas>` mediante `getImageData` / `putImageData`: convierte a escala de grises por luminancia (`0.299R + 0.587G + 0.114B`), ajusta el factor de contraste (`100%–220%`) y ofrece binarización de tinta oscura para resaltar trazos manuscritos frente al papel.

### Paso 2 — Extracción estructurada con Gemini Vision + Fallback inteligente
`gemini-vision.service.js` envía la imagen preprocesada a Gemini Vision exigiendo una respuesta JSON estricta (`responseMimeType: 'application/json'`) con `nombreLeido`, `principioActivo`, `dosis`, `frecuenciaHoras`, `duracionDias`, `confianza` (`ALTA`/`MEDIA`/`BAJA`) y hasta **3 candidatos probables** (`candidatos[]`) cuando la letra es ilegible. Si `GEMINI_API_KEY` no está definida o excede cuota, activa un fallback estructurado determinístico para que la demostración nunca se detenga.

### Paso 3 — Motor híbrido de cruce farmacológico en PostgreSQL
La IA nunca decide sola la seguridad del paciente. `farmacologia.service.js` contrasta los principios activos extraídos contra datos relacionales verificables en PostgreSQL:
1. **Alergias del paciente (`usuarios.alergias`):** Detecta tanto coincidencia directa (principio activo) como **alergia cruzada por clase** (`catalogo_medicamentos.clase_alergia`, por ejemplo `Amoxicilina` → clase `Penicilina` → alerta `GRAVE`).
2. **Duplicidad terapéutica:** Detecta si dos ítems de la misma receta o de recetas activas previas repiten el mismo principio activo (`MODERADA`).
3. **Interacciones conocidas (`interacciones_conocidas`):** Evalúa todos los pares intra-receta y contra tratamientos activos previos (por ejemplo, `Losartán` activo + `Naproxeno` nuevo → alerta `GRAVE` por riesgo renal y pérdida de control de presión).

### Paso 4 — Apoyo familiar en tiempo real (Socket.IO)
Cuando el motor detecta una alerta `GRAVE`, un medicamento de confianza `BAJA` o cuando el paciente presiona **"Pedir apoyo a mi cuidador"**, el backend emite `receta:revision_solicitada` a la sala `rol:CUIDADOR`. El cuidador visualiza la foto original, las alergias del paciente y los candidatos OCR, corrige el principio activo si hace falta y confirma con **"Confirmar revisión y avisar al paciente"**, disparando `receta:validada` a la sala privada `usuario:<id>` del paciente en vivo.

### Paso 5 — Adherencia diaria y resiliencia Offline (PWA + caché local)
`cronograma.service.js` traduce `frecuencia_horas` y `duracion_dias` en horarios diarios concretos (`08:00`, `20:00`, etc.) insertados de forma idempotente en `tomas_programadas`. El frontend guarda cada respuesta en `localStorage` por usuario y fecha, y registra el Service Worker (`public/sw.js`) con `manifest.webmanifest`, permitiendo al paciente consultar sus horarios de hoy incluso sin conexión a internet.

---

## 3. Guion sugerido para la demo en vivo (4 minutos)

1. **Minuto 0:00–0:45 — Acceso y contexto clínico:** Ingresar como **Paciente** (`paciente@medscan.pe`). Mostrar en **Perfil Clínico** sus alergias (`Penicilina`, `Sulfas`) y en **Mis Recetas** su tratamiento crónico activo (`Losartán 50 mg` + `Omeprazol 20 mg`).
2. **Minuto 0:45–2:00 — Escáner Canvas + IA + Semáforo:** En **Escáner**, cargar la muestra *"Alergia + Interacción grave"*, mover el deslizador de contraste y activar *"Tinta nítida (binarizar)"* para demostrar el filtro en tiempo real en Canvas. Pulsar **Analizar receta**: mostrar las alertas **GRAVES** (alergia a Penicilina por Amoxicilina + choque Losartán/Naproxeno) y corregir el tercer ítem dudoso con un clic en los botones **Top-3 candidatos**.
3. **Minuto 2:00–3:10 — Tiempo real con Socket.IO (dos ventanas):** Abrir una ventana incógnito con **Cuidador Familiar** (`cuidador@medscan.pe`). Mostrar que la receta ya llegó al **Panel de apoyo familiar**, revisar las alergias del paciente, escribir una nota de apoyo y pulsar **Confirmar revisión y avisar al paciente**. Volver a la ventana del Paciente y mostrar la notificación en tiempo real + cambio automático a **Confirmada con cuidador**.
4. **Minuto 3:10–4:00 — Calendario, Tomas de hoy y Guía visual:** Entrar a **Recetas y calendario** para mostrar el calendario mensual con tratamientos activos por día, hacer clic en **Ver horarios** hacia **Tomas de hoy** (anillo de adherencia + franjas Mañana/Tarde/Noche), marcar una toma y cerrar mostrando la **Guía visual** y la adaptabilidad móvil (`375px`).

---

## 4. Créditos de recursos visuales (Sección 9 — Autoría)

- Fotografía de apoyo familiar (`frontend/public/assets/images/cuidado-photo.jpg`): dominio público (Public Domain Mark / Openverse).
- Ilustraciones vectoriales (`login-bg.svg`, `escaner-hero.svg`, `calendario-dosis.svg`, `cuidado-familiar.svg`, `seguridad-ficha.svg`): creadas originalmente para MedScan.
