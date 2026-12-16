import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DiaAdherencia, EstadoToma, ResumenCronograma, TomaProgramada } from '../../core/models/toma.model';
import { NotificacionesService } from '../../core/services/notificaciones.service';
import { TomasService } from '../../core/services/tomas.service';

interface DiaTira {
  iso: string;
  nombre: string;
  numero: number;
  esHoy: boolean;
}

@Component({
  selector: 'app-cronograma',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './cronograma.html',
  styleUrl: './cronograma.css',
})
export class Cronograma implements OnInit {
  private readonly tomasService = inject(TomasService);
  private readonly route = inject(ActivatedRoute);
  protected readonly notificaciones = inject(NotificacionesService);

  private readonly hoyIso = this.hoyLocal();
  protected readonly fecha = signal(this.hoyIso);
  protected readonly cargando = signal(true);
  protected readonly actualizandoId = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly modoOffline = signal(false);

  protected readonly tomas = signal<TomaProgramada[]>([]);
  protected readonly historial7Dias = signal<DiaAdherencia[]>([]);
  protected readonly adherenciaGlobal = signal(0);

  protected readonly resumen = computed<ResumenCronograma>(() => {
    const lista = this.tomas();
    const total = lista.length;
    const tomadas = lista.filter((t) => t.estado === 'TOMADA').length;
    const pendientes = lista.filter((t) => t.estado === 'PENDIENTE').length;
    const omitidas = lista.filter((t) => t.estado === 'OMITIDA').length;
    const porcentajeAdherencia = total > 0 ? Math.round((tomadas / total) * 100) : 0;
    return { total, tomadas, pendientes, omitidas, porcentajeAdherencia };
  });

  // Circunferencia para anillo SVG r=42 -> 2 * pi * 42 = 263.89
  protected readonly anilloCircunferencia = 263.89;
  protected readonly anilloOffset = computed(() => {
    const pct = this.resumen().porcentajeAdherencia;
    return this.anilloCircunferencia * (1 - pct / 100);
  });

  protected readonly tira7Dias = computed<DiaTira[]>(() => {
    const centro = new Date(`${this.fecha()}T00:00:00`);
    const dias: DiaTira[] = [];
    for (let offset = -3; offset <= 3; offset++) {
      const d = new Date(centro.getFullYear(), centro.getMonth(), centro.getDate() + offset);
      const iso = this.formatearIso(d);
      dias.push({
        iso,
        nombre: d.toLocaleDateString('es-PE', { weekday: 'short' }).replace('.', ''),
        numero: d.getDate(),
        esHoy: iso === this.hoyIso,
      });
    }
    return dias;
  });

  protected readonly tomasManana = computed(() =>
    this.tomas().filter((t) => Number(t.horaProgramada.slice(0, 2)) < 12)
  );
  protected readonly tomasTarde = computed(() =>
    this.tomas().filter((t) => {
      const h = Number(t.horaProgramada.slice(0, 2));
      return h >= 12 && h < 19;
    })
  );
  protected readonly tomasNoche = computed(() =>
    this.tomas().filter((t) => Number(t.horaProgramada.slice(0, 2)) >= 19)
  );

  ngOnInit(): void {
    const fechaParam = this.route.snapshot.queryParamMap.get('fecha');
    if (fechaParam && /^\d{4}-\d{2}-\d{2}$/.test(fechaParam)) {
      this.fecha.set(fechaParam);
    }
    this.cargarDia();
    this.cargarAdherencia();
  }

  protected cambiarFecha(nuevaFecha: string): void {
    if (!nuevaFecha) return;
    this.fecha.set(nuevaFecha);
    this.cargarDia();
  }

  protected cargarDia(): void {
    this.cargando.set(true);
    this.error.set(null);
    this.tomasService.obtenerDelDia(this.fecha()).subscribe({
      next: (resp) => {
        this.cargando.set(false);
        this.tomas.set(resp.tomas || []);
        this.modoOffline.set(Boolean(resp.desdeCacheOffline));
        this.notificaciones.programarRecordatoriosTomas(this.fecha(), this.tomas());
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err?.error?.mensaje || 'No se pudo cargar el cronograma de tomas.');
      },
    });
  }

  protected marcar(toma: TomaProgramada, estado: EstadoToma): void {
    this.actualizandoId.set(toma.id);
    this.error.set(null);
    this.tomasService.cambiarEstado(toma.id, estado).subscribe({
      next: ({ toma: actualizada }) => {
        this.actualizandoId.set(null);
        this.tomas.update((lista) =>
          lista.map((item) => (item.id === actualizada.id ? actualizada : item))
        );
        this.notificaciones.programarRecordatoriosTomas(this.fecha(), this.tomas());
        this.cargarAdherencia();
      },
      error: (err) => {
        this.actualizandoId.set(null);
        this.error.set(err?.error?.mensaje || 'No se pudo actualizar la toma.');
      },
    });
  }

  protected porcentajeDia(d: DiaAdherencia): number {
    return d.total > 0 ? Math.round((d.tomadas / d.total) * 100) : 0;
  }

  protected async alternarNotificaciones(): Promise<void> {
    if (this.notificaciones.habilitadas()) {
      this.notificaciones.desactivar();
      return;
    }
    const perm = await this.notificaciones.activar();
    if (perm === 'granted') {
      this.notificaciones.programarRecordatoriosTomas(this.fecha(), this.tomas());
    }
  }

  protected async probarNotificacion(): Promise<void> {
    await this.notificaciones.enviarPrueba('PACIENTE');
    if (this.notificaciones.habilitadas()) {
      this.notificaciones.programarRecordatoriosTomas(this.fecha(), this.tomas());
    }
  }

  private cargarAdherencia(): void {
    this.tomasService.adherencia(7).subscribe({
      next: (resp) => {
        this.historial7Dias.set(resp.historial || []);
        this.adherenciaGlobal.set(resp.porcentajeGlobal || 0);
      },
      error: () => {},
    });
  }

  private hoyLocal(): string {
    return this.formatearIso(new Date());
  }

  private formatearIso(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
