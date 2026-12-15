import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { TemaService } from '../../../core/services/tema.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly tema = inject(TemaService);

  protected readonly modo = signal<'login' | 'registro'>('login');
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected email = '';
  protected password = '';
  protected nombre = '';
  protected alergiasTexto = '';
  protected condicionesTexto = '';

  ngOnInit(): void {
    if (this.auth.estaAutenticado()) {
      this.router.navigateByUrl(this.auth.rutaInicialPorRol());
    }
  }

  protected cambiarModo(nuevo: 'login' | 'registro'): void {
    this.modo.set(nuevo);
    this.error.set(null);
  }

  protected usarDemo(rol: 'paciente' | 'cuidador'): void {
    this.modo.set('login');
    this.error.set(null);
    this.email = rol === 'paciente' ? 'paciente@medscan.pe' : 'cuidador@medscan.pe';
    this.password = '123456';
    this.enviarLogin();
  }

  protected enviarLogin(): void {
    this.error.set(null);
    if (!this.email.trim() || this.password.length < 6) {
      this.error.set('Ingresa tu correo y una contraseña de al menos 6 caracteres.');
      return;
    }

    this.cargando.set(true);
    this.auth.login({ email: this.email.trim(), password: this.password }).subscribe({
      next: () => {
        this.cargando.set(false);
        this.router.navigateByUrl(this.auth.rutaInicialPorRol());
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err?.error?.mensaje || 'No se pudo iniciar sesión.');
      },
    });
  }

  protected enviarRegistro(): void {
    this.error.set(null);
    if (this.nombre.trim().length < 2) {
      this.error.set('Ingresa tu nombre completo.');
      return;
    }
    if (!this.email.trim() || this.password.length < 6) {
      this.error.set('Ingresa un correo válido y contraseña de al menos 6 caracteres.');
      return;
    }

    const separar = (txt: string) =>
      txt
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    this.cargando.set(true);
    this.auth
      .registro({
        nombre: this.nombre.trim(),
        email: this.email.trim(),
        password: this.password,
        alergias: separar(this.alergiasTexto),
        condicionesCronicas: separar(this.condicionesTexto),
      })
      .subscribe({
        next: () => {
          this.cargando.set(false);
          this.router.navigateByUrl('/escaner');
        },
        error: (err) => {
          this.cargando.set(false);
          this.error.set(err?.error?.mensaje || 'No se pudo completar el registro.');
        },
      });
  }
}
