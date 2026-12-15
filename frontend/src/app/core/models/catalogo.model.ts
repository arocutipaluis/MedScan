import { SeveridadAlerta } from './receta.model';

export interface MedicamentoCatalogo {
  id: number;
  nombreComercial: string;
  principioActivo: string;
  concentracion: string;
  formaFarmaceutica: string;
  grupoTerapeutico: string;
  claseAlergia: string | null;
  indicacionResumen: string;
  advertenciaClave: string | null;
}

export interface InteraccionCatalogo {
  id: number;
  principioA: string;
  principioB: string;
  severidad: SeveridadAlerta;
  explicacion: string;
  recomendacion: string;
}
