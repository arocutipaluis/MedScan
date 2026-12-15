import { Injectable, signal } from '@angular/core';

const CLAVE_TEMA = 'medscan_tema';

@Injectable({ providedIn: 'root' })
export class TemaService {
  private readonly temaActual = signal<'light' | 'dark'>(this.leerInicial());
  readonly tema = this.temaActual.asReadonly();

  constructor() {
    this.aplicar(this.temaActual());
  }

  alternar(): void {
    const siguiente = this.temaActual() === 'light' ? 'dark' : 'light';
    this.temaActual.set(siguiente);
    this.aplicar(siguiente);
    try {
      localStorage.setItem(CLAVE_TEMA, siguiente);
    } catch {
      // Ignorar si almacenamiento está bloqueado
    }
  }

  private leerInicial(): 'light' | 'dark' {
    try {
      const guardado = localStorage.getItem(CLAVE_TEMA);
      if (guardado === 'dark' || guardado === 'light') return guardado;
    } catch {
      // Ignorar
    }
    return 'light';
  }

  private aplicar(tema: 'light' | 'dark'): void {
    document.documentElement.dataset['theme'] = tema;
  }
}
