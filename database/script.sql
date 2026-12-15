-- =====================================================================
--  MedScan - Base de Datos PostgreSQL (medscan_db)
--  Lector e Interpretador de Recetas Médicas, Detector de Interacciones
--  Farmacológicas y Cronograma Personal de Tomas
--
--  Ejecutar en pgAdmin conectado a la base de datos medscan_db.
--  Si todavía no existe, crear primero:
--      CREATE DATABASE medscan_db;
-- =====================================================================

DROP TABLE IF EXISTS tomas_programadas;
DROP TABLE IF EXISTS medicamentos_recetados;
DROP TABLE IF EXISTS recetas;
DROP TABLE IF EXISTS interacciones_conocidas;
DROP TABLE IF EXISTS catalogo_medicamentos;
DROP TABLE IF EXISTS usuarios;
DROP TABLE IF EXISTS roles;

-- ---------------------------------------------------------------------
-- 1. roles: perfiles de acceso del sistema
-- ---------------------------------------------------------------------
CREATE TABLE roles (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre      VARCHAR(30)  NOT NULL UNIQUE
              CHECK (nombre IN ('PACIENTE', 'CUIDADOR')),
  descripcion VARCHAR(200) NOT NULL
);

-- ---------------------------------------------------------------------
-- 2. usuarios: pacientes en casa y cuidadores familiares de apoyo
-- ---------------------------------------------------------------------
CREATE TABLE usuarios (
  id                   INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rol_id               INTEGER      NOT NULL REFERENCES roles(id),
  nombre               VARCHAR(100) NOT NULL,
  email                VARCHAR(120) NOT NULL UNIQUE,
  password_hash        VARCHAR(120) NOT NULL,
  alergias             TEXT[]       NOT NULL DEFAULT '{}',
  condiciones_cronicas TEXT[]       NOT NULL DEFAULT '{}',
  activo               BOOLEAN      NOT NULL DEFAULT TRUE,
  creado_en            TIMESTAMP    NOT NULL DEFAULT (now() AT TIME ZONE 'utc')
);

-- ---------------------------------------------------------------------
-- 3. catalogo_medicamentos: referencia farmacológica frecuente en Perú
-- ---------------------------------------------------------------------
CREATE TABLE catalogo_medicamentos (
  id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre_comercial   VARCHAR(120) NOT NULL,
  principio_activo   VARCHAR(120) NOT NULL,
  concentracion      VARCHAR(50)  NOT NULL,
  forma_farmaceutica VARCHAR(60)  NOT NULL,
  grupo_terapeutico  VARCHAR(80)  NOT NULL,
  clase_alergia      VARCHAR(60),
  indicacion_resumen VARCHAR(240) NOT NULL,
  advertencia_clave  VARCHAR(240),
  creado_en          TIMESTAMP    NOT NULL DEFAULT (now() AT TIME ZONE 'utc'),
  UNIQUE (nombre_comercial, concentracion)
);
CREATE INDEX idx_catalogo_principio ON catalogo_medicamentos (LOWER(principio_activo));

-- ---------------------------------------------------------------------
-- 4. interacciones_conocidas: pares de principios activos con riesgo
-- ---------------------------------------------------------------------
CREATE TABLE interacciones_conocidas (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  principio_a   VARCHAR(120) NOT NULL,
  principio_b   VARCHAR(120) NOT NULL,
  severidad     VARCHAR(12)  NOT NULL CHECK (severidad IN ('LEVE', 'MODERADA', 'GRAVE')),
  explicacion   TEXT         NOT NULL,
  recomendacion TEXT         NOT NULL,
  UNIQUE (principio_a, principio_b),
  CHECK (LOWER(principio_a) <> LOWER(principio_b))
);

-- ---------------------------------------------------------------------
-- 5. recetas: historial de recetas escaneadas por el paciente
-- ---------------------------------------------------------------------
CREATE TABLE recetas (
  id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id         INTEGER      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  imagen_ref         TEXT,
  medico_emisor      VARCHAR(120),
  especialidad       VARCHAR(80),
  fecha_emision      DATE         NOT NULL DEFAULT CURRENT_DATE,
  notas_ocr          TEXT,
  estado             VARCHAR(20)  NOT NULL DEFAULT 'PROCESADA'
                     CHECK (estado IN ('PROCESADA', 'EN_REVISION', 'VALIDADA')),
  activa             BOOLEAN      NOT NULL DEFAULT TRUE,
  revisado_por       INTEGER      REFERENCES usuarios(id),
  revisado_en        TIMESTAMP,
  comentario_revisor TEXT,
  creado_en          TIMESTAMP    NOT NULL DEFAULT (now() AT TIME ZONE 'utc')
);
CREATE INDEX idx_recetas_usuario ON recetas (usuario_id, creado_en DESC);
CREATE INDEX idx_recetas_estado  ON recetas (estado);

-- ---------------------------------------------------------------------
-- 6. medicamentos_recetados: ítems estructurados extraídos de cada receta
-- ---------------------------------------------------------------------
CREATE TABLE medicamentos_recetados (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  receta_id        INTEGER      NOT NULL REFERENCES recetas(id) ON DELETE CASCADE,
  catalogo_id      INTEGER      REFERENCES catalogo_medicamentos(id),
  nombre_leido     VARCHAR(140) NOT NULL,
  principio_activo VARCHAR(120) NOT NULL,
  dosis            VARCHAR(80)  NOT NULL,
  frecuencia_horas INTEGER      NOT NULL CHECK (frecuencia_horas BETWEEN 1 AND 168),
  duracion_dias    INTEGER      NOT NULL CHECK (duracion_dias BETWEEN 1 AND 365),
  instrucciones    VARCHAR(260),
  confianza        VARCHAR(10)  NOT NULL DEFAULT 'ALTA'
                   CHECK (confianza IN ('ALTA', 'MEDIA', 'BAJA')),
  candidatos_json  JSONB        NOT NULL DEFAULT '[]'::jsonb,
  confirmado       BOOLEAN      NOT NULL DEFAULT FALSE,
  creado_en        TIMESTAMP    NOT NULL DEFAULT (now() AT TIME ZONE 'utc')
);
CREATE INDEX idx_meds_receta ON medicamentos_recetados (receta_id);

-- ---------------------------------------------------------------------
-- 7. tomas_programadas: registro de cumplimiento diario del paciente
-- ---------------------------------------------------------------------
CREATE TABLE tomas_programadas (
  id                      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id              INTEGER     NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  medicamento_recetado_id INTEGER     NOT NULL REFERENCES medicamentos_recetados(id) ON DELETE CASCADE,
  fecha_programada        DATE        NOT NULL,
  hora_programada         TIME        NOT NULL,
  estado                  VARCHAR(12) NOT NULL DEFAULT 'PENDIENTE'
                          CHECK (estado IN ('PENDIENTE', 'TOMADA', 'OMITIDA')),
  tomada_en               TIMESTAMP,
  nota                    VARCHAR(240),
  UNIQUE (medicamento_recetado_id, fecha_programada, hora_programada)
);
CREATE INDEX idx_tomas_usuario_fecha ON tomas_programadas (usuario_id, fecha_programada);

-- =====================================================================
--  DATOS SEMILLA
-- =====================================================================

-- 1. Roles
INSERT INTO roles (nombre, descripcion) VALUES
  ('PACIENTE', 'Paciente en casa: escanea recetas, consulta alertas y gestiona su calendario diario'),
  ('CUIDADOR', 'Cuidador familiar: recibe avisos en vivo de recetas con letra dudosa o alertas graves y apoya en la verificación en casa');

-- 2. Usuarios de prueba (contraseña para ambos: 123456)
INSERT INTO usuarios (rol_id, nombre, email, password_hash, alergias, condiciones_cronicas) VALUES
  (
    1,
    'María Fernanda Quispe',
    'paciente@medscan.pe',
    '$2b$10$YJ6j5bZZ1fzcbBAsA3X8mee/w28QA3q50urZVAd36LJgi8aeakNYu',
    ARRAY['Penicilina', 'Sulfas'],
    ARRAY['Hipertensión arterial', 'Gastritis crónica']
  ),
  (
    2,
    'Carlos Mendoza (Cuidador)',
    'cuidador@medscan.pe',
    '$2b$10$YJ6j5bZZ1fzcbBAsA3X8mee/w28QA3q50urZVAd36LJgi8aeakNYu',
    ARRAY[]::TEXT[],
    ARRAY[]::TEXT[]
  );

-- 3. Catálogo de 42 medicamentos frecuentes en Perú
INSERT INTO catalogo_medicamentos
  (nombre_comercial, principio_activo, concentracion, forma_farmaceutica, grupo_terapeutico, clase_alergia, indicacion_resumen, advertencia_clave)
VALUES
  ('Amoxicilina Genfar', 'Amoxicilina', '500 mg', 'Cápsula', 'Antibiótico betalactámico', 'Penicilina', 'Infecciones respiratorias, óticas o urinarias bacterianas', 'Completar todos los días indicados; riesgo en alergia a penicilinas'),
  ('Augmentin / Amox-Clav', 'Amoxicilina + Ácido Clavulánico', '875/125 mg', 'Tableta', 'Antibiótico betalactámico', 'Penicilina', 'Infecciones bacterianas resistentes', 'Tomar con alimentos para reducir malestar gástrico'),
  ('Panadol / Paracetamol', 'Paracetamol', '500 mg', 'Tableta', 'Analgésico antipirético', NULL, 'Alivio de fiebre y dolor leve a moderado', 'No exceder 4 g en 24 horas para proteger el hígado'),
  ('Paracetamol Forte', 'Paracetamol', '1 g', 'Tableta', 'Analgésico antipirético', NULL, 'Dolor moderado y fiebre', 'Evitar combinar con antigripales que ya contengan paracetamol'),
  ('Ibuprofeno Medrock', 'Ibuprofeno', '400 mg', 'Tableta', 'Antiinflamatorio (AINE)', 'AINEs', 'Dolor inflamatorio, fiebre y cefalea', 'Tomar después de las comidas; precaución en gastritis e hipertensión'),
  ('Ibuprofeno 600', 'Ibuprofeno', '600 mg', 'Tableta', 'Antiinflamatorio (AINE)', 'AINEs', 'Inflamación musculoesquelética intensa', 'Evitar uso prolongado sin control médico'),
  ('Apronax / Naproxeno', 'Naproxeno', '550 mg', 'Tableta', 'Antiinflamatorio (AINE)', 'AINEs', 'Dolor articular, muscular o dental', 'No duplicar con otros AINEs como ibuprofeno o diclofenaco'),
  ('Diclofenaco Sódico', 'Diclofenaco', '50 mg', 'Tableta', 'Antiinflamatorio (AINE)', 'AINEs', 'Dolor agudo osteomuscular', 'Precaución en riesgo cardiovascular y úlcera péptica'),
  ('Ketorolaco', 'Ketorolaco', '10 mg', 'Tableta', 'Antiinflamatorio (AINE)', 'AINEs', 'Dolor agudo de corto plazo', 'No usar más de 5 días continuos'),
  ('Celecoxib', 'Celecoxib', '200 mg', 'Cápsula', 'AINE selectivo COX-2', 'Sulfas', 'Artritis y dolor inflamatorio', 'Precaución en alergia a sulfonamidas'),
  ('Aspirina Protect', 'Ácido Acetilsalicílico', '100 mg', 'Tableta entérica', 'Antiagregante plaquetario', 'AINEs', 'Prevención cardiovascular secundaria', 'Aumenta riesgo de sangrado con anticoagulantes o AINEs'),
  ('Antalgina / Metamizol', 'Metamizol', '500 mg', 'Tableta', 'Analgésico antipirético', 'Pirazolonas', 'Fiebre alta y dolor visceral o agudo', 'Suspender ante fiebre persistente o lesiones en mucosa'),
  ('Omeprazol', 'Omeprazol', '20 mg', 'Cápsula', 'Inhibidor bomba de protones', NULL, 'Gastritis, reflujo gastroesofágico y protección gástrica', 'Tomar 30 minutos antes del desayuno'),
  ('Esomeprazol', 'Esomeprazol', '40 mg', 'Tableta', 'Inhibidor bomba de protones', NULL, 'Reflujo erosivo y úlcera gástrica', 'Puede interferir con la activación de clopidogrel'),
  ('Pantoprazol', 'Pantoprazol', '40 mg', 'Tableta', 'Inhibidor bomba de protones', NULL, 'Enfermedad ácido-péptica', 'Menor interacción hepática que omeprazol'),
  ('Losartán Potásico', 'Losartán', '50 mg', 'Tableta', 'Antihipertensivo ARA-II', NULL, 'Control de hipertensión arterial y protección renal', 'Controlar presión arterial y potasio; evitar AINEs frecuentes'),
  ('Valsartán', 'Valsartán', '80 mg', 'Tableta', 'Antihipertensivo ARA-II', NULL, 'Hipertensión arterial e insuficiencia cardíaca', 'No combinar con inhibidores ECA como enalapril'),
  ('Enalapril', 'Enalapril', '10 mg', 'Tableta', 'Antihipertensivo IECA', NULL, 'Hipertensión arterial', 'Vigilar tos seca persistente y niveles de potasio'),
  ('Amlodipino', 'Amlodipino', '5 mg', 'Tableta', 'Antihipertensivo calcioantagonista', NULL, 'Hipertensión arterial y angina', 'Puede causar leve hinchazón de tobillos'),
  ('Hidroclorotiazida', 'Hidroclorotiazida', '25 mg', 'Tableta', 'Diurético tiazídico', 'Sulfas', 'Hipertensión y retención de líquidos', 'Tomar por la mañana para evitar levantarse de noche'),
  ('Furosemida', 'Furosemida', '40 mg', 'Tableta', 'Diurético de asa', 'Sulfas', 'Edema por insuficiencia cardíaca o renal', 'Vigilar hidratación y potasio sanguíneo'),
  ('Espironolactona', 'Espironolactona', '25 mg', 'Tableta', 'Diurético ahorrador de potasio', NULL, 'Insuficiencia cardíaca e hipertensión resistente', 'Riesgo de potasio alto si se combina con enalapril o losartán'),
  ('Metformina', 'Metformina', '850 mg', 'Tableta', 'Antidiabético oral (Biguanida)', NULL, 'Diabetes mellitus tipo 2', 'Tomar junto con las comidas para mejorar tolerancia digestiva'),
  ('Glibenclamida', 'Glibenclamida', '5 mg', 'Tableta', 'Antidiabético oral (Sulfonilurea)', 'Sulfas', 'Diabetes mellitus tipo 2', 'Riesgo de hipoglucemia si se salta comidas'),
  ('Atorvastatina', 'Atorvastatina', '20 mg', 'Tableta', 'Hipolipemiante (Estatina)', NULL, 'Reducción de colesterol LDL y riesgo cardiovascular', 'Reportar dolor muscular intenso inusual'),
  ('Simvastatina', 'Simvastatina', '20 mg', 'Tableta', 'Hipolipemiante (Estatina)', NULL, 'Dislipidemia', 'Tomar por la noche; evitar macrólidos como claritromicina'),
  ('Clopidogrel', 'Clopidogrel', '75 mg', 'Tableta', 'Antiagregante plaquetario', NULL, 'Prevención de trombosis arterial y post-stent', 'Evitar omeprazol; reduce su efecto protector'),
  ('Warfarina Sódica', 'Warfarina', '5 mg', 'Tableta', 'Anticoagulante oral', NULL, 'Prevención de coágulos en fibrilación auricular o trombosis', 'Múltiples interacciones graves con AINEs y antibióticos'),
  ('Azitromicina', 'Azitromicina', '500 mg', 'Tableta', 'Antibiótico macrólido', 'Macrólidos', 'Infecciones respiratorias y atípicas', 'Esquema corto habitual de 3 a 5 días'),
  ('Claritromicina', 'Claritromicina', '500 mg', 'Tableta', 'Antibiótico macrólido', 'Macrólidos', 'Infecciones respiratorias y erradicación de H. pylori', 'Inhibidor enzimático potente: revisar estatinas y anticoagulantes'),
  ('Ciprofloxacino', 'Ciprofloxacino', '500 mg', 'Tableta', 'Antibiótico fluoroquinolona', 'Quinolonas', 'Infecciones urinarias y gastrointestinales', 'Separar 2 horas de lácteos, calcio o antiácidos'),
  ('Levofloxacino', 'Levofloxacino', '500 mg', 'Tableta', 'Antibiótico fluoroquinolona', 'Quinolonas', 'Neumonía adquirida en comunidad e infecciones urinarias', 'Evitar exposición solar intensa'),
  ('Cefalexina', 'Cefalexina', '500 mg', 'Cápsula', 'Antibiótico cefalosporina', 'Betalactámicos', 'Infecciones de piel y vías urinarias', 'Consultar si hubo reacción grave previa a penicilina'),
  ('Bactrim / Sulfametoxazol-TMP', 'Sulfametoxazol + Trimetoprima', '800/160 mg', 'Tableta', 'Antibiótico sulfonamida', 'Sulfas', 'Infecciones urinarias y respiratorias', 'Contraindicado en alergia a sulfas; tomar abundante agua'),
  ('Cetirizina', 'Cetirizina', '10 mg', 'Tableta', 'Antihistamínico 2da gen.', NULL, 'Rinitis alérgica y urticaria', 'Puede provocar leve somnolencia'),
  ('Loratadina', 'Loratadina', '10 mg', 'Tableta', 'Antihistamínico 2da gen.', NULL, 'Alergias respiratorias y cutáneas', 'Baja sedación; una toma diaria'),
  ('Clorfenamina', 'Clorfenamina', '4 mg', 'Tableta', 'Antihistamínico 1ra gen.', NULL, 'Alivio rápido de síntomas alérgicos agudos', 'Produce somnolencia: evitar conducir'),
  ('Dexametasona', 'Dexametasona', '4 mg', 'Tableta', 'Corticoide sistémico', NULL, 'Inflamación severa y reacciones alérgicas', 'Tomar con comida; no suspender bruscamente si el uso supera 7 días'),
  ('Prednisona', 'Prednisona', '20 mg', 'Tableta', 'Corticoide sistémico', NULL, 'Asma aguda, alergias y enfermedades autoinmunes', 'Preferible tomar por la mañana junto con el desayuno'),
  ('Salbutamol Inhalador', 'Salbutamol', '100 mcg', 'Inhalador MDI', 'Broncodilatador', NULL, 'Alivio rápido de broncoespasmo y asma', 'Agitar antes de usar; puede causar leve temblor o palpitaciones'),
  ('Levotiroxina', 'Levotiroxina', '50 mcg', 'Tableta', 'Hormona tiroidea', NULL, 'Hipotiroidismo', 'Tomar en ayunas 30–60 min antes del desayuno y lejos de omeprazol'),
  ('Alprazolam', 'Alprazolam', '0.5 mg', 'Tableta', 'Ansiolítico benzodiacepina', NULL, 'Trastorno de ansiedad agudo', 'Nunca mezclar con opioides (tramadol) ni alcohol'),
  ('Tramadol', 'Tramadol', '50 mg', 'Cápsula', 'Analgésico opioide', NULL, 'Dolor moderado a severo', 'Causa mareos y somnolencia; riesgo grave con benzodiacepinas'),
  ('Fluconazol', 'Fluconazol', '150 mg', 'Cápsula', 'Antifúngico azol', NULL, 'Micosis superficiales y candidiasis', 'Interactúa con warfarina y algunas estatinas'),
  ('Trimebutina', 'Trimebutina', '200 mg', 'Tableta', 'Regulador gastrointestinal', NULL, 'Dolor abdominal y síndrome de intestino irritable', 'Tomar antes de las comidas principales'),
  ('Citol Mox / Vigamox', 'Moxifloxacino', '5 mg/mL (0.5%)', 'Gotas oftálmicas', 'Antibiótico oftálmico quinolona', 'Quinolonas', 'Infecciones oculares bacterianas y profilaxis post-cirugía oftálmica', 'No tocar el gotero con el ojo; esperar 5–10 min entre colirios'),
  ('Proxten Plus / Predcitol', 'Acetato de Prednisolona', '1%', 'Suspensión oftálmica', 'Corticoide oftálmico', NULL, 'Inflamación ocular post-operatoria o alérgica severa', 'Agitar bien el frasco antes de aplicar; no usar sin control oftalmológico'),
  ('Zebesten', 'Bromfenaco', '0.09%', 'Gotas oftálmicas', 'AINE oftálmico', 'AINEs', 'Alivio del dolor e inflamación ocular post-cirugía', 'Espaciar 5–10 minutos respecto a otros colirios; precaución en alergia a AINEs'),
  ('Nevanac', 'Nepafenaco', '0.1%', 'Suspensión oftálmica', 'AINE oftálmico', 'AINEs', 'Inflamación y dolor ocular asociados a cirugía de catarata', 'Agitar antes de instilar; evitar uso con lentes de contacto'),
  ('Tobrex / Tobramicina Oftálmica', 'Tobramicina', '0.3%', 'Gotas oftálmicas', 'Antibiótico oftálmico aminoglucósido', NULL, 'Conjuntivitis e infecciones bacterianas oculares', 'Completar días indicados; no compartir el frasco'),
  ('Tobradex', 'Tobramicina + Dexametasona', '0.3%/0.1%', 'Suspensión oftálmica', 'Antibiótico + Corticoide oftálmico', NULL, 'Inflamación ocular con riesgo de infección bacteriana', 'Agitar antes de usar; controlar presión intraocular si el uso es prolongado'),
  ('Flumetol', 'Fluorometolona', '0.1%', 'Suspensión oftálmica', 'Corticoide oftálmico', NULL, 'Inflamación ocular leve a moderada', 'Agitar bien el frasco; no suspender bruscamente si se indica reducción gradual'),
  ('Acular', 'Ketorolaco Oftálmico', '0.5%', 'Gotas oftálmicas', 'AINE oftálmico', 'AINEs', 'Prurito ocular alérgico e inflamación post-operatoria', 'Puede producir ardor leve transitorio al instilar'),
  ('Krytantek Ofteno', 'Dorzolamida + Timolol + Brimonidina', '2%/0.5%/0.2%', 'Gotas oftálmicas', 'Antiglaucomatoso', NULL, 'Reducción de presión intraocular en glaucoma', 'Presionar el lagrimal 1 minuto tras aplicar; precaución en asma o bradicardia'),
  ('Fotil / Timolol + Pilocarpina', 'Pilocarpina + Timolol', '2%/0.5%', 'Gotas oftálmicas', 'Antiglaucomatoso', NULL, 'Control de glaucoma e hipertensión ocular', 'Puede causar visión borrosa breve o miosis'),
  ('Systane Ultra / Lagricel', 'Polietilenglicol + Propilenglicol', '0.4%/0.3%', 'Gotas oftálmicas', 'Lubricante ocular', NULL, 'Alivio de ojo seco e irritación superficial', 'Aplicar 10 minutos después de gotas con medicamento'),
  ('Oftalmotrisol / Nafazolina', 'Nafazolina', '0.1%', 'Gotas oftálmicas', 'Descongestionante ocular', NULL, 'Alivio temporal de ojo rojo por irritación leve', 'No usar por más de 3–5 días para evitar efecto rebote');

-- 4. Interacciones farmacológicas conocidas (22 pares clínicos)
INSERT INTO interacciones_conocidas (principio_a, principio_b, severidad, explicacion, recomendacion) VALUES
  ('Ibuprofeno', 'Losartán', 'GRAVE', 'Los AINEs como el ibuprofeno reducen el efecto antihipertensivo del losartán y aumentan el riesgo de daño renal agudo.', 'Consultar al médico por una alternativa analgésica como paracetamol y controlar la presión arterial.'),
  ('Naproxeno', 'Losartán', 'GRAVE', 'El naproxeno antagoniza el control de la presión arterial del losartán y sobrecarga la función renal.', 'Evitar la combinación prolongada y confirmar con el médico un reemplazo seguro.'),
  ('Diclofenaco', 'Losartán', 'GRAVE', 'El diclofenaco puede elevar la presión arterial y disminuir la perfusión renal junto a losartán.', 'Consultar alternativa no AINE y evitar automedicación.'),
  ('Ibuprofeno', 'Naproxeno', 'GRAVE', 'Duplicidad terapéutica de AINEs: suma toxicidad gástrica, renal y riesgo de sangrado sin mejorar el alivio.', 'No tomar dos antiinflamatorios AINE a la vez; validar cuál corresponde mantener.'),
  ('Ibuprofeno', 'Diclofenaco', 'GRAVE', 'Duplicidad de AINEs con alto riesgo de gastritis erosiva, úlcera y sangrado digestivo.', 'Suspender uno de los dos previa confirmación con tu médico tratante.'),
  ('Ibuprofeno', 'Ketorolaco', 'GRAVE', 'Combinación contraindicada de dos AINEs potentes con riesgo elevado de hemorragia gastrointestinal.', 'No administrar conjuntamente; consultar inmediatamente al prescriptor.'),
  ('Warfarina', 'Ibuprofeno', 'GRAVE', 'El ibuprofeno potencia el sangrado con warfarina y daña la mucosa gástrica.', 'Evitar AINEs mientras se toma warfarina; consultar al médico.'),
  ('Warfarina', 'Ácido Acetilsalicílico', 'GRAVE', 'Aumenta de forma marcada el riesgo de hemorragias graves al sumar efecto anticoagulante y antiagregante.', 'Usar solo bajo estricta supervisión cardiológica y control INR.'),
  ('Warfarina', 'Ciprofloxacino', 'GRAVE', 'El ciprofloxacino inhibe el metabolismo de la warfarina elevando el INR y el riesgo de sangrado.', 'Requiere vigilancia estrecha de INR o cambio de antibiótico por el médico.'),
  ('Omeprazol', 'Clopidogrel', 'GRAVE', 'El omeprazol bloquea la enzima CYP2C19 que activa al clopidogrel, disminuyendo su protección cardiovascular.', 'Preguntar al médico por cambiar omeprazol a pantoprazol.'),
  ('Esomeprazol', 'Clopidogrel', 'GRAVE', 'El esomeprazol reduce la activación del clopidogrel y compromete su efecto antiagregante.', 'Evaluar sustitución del protector gástrico por pantoprazol con el médico.'),
  ('Claritromicina', 'Simvastatina', 'GRAVE', 'La claritromicina eleva drásticamente los niveles de simvastatina con riesgo de daño muscular severo (rabdomiólisis).', 'No combinar; el médico suele pausar la estatina o cambiar el antibiótico.'),
  ('Alprazolam', 'Tramadol', 'GRAVE', 'Ambos deprimen el sistema nervioso central, con riesgo de sedación profunda y depresión respiratoria.', 'Evitar esta combinación; acudir a evaluación médica si ambos fueron recetados.'),
  ('Losartán', 'Enalapril', 'GRAVE', 'El doble bloqueo del sistema renina-angiotensina aumenta riesgo de hipotensión, potasio alto y fallo renal.', 'Verificar si uno reemplazó al otro; no tomar ambos sin indicación especializada.'),
  ('Enalapril', 'Espironolactona', 'GRAVE', 'Ambos medicamentos retienen potasio, pudiendo causar hiperpotasemia peligrosa para el ritmo cardíaco.', 'Requiere control periódico de electrolitos en sangre por el médico.'),
  ('Ibuprofeno', 'Dexametasona', 'MODERADA', 'Combinar un AINE con un corticoide multiplica el riesgo de gastritis, dolor estomacal y úlcera.', 'Tomar siempre con alimentos y confirmar con el médico si se requiere protector gástrico.'),
  ('Naproxeno', 'Prednisona', 'MODERADA', 'Aumenta la irritación gástrica y la probabilidad de sangrado digestivo.', 'Evitar en ayunas y vigilar dolor abdominal o heces oscuras.'),
  ('Ibuprofeno', 'Ácido Acetilsalicílico', 'MODERADA', 'El ibuprofeno puede bloquear el efecto cardioprotector de la aspirina en dosis baja y elevar irritación gástrica.', 'Si ambos son necesarios, consultar horarios exactos de separación al médico.'),
  ('Metformina', 'Furosemida', 'MODERADA', 'La furosemida puede aumentar los niveles de metformina y predisponer a deshidratación.', 'Mantener adecuada hidratación y monitorear glucosa capilar.'),
  ('Warfarina', 'Azitromicina', 'MODERADA', 'La azitromicina puede potenciar el efecto anticoagulante de la warfarina.', 'Reportar moretones inusuales o sangrado de encías y controlar INR.'),
  ('Levotiroxina', 'Omeprazol', 'LEVE', 'El omeprazol reduce la acidez gástrica y puede disminuir ligeramente la absorción de levotiroxina.', 'Separar la toma de levotiroxina (en ayunas) y mantener un horario constante.'),
  ('Paracetamol', 'Warfarina', 'MODERADA', 'Dosis repetidas altas de paracetamol (>2 g/día por varios días) pueden elevar el efecto anticoagulante.', 'No superar la dosis mínima necesaria y avisar al médico si el uso supera 3 días.'),
  ('Acetato de Prednisolona', 'Bromfenaco', 'LEVE', 'El uso conjunto de corticoide y AINE oftálmico puede retrasar ligeramente la cicatrización corneal y requiere espaciar cada gota.', 'Aplicar con al menos 5 a 10 minutos de separación y respetar la duración indicada por el oftalmólogo.'),
  ('Moxifloxacino', 'Tobramicina', 'MODERADA', 'Uso simultáneo de dos antibióticos oftálmicos: verificar si corresponde combinarlos o si uno reemplaza al otro.', 'Confirmar con el oftalmólogo el orden y horario de aplicación.');

-- 5. Recetas de ejemplo para paciente@medscan.pe (usuario_id = 1)
INSERT INTO recetas
  (usuario_id, imagen_ref, medico_emisor, especialidad, fecha_emision, notas_ocr, estado, activa, revisado_por, revisado_en, comentario_revisor)
VALUES
  (
    1,
    NULL,
    'Dr. Alberto Salas Paredes',
    'Medicina Interna',
    CURRENT_DATE - 3,
    'Receta de control mensual de presión arterial y protección gástrica.',
    'VALIDADA',
    TRUE,
    2,
    (now() AT TIME ZONE 'utc') - INTERVAL '2 days',
    'Tratamiento crónico verificado. Recordar tomar omeprazol antes del desayuno.'
  ),
  (
    1,
    NULL,
    'Dra. Elena Ccama Ríos',
    'Cardiología',
    CURRENT_DATE - 1,
    'Letra manuscrita con baja legibilidad en primer renglón ("Clopid... 75mg"). Se solicita verificación del cuidador familiar.',
    'EN_REVISION',
    TRUE,
    NULL,
    NULL,
    NULL
  );

-- 6. Medicamentos recetados de ejemplo
INSERT INTO medicamentos_recetados
  (receta_id, catalogo_id, nombre_leido, principio_activo, dosis, frecuencia_horas, duracion_dias, instrucciones, confianza, candidatos_json, confirmado)
VALUES
  (
    1,
    (SELECT id FROM catalogo_medicamentos WHERE principio_activo = 'Losartán' LIMIT 1),
    'Losartán 50 mg',
    'Losartán',
    '50 mg (1 tableta)',
    12,
    30,
    'Tomar a la misma hora mañana y noche',
    'ALTA',
    '[]'::jsonb,
    TRUE
  ),
  (
    1,
    (SELECT id FROM catalogo_medicamentos WHERE principio_activo = 'Omeprazol' LIMIT 1),
    'Omeprazol 20 mg',
    'Omeprazol',
    '20 mg (1 cápsula)',
    24,
    30,
    'Tomar 30 minutos antes del desayuno',
    'ALTA',
    '[]'::jsonb,
    TRUE
  ),
  (
    2,
    (SELECT id FROM catalogo_medicamentos WHERE principio_activo = 'Clopidogrel' LIMIT 1),
    'Clopid... 75 mg (letra manuscrita)',
    'Clopidogrel',
    '75 mg (1 tableta)',
    24,
    14,
    'Tomar después del almuerzo',
    'BAJA',
    '[{"nombre":"Clopidogrel 75 mg","principioActivo":"Clopidogrel","probabilidad":0.62},{"nombre":"Clorfenamina 4 mg","principioActivo":"Clorfenamina","probabilidad":0.24},{"nombre":"Claritromicina 500 mg","principioActivo":"Claritromicina","probabilidad":0.14}]'::jsonb,
    FALSE
  );

-- 7. Tomas programadas de hoy para paciente@medscan.pe (usuario_id = 1)
INSERT INTO tomas_programadas
  (usuario_id, medicamento_recetado_id, fecha_programada, hora_programada, estado, tomada_en, nota)
VALUES
  (1, 2, CURRENT_DATE, '07:30', 'TOMADA', (now() AT TIME ZONE 'utc') - INTERVAL '1 hour', 'Tomada antes del desayuno'),
  (1, 1, CURRENT_DATE, '08:00', 'TOMADA', (now() AT TIME ZONE 'utc') - INTERVAL '30 minutes', NULL),
  (1, 3, CURRENT_DATE, '13:00', 'PENDIENTE', NULL, 'Pendiente de confirmación con el cuidador'),
  (1, 1, CURRENT_DATE, '20:00', 'PENDIENTE', NULL, NULL);

-- Comprobación rápida
SELECT 'roles' AS tabla, COUNT(*) AS filas FROM roles
UNION ALL SELECT 'usuarios', COUNT(*) FROM usuarios
UNION ALL SELECT 'catalogo_medicamentos', COUNT(*) FROM catalogo_medicamentos
UNION ALL SELECT 'interacciones_conocidas', COUNT(*) FROM interacciones_conocidas
UNION ALL SELECT 'recetas', COUNT(*) FROM recetas
UNION ALL SELECT 'medicamentos_recetados', COUNT(*) FROM medicamentos_recetados
UNION ALL SELECT 'tomas_programadas', COUNT(*) FROM tomas_programadas;
