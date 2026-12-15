import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import {
  ActualizarMedicamentoPayload,
  CorreccionMedicamentoPayload,
  Receta,
  RespuestaEscaneo,
} from '../models/receta.model';

@Injectable({ providedIn: 'root' })
export class RecetasService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/recetas`;

  escanear(payload: {
    imagenBase64?: string;
    imagenOriginalBase64?: string;
    mimeType?: string;
    escenarioDemo?: string | null;
  }): Observable<RespuestaEscaneo> {
    return this.http.post<RespuestaEscaneo>(`${this.baseUrl}/escanear`, payload);
  }

  listarMias(): Observable<Receta[]> {
    return this.http.get<Receta[]>(this.baseUrl);
  }

  obtener(id: number): Observable<RespuestaEscaneo> {
    return this.http.get<RespuestaEscaneo>(`${this.baseUrl}/${id}`);
  }

  actualizarMedicamento(
    recetaId: number,
    medId: number,
    datos: ActualizarMedicamentoPayload
  ): Observable<RespuestaEscaneo> {
    return this.http.patch<RespuestaEscaneo>(`${this.baseUrl}/${recetaId}/medicamentos/${medId}`, datos);
  }

  solicitarRevision(recetaId: number, motivo?: string): Observable<RespuestaEscaneo> {
    return this.http.post<RespuestaEscaneo>(`${this.baseUrl}/${recetaId}/solicitar-revision`, { motivo });
  }

  cambiarActiva(recetaId: number, activa: boolean): Observable<{ receta: Receta }> {
    return this.http.patch<{ receta: Receta }>(`${this.baseUrl}/${recetaId}/estado-activo`, { activa });
  }

  bandejaRevision(soloPendientes = false): Observable<Receta[]> {
    const params = new HttpParams().set('soloPendientes', String(soloPendientes));
    return this.http.get<Receta[]>(`${this.baseUrl}/revision/bandeja`, { params });
  }

  validarReceta(
    recetaId: number,
    payload: { comentarioRevisor: string; medicamentos?: CorreccionMedicamentoPayload[] }
  ): Observable<RespuestaEscaneo> {
    return this.http.post<RespuestaEscaneo>(`${this.baseUrl}/${recetaId}/validar`, payload);
  }
}
