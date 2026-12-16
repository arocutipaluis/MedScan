import { Injectable, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { SOCKET_URL } from '../config/api.config';
import { NotificacionesService } from './notificaciones.service';

export interface EventoRevisionSolicitada {
  recetaId: number;
  pacienteNombre: string;
  medicoEmisor: string | null;
  motivo: string;
  alertasGraves: number;
  medicamentosBajaConfianza: number;
  creadoEn: string;
}

export interface EventoRecetaValidada {
  recetaId: number;
  estado: string;
  revisadoPorNombre: string;
  comentarioRevisor: string | null;
  revisadoEn: string | null;
}

export interface AvisoEnVivo {
  id: number;
  tipo: 'revision' | 'validada';
  titulo: string;
  detalle: string;
  recetaId: number;
}

@Injectable({ providedIn: 'root' })
export class SocketService {
  private readonly notificaciones = inject(NotificacionesService);
  private socket: Socket | null = null;
  private avisoSeq = 0;

  private readonly conectadoState = signal(false);
  readonly conectado = this.conectadoState.asReadonly();

  private readonly avisoState = signal<AvisoEnVivo | null>(null);
  readonly ultimoAviso = this.avisoState.asReadonly();

  readonly revisionSolicitada$ = new Subject<EventoRevisionSolicitada>();
  readonly recetaValidada$ = new Subject<EventoRecetaValidada>();

  conectar(token: string): void {
    this.desconectar();
    if (!token) return;

    this.socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

    this.socket.on('connect', () => {
      this.conectadoState.set(true);
    });

    this.socket.on('disconnect', () => {
      this.conectadoState.set(false);
    });

    this.socket.on('connect_error', () => {
      this.conectadoState.set(false);
    });

    this.socket.on('receta:revision_solicitada', (payload: EventoRevisionSolicitada) => {
      this.revisionSolicitada$.next(payload);
      const titulo = `Nueva receta #${payload.recetaId} para revisión`;
      const detalle = `${payload.pacienteNombre} — ${payload.motivo}`;
      this.avisoState.set({
        id: ++this.avisoSeq,
        tipo: 'revision',
        titulo,
        detalle,
        recetaId: payload.recetaId,
      });
      void this.notificaciones.mostrar(
        titulo,
        detalle,
        `/cuidador?recetaId=${payload.recetaId}`,
        `medscan-rev-${payload.recetaId}`
      );
    });

    this.socket.on('receta:validada', (payload: EventoRecetaValidada) => {
      this.recetaValidada$.next(payload);
      const titulo = `Receta #${payload.recetaId} confirmada por tu cuidador`;
      const detalle = `${payload.revisadoPorNombre}: ${payload.comentarioRevisor || 'Confirmada sin observaciones.'}`;
      this.avisoState.set({
        id: ++this.avisoSeq,
        tipo: 'validada',
        titulo,
        detalle,
        recetaId: payload.recetaId,
      });
      void this.notificaciones.mostrar(
        titulo,
        detalle,
        `/escaner?recetaId=${payload.recetaId}`,
        `medscan-val-${payload.recetaId}`
      );
    });
  }

  limpiarAviso(): void {
    this.avisoState.set(null);
  }

  desconectar(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.conectadoState.set(false);
  }
}
