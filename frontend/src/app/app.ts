import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/services/auth.service';
import { SocketService } from './core/services/socket.service';

interface ItemNavegacion {
  ruta: string;
  etiqueta: string;
  icono: 'scan' | 'clock' | 'calendar' | 'user' | 'care' | 'book';
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly socket = inject(SocketService);
  private readonly router = inject(Router);

  protected readonly menuMovilAbierto = signal(false);

  protected readonly navegacion = computed<ItemNavegacion[]>(() => {
    if (this.auth.esCuidador()) {
      return [
        { ruta: '/cuidador', etiqueta: 'Apoyo familiar', icono: 'care' },
        { ruta: '/catalogo', etiqueta: 'Guía visual', icono: 'book' },
      ];
    }
    return [
      { ruta: '/cronograma', etiqueta: 'Tomas hoy', icono: 'clock' },
      { ruta: '/recetas', etiqueta: 'Calendario', icono: 'calendar' },
      { ruta: '/escaner', etiqueta: 'Escáner', icono: 'scan' },
      { ruta: '/perfil', etiqueta: 'Alergias', icono: 'user' },
      { ruta: '/catalogo', etiqueta: 'Guía meds', icono: 'book' },
    ];
  });

  @HostListener('document:keydown.escape')
  protected cerrarMenuPorEscape(): void {
    this.menuMovilAbierto.set(false);
  }

  protected alternarMenuMovil(): void {
    this.menuMovilAbierto.update((v) => !v);
  }

  protected cerrarMenuMovil(): void {
    this.menuMovilAbierto.set(false);
  }

  protected abrirDesdeAviso(recetaId: number, tipo: 'revision' | 'validada'): void {
    this.socket.limpiarAviso();
    if (tipo === 'revision') {
      this.router.navigate(['/cuidador'], { queryParams: { recetaId } });
    } else {
      this.router.navigate(['/escaner'], { queryParams: { recetaId } });
    }
  }
}
