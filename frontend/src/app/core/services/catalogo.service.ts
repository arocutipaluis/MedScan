import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { InteraccionCatalogo, MedicamentoCatalogo } from '../models/catalogo.model';

@Injectable({ providedIn: 'root' })
export class CatalogoService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/catalogo`;

  listarMedicamentos(q = ''): Observable<MedicamentoCatalogo[]> {
    const params = q.trim() ? new HttpParams().set('q', q.trim()) : undefined;
    return this.http.get<MedicamentoCatalogo[]>(this.baseUrl, { params });
  }

  listarInteracciones(): Observable<InteraccionCatalogo[]> {
    return this.http.get<InteraccionCatalogo[]>(`${this.baseUrl}/interacciones`);
  }
}
