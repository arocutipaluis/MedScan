import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import {
  ActualizarPerfilPayload,
  RespuestaAuth,
  SolicitudLogin,
  SolicitudRegistro,
  UsuarioSesion,
} from '../models/auth.model';
import { SocketService } from './socket.service';
import { NotificacionesService } from './notificaciones.service';

const CLAVE_TOKEN = 'medscan_token';
const CLAVE_USUARIO = 'medscan_usuario';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly socket = inject(SocketService);
  private readonly notificaciones = inject(NotificacionesService);

  private readonly usuarioState = signal<UsuarioSesion | null>(this.leerUsuarioGuardado());
  readonly usuario = this.usuarioState.asReadonly();
  readonly estaAutenticado = computed(() => this.usuarioState() !== null && this.obtenerToken() !== null);
  readonly esPaciente = computed(() => this.usuarioState()?.rol === 'PACIENTE');
  readonly esCuidador = computed(() => this.usuarioState()?.rol === 'CUIDADOR');

  constructor() {
    const token = this.obtenerToken();
    if (token && this.usuarioState()) {
      this.socket.conectar(token);
    }
  }

  obtenerToken(): string | null {
    try {
      return localStorage.getItem(CLAVE_TOKEN);
    } catch {
      return null;
    }
  }

  rutaInicialPorRol(): string {
    return this.usuarioState()?.rol === 'CUIDADOR' ? '/cuidador' : '/cronograma';
  }

  login(credenciales: SolicitudLogin): Observable<RespuestaAuth> {
    return this.http.post<RespuestaAuth>(`${API_BASE_URL}/auth/login`, credenciales).pipe(
      tap((resp) => this.guardarSesion(resp))
    );
  }

  registro(datos: SolicitudRegistro): Observable<RespuestaAuth> {
    return this.http.post<RespuestaAuth>(`${API_BASE_URL}/auth/registro`, datos).pipe(
      tap((resp) => this.guardarSesion(resp))
    );
  }

  cargarPerfil(): Observable<{ usuario: UsuarioSesion }> {
    return this.http.get<{ usuario: UsuarioSesion }>(`${API_BASE_URL}/auth/perfil`).pipe(
      tap(({ usuario }) => this.actualizarUsuarioLocal(usuario))
    );
  }

  actualizarPerfil(datos: ActualizarPerfilPayload): Observable<{ usuario: UsuarioSesion }> {
    return this.http.patch<{ usuario: UsuarioSesion }>(`${API_BASE_URL}/auth/perfil`, datos).pipe(
      tap(({ usuario }) => this.actualizarUsuarioLocal(usuario))
    );
  }

  seedDemo(): Observable<{ mensaje: string }> {
    return this.http.post<{ mensaje: string }>(`${API_BASE_URL}/auth/seed`, {});
  }

  cerrarSesion(redirigir = true): void {
    this.socket.desconectar();
    this.socket.limpiarAviso();
    this.notificaciones.limpiarTimers();
    this.usuarioState.set(null);
    try {
      localStorage.removeItem(CLAVE_TOKEN);
      localStorage.removeItem(CLAVE_USUARIO);
    } catch {
      // Ignorar
    }
    if (redirigir) {
      this.router.navigateByUrl('/login');
    }
  }

  private guardarSesion(resp: RespuestaAuth): void {
    try {
      localStorage.setItem(CLAVE_TOKEN, resp.token);
      localStorage.setItem(CLAVE_USUARIO, JSON.stringify(resp.usuario));
    } catch {
      // Ignorar
    }
    this.usuarioState.set(resp.usuario);
    this.socket.conectar(resp.token);
  }

  private actualizarUsuarioLocal(usuario: UsuarioSesion): void {
    try {
      localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
    } catch {
      // Ignorar
    }
    this.usuarioState.set(usuario);
  }

  private leerUsuarioGuardado(): UsuarioSesion | null {
    try {
      const raw = localStorage.getItem(CLAVE_USUARIO);
      return raw ? (JSON.parse(raw) as UsuarioSesion) : null;
    } catch {
      return null;
    }
  }
}
