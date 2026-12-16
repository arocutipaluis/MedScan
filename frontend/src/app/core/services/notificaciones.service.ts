import { Injectable, computed, signal } from '@angular/core';
import { TomaProgramada } from '../models/toma.model';

export type EstadoPermisoNotificacion = NotificationPermission | 'unsupported';

const CLAVE_ACTIVAS = 'medscan_notificaciones_activas';

@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private readonly timers: number[] = [];

  readonly soportadas = signal<boolean>(
    typeof window !== 'undefined' && 'Notification' in window
  );

  private readonly permisoState = signal<EstadoPermisoNotificacion>(this.leerPermisoInicial());
  readonly permiso = this.permisoState.asReadonly();

  private readonly activasState = signal<boolean>(this.leerActivasGuardadas());
  readonly activas = this.activasState.asReadonly();

  private readonly programadasState = signal<number>(0);
  readonly programadas = this.programadasState.asReadonly();

  private readonly estadoMensajeState = signal<string | null>(null);
  readonly estadoMensaje = this.estadoMensajeState.asReadonly();

  readonly habilitadas = computed(
    () => this.soportadas() && this.permisoState() === 'granted' && this.activasState()
  );

  async activar(): Promise<EstadoPermisoNotificacion> {
    if (!this.soportadas()) {
      this.estadoMensajeState.set('Este navegador no soporta notificaciones del sistema.');
      return 'unsupported';
    }

    let resultado: NotificationPermission = Notification.permission;
    if (resultado === 'default') {
      try {
        resultado = await Notification.requestPermission();
      } catch {
        resultado = Notification.permission;
      }
    }

    this.permisoState.set(resultado);

    if (resultado === 'granted') {
      this.guardarActivas(true);
      this.estadoMensajeState.set('Notificaciones activadas en este dispositivo.');
      await this.mostrar(
        'Notificaciones de MedScan activadas',
        'Recibirás recordatorios de tus dosis de hoy y avisos en vivo.',
        '/cronograma',
        'medscan-bienvenida'
      );
    } else if (resultado === 'denied') {
      this.guardarActivas(false);
      this.estadoMensajeState.set(
        'Permiso bloqueado en el navegador. Habilítalo desde el ícono de candado en la barra de direcciones.'
      );
    } else {
      this.estadoMensajeState.set('Permiso de notificaciones pendiente de confirmación.');
    }

    return resultado;
  }

  desactivar(): void {
    this.guardarActivas(false);
    this.limpiarTimers();
    this.estadoMensajeState.set('Recordatorios del navegador pausados.');
  }

  async enviarPrueba(rol: 'PACIENTE' | 'CUIDADOR' = 'PACIENTE'): Promise<void> {
    if (!this.habilitadas()) {
      const estado = await this.activar();
      if (estado !== 'granted') return;
    }

    if (rol === 'CUIDADOR') {
      await this.mostrar(
        'MedScan · Aviso de prueba (Cuidador)',
        'Así llegarán los avisos en vivo cuando un familiar suba una receta con letra dudosa o alerta grave.',
        '/cuidador',
        'medscan-prueba-cuidador'
      );
    } else {
      await this.mostrar(
        'MedScan · Recordatorio de prueba',
        'Es hora de revisar tus tomas programadas de hoy y marcar tu cumplimiento.',
        '/cronograma',
        'medscan-prueba-paciente'
      );
    }
    this.estadoMensajeState.set('Notificación de prueba enviada al navegador.');
  }

  async mostrar(
    titulo: string,
    cuerpo: string,
    urlDestino = '/cronograma',
    tag?: string
  ): Promise<boolean> {
    if (!this.habilitadas()) return false;

    const opciones: NotificationOptions = {
      body: cuerpo,
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag,
      data: { url: urlDestino },
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(titulo, opciones);
          return true;
        }
      }
      const notif = new Notification(titulo, opciones);
      notif.onclick = () => {
        window.focus();
        notif.close();
      };
      return true;
    } catch {
      return false;
    }
  }

  programarRecordatoriosTomas(fecha: string, tomas: TomaProgramada[]): void {
    this.limpiarTimers();

    if (!this.habilitadas() || fecha !== this.hoyLocal()) {
      return;
    }

    const ahora = Date.now();
    let cont = 0;

    for (const toma of tomas) {
      if (toma.estado !== 'PENDIENTE') continue;
      const partes = toma.horaProgramada.split(':');
      if (partes.length < 2) continue;

      const hora = Number(partes[0]);
      const minuto = Number(partes[1]);
      if (!Number.isInteger(hora) || !Number.isInteger(minuto)) continue;

      const objetivo = new Date(`${fecha}T00:00:00`);
      objetivo.setHours(hora, minuto, 0, 0);
      const esperaMs = objetivo.getTime() - ahora;

      // Programar tomas futuras del día (hasta 24 h)
      if (esperaMs > 0 && esperaMs <= 24 * 60 * 60 * 1000) {
        const handle = window.setTimeout(() => {
          void this.mostrar(
            `Hora de tu toma · ${toma.nombreMedicamento}`,
            `${toma.dosis} (${toma.horaProgramada}) · ${toma.principioActivo}`,
            '/cronograma',
            `medscan-toma-${toma.id}`
          );
        }, esperaMs);
        this.timers.push(handle);
        cont++;
      }
    }

    this.programadasState.set(cont);
  }

  limpiarTimers(): void {
    while (this.timers.length > 0) {
      const id = this.timers.pop();
      if (id !== undefined) {
        window.clearTimeout(id);
      }
    }
    this.programadasState.set(0);
  }

  private leerPermisoInicial(): EstadoPermisoNotificacion {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  }

  private leerActivasGuardadas(): boolean {
    try {
      const raw = localStorage.getItem(CLAVE_ACTIVAS);
      if (raw === null) {
        return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
      }
      return raw === 'true';
    } catch {
      return false;
    }
  }

  private guardarActivas(valor: boolean): void {
    this.activasState.set(valor);
    try {
      localStorage.setItem(CLAVE_ACTIVAS, String(valor));
    } catch {
      // Ignorar cuota localStorage
    }
  }

  private hoyLocal(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
