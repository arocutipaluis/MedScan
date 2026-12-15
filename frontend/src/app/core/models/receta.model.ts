export type ConfianzaOcr = 'ALTA' | 'MEDIA' | 'BAJA';
export type EstadoReceta = 'PROCESADA' | 'EN_REVISION' | 'VALIDADA';
export type SeveridadAlerta = 'GRAVE' | 'MODERADA' | 'LEVE';
export type TipoAlerta = 'ALERGIA' | 'INTERACCION' | 'DUPLICIDAD';

export interface CandidatoMedicamento {
  nombre: string;
  principioActivo: string;
  probabilidad?: number;
  motivo?: string;
}

export interface MedicamentoRecetado {
  id: number;
  recetaId: number;
  catalogoId: number | null;
  nombreLeido: string;
  principioActivo: string;
  dosis: string;
  frecuenciaHoras: number;
  duracionDias: number;
  instrucciones: string | null;
  confianza: ConfianzaOcr;
  candidatos: CandidatoMedicamento[];
  confirmado: boolean;
  grupoTerapeutico: string | null;
  claseAlergia: string | null;
  advertenciaClave: string | null;
}

export interface AlertaClinica {
  tipo: TipoAlerta;
  severidad: SeveridadAlerta;
  medicamentoA: string;
  medicamentoB: string;
  origen: string;
  explicacion: string;
  recomendacion: string;
}

export interface ResumenAlertas {
  total: number;
  graves: number;
  moderadas: number;
  leves: number;
}

export interface Receta {
  id: number;
  usuarioId: number;
  pacienteNombre: string | null;
  pacienteAlergias: string[];
  pacienteCondiciones: string[];
  imagenRef: string | null;
  medicoEmisor: string | null;
  especialidad: string | null;
  fechaEmision: string;
  notasOcr: string | null;
  estado: EstadoReceta;
  activa: boolean;
  revisadoPor: number | null;
  revisadoPorNombre: string | null;
  revisadoEn: string | null;
  comentarioRevisor: string | null;
  creadoEn: string;
  medicamentos: MedicamentoRecetado[];
  resumenAlertas?: ResumenAlertas;
  alertas?: AlertaClinica[];
}

export interface RespuestaEscaneo {
  receta: Receta;
  alertas: AlertaClinica[];
  resumenAlertas: ResumenAlertas;
  requiereRevisionHumana: boolean;
  fuenteOcr?: string;
  avisoMotor?: string | null;
}

export interface ActualizarMedicamentoPayload {
  nombreLeido: string;
  principioActivo: string;
  dosis: string;
  frecuenciaHoras: number;
  duracionDias: number;
  instrucciones?: string | null;
  confianza?: ConfianzaOcr;
  confirmado?: boolean;
}

export interface CorreccionMedicamentoPayload {
  id: number;
  nombreLeido: string;
  principioActivo: string;
  dosis: string;
  frecuenciaHoras: number;
  duracionDias: number;
  instrucciones?: string | null;
}
