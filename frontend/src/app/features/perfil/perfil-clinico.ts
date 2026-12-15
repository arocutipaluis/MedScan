import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-perfil-clinico',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './perfil-clinico.html',
  styleUrl: './perfil-clinico.css',
})
export class PerfilClinico implements OnInit {
  private readonly auth = inject(AuthService);

  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly exito = signal<string | null>(null);

  protected nombre = '';
  protected email = '';
  protected alergias = signal<string[]>([]);
  protected condiciones = signal<string[]>([]);
  protected nuevaAlergia = '';
  protected nuevaCondicion = '';

  protected readonly sugerenciasAlergias = [
    'Penicilina',
    'Sulfas',
    'AINE',
    'Aspirina',
    'Metamizol',
    'Macrólidos',
  ];

  protected readonly sugerenciasCondiciones = [
    'Hipertensión arterial',
    'Gastritis crónica',
    'Diabetes tipo 2',
    'Asma',
    'Insuficiencia renal',
  ];

  ngOnInit(): void {
    this.auth.cargarPerfil().subscribe({
      next: ({ usuario }) => {
        this.cargando.set(false);
        this.nombre = usuario.nombre;
        this.email = usuario.email;
        this.alergias.set([...usuario.alergias]);
        this.condiciones.set([...usuario.condicionesCronicas]);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err?.error?.mensaje || 'No se pudo cargar tu perfil clínico.');
      },
    });
  }

  protected agregarAlergia(valor?: string): void {
    const limpio = (valor ?? this.nuevaAlergia).trim();
    if (!limpio) return;
    if (!this.alergias().some((a) => a.toLowerCase() === limpio.toLowerCase())) {
      this.alergias.update((arr) => [...arr, limpio]);
    }
    if (!valor) this.nuevaAlergia = '';
  }

  protected quitarAlergia(item: string): void {
    this.alergias.update((arr) => arr.filter((a) => a !== item));
  }

  protected agregarCondicion(valor?: string): void {
    const limpio = (valor ?? this.nuevaCondicion).trim();
    if (!limpio) return;
    if (!this.condiciones().some((c) => c.toLowerCase() === limpio.toLowerCase())) {
      this.condiciones.update((arr) => [...arr, limpio]);
    }
    if (!valor) this.nuevaCondicion = '';
  }

  protected quitarCondicion(item: string): void {
    this.condiciones.update((arr) => arr.filter((c) => c !== item));
  }

  protected guardar(): void {
    this.error.set(null);
    this.exito.set(null);
    if (this.nombre.trim().length < 2) {
      this.error.set('El nombre debe tener al menos 2 caracteres.');
      return;
    }

    this.guardando.set(true);
    this.auth
      .actualizarPerfil({
        nombre: this.nombre.trim(),
        alergias: this.alergias(),
        condicionesCronicas: this.condiciones(),
      })
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.exito.set(
            'Perfil clínico guardado. Los próximos cruces farmacológicos usarán tus alergias actualizadas.'
          );
        },
        error: (err) => {
          this.guardando.set(false);
          this.error.set(err?.error?.mensaje || 'No se pudo actualizar el perfil.');
        },
      });
  }
}
