import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, of, tap, throwError } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { EstadoToma, RespuestaAdherencia, RespuestaCronograma, TomaProgramada } from '../models/toma.model';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class TomasService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${API_BASE_URL}/tomas`;

  obtenerDelDia(fecha: string): Observable<RespuestaCronograma> {
    const params = new HttpParams().set('fecha', fecha);
    const cacheKey = this.claveCache(fecha);

    return this.http.get<RespuestaCronograma>(`${this.baseUrl}/hoy`, { params }).pipe(
      tap((resp) => {
        try {
          localStorage.setItem(cacheKey, JSON.stringify(resp));
        } catch {
          // Ignorar límite de cuota localStorage
        }
      }),
      catchError((err) => {
        const cache = this.leerCache(cacheKey);
        if (cache) {
          return of({ ...cache, desdeCacheOffline: true });
        }
        return throwError(() => err);
      })
    );
  }

  cambiarEstado(id: number, estado: EstadoToma, nota?: string): Observable<{ toma: TomaProgramada }> {
    return this.http.patch<{ toma: TomaProgramada }>(`${this.baseUrl}/${id}`, { estado, nota });
  }

  adherencia(dias = 7): Observable<RespuestaAdherencia> {
    const params = new HttpParams().set('dias', String(dias));
    return this.http.get<RespuestaAdherencia>(`${this.baseUrl}/adherencia`, { params });
  }

  private claveCache(fecha: string): string {
    const uid = this.auth.usuario()?.id ?? 'anon';
    return `medscan_cronograma_${uid}_${fecha}`;
  }

  private leerCache(key: string): RespuestaCronograma | null {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as RespuestaCronograma) : null;
    } catch {
      return null;
    }
  }
}
