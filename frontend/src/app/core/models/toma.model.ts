export type EstadoToma = 'PENDIENTE' | 'TOMADA' | 'OMITIDA';

export interface TomaProgramada {
  id: number;
  usuarioId: number;
  medicamentoRecetadoId: number;
  recetaId: number;
  nombreMedicamento: string;
  principioActivo: string;
  dosis: string;
  instrucciones: string | null;
  confianza: string;
  estadoReceta: string;
  fechaProgramada: string;
  horaProgramada: string;
  estado: EstadoToma;
  tomadaEn: string | null;
  nota: string | null;
}

export interface ResumenCronograma {
  total: number;
  tomadas: number;
  pendientes: number;
  omitidas: number;
  porcentajeAdherencia: number;
}

export interface RespuestaCronograma {
  fecha: string;
  resumen: ResumenCronograma;
  tomas: TomaProgramada[];
  desdeCacheOffline?: boolean;
}

export interface DiaAdherencia {
  fecha: string;
  total: number;
  tomadas: number;
  pendientes: number;
  omitidas: number;
}

export interface RespuestaAdherencia {
  dias: number;
  porcentajeGlobal: number;
  total: number;
  tomadas: number;
  historial: DiaAdherencia[];
}
