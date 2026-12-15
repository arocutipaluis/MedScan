import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { MedicamentoRecetado, Receta } from '../../core/models/receta.model';
import { RecetasService } from '../../core/services/recetas.service';
import { SocketService } from '../../core/services/socket.service';

interface CeldaCalendario {
  fechaIso: string;
  dia: number;
  esMesActual: boolean;
  esHoy: boolean;
  cantidadMeds: number;
  tieneDuda: boolean;
  colores: string[];
}

interface MedicamentoDelDia {
  recetaId: number;
  medico: string;
  med: MedicamentoRecetado;
  diaTratamiento: number;
}

@Component({
  selector: 'app-historial-recetas',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './historial-recetas.html',
  styleUrl: './historial-recetas.css',
})
export class HistorialRecetas implements OnInit, OnDestroy {
  private readonly recetasService = inject(RecetasService);
  private readonly socket = inject(SocketService);
  private subs = new Subscription();

  protected readonly cargando = signal(true);
  protected readonly actualizandoId = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly recetas = signal<Receta[]>([]);

  protected readonly diasSemana = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  private readonly hoyIso = this.formatearIso(new Date());
  protected readonly mesActual = signal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  protected readonly fechaSeleccionada = signal(this.hoyIso);

  protected readonly tituloMes = computed(() =>
    this.mesActual().toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
  );

  protected readonly totalActivas = computed(
    () => this.recetas().filter((r) => r.activa).length
  );
  protected readonly totalEnRevision = computed(
    () => this.recetas().filter((r) => r.estado === 'EN_REVISION').length
  );
  protected readonly totalValidadas = computed(
    () => this.recetas().filter((r) => r.estado === 'VALIDADA').length
  );

  protected readonly celdasCalendario = computed<CeldaCalendario[]>(() => {
    const base = this.mesActual();
    const anio = base.getFullYear();
    const mes = base.getMonth();
    const primerDia = new Date(anio, mes, 1);
    const offsetLunes = (primerDia.getDay() + 6) % 7;
    const inicioGrid = new Date(anio, mes, 1 - offsetLunes);

    const paleta = ['#2ec4c4', '#34d399', '#f5b43b', '#60a5fa'];
    const activas = this.recetas().filter((r) => r.activa);
    const celdas: CeldaCalendario[] = [];

    for (let i = 0; i < 42; i++) {
      const d = new Date(inicioGrid.getFullYear(), inicioGrid.getMonth(), inicioGrid.getDate() + i);
      const iso = this.formatearIso(d);
      let cantidadMeds = 0;
      let tieneDuda = false;
      const colores: string[] = [];

      activas.forEach((receta, idx) => {
        for (const med of receta.medicamentos) {
          if (this.estaEnRango(receta.fechaEmision, med.duracionDias, iso)) {
            cantidadMeds++;
            if (med.confianza === 'BAJA' || receta.estado === 'EN_REVISION') tieneDuda = true;
            const c = paleta[idx % paleta.length];
            if (!colores.includes(c) && colores.length < 3) colores.push(c);
          }
        }
      });

      celdas.push({
        fechaIso: iso,
        dia: d.getDate(),
        esMesActual: d.getMonth() === mes,
        esHoy: iso === this.hoyIso,
        cantidadMeds,
        tieneDuda,
        colores,
      });
    }
    return celdas;
  });

  protected readonly medicamentosFechaSeleccionada = computed<MedicamentoDelDia[]>(() => {
    const fecha = this.fechaSeleccionada();
    const res: MedicamentoDelDia[] = [];
    for (const r of this.recetas().filter((x) => x.activa)) {
      for (const med of r.medicamentos) {
        if (this.estaEnRango(r.fechaEmision, med.duracionDias, fecha)) {
          const inicio = new Date(`${r.fechaEmision}T00:00:00`).getTime();
          const obj = new Date(`${fecha}T00:00:00`).getTime();
          const diaTratamiento = Math.floor((obj - inicio) / 86400000) + 1;
          res.push({
            recetaId: r.id,
            medico: r.medicoEmisor || 'Receta personal',
            med,
            diaTratamiento,
          });
        }
      }
    }
    return res;
  });

  ngOnInit(): void {
    this.cargar();
    this.subs.add(this.socket.recetaValidada$.subscribe(() => this.cargar()));
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  protected cambiarMes(delta: number): void {
    const actual = this.mesActual();
    this.mesActual.set(new Date(actual.getFullYear(), actual.getMonth() + delta, 1));
  }

  protected irAHoy(): void {
    const hoy = new Date();
    this.mesActual.set(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    this.fechaSeleccionada.set(this.hoyIso);
  }

  protected seleccionarFecha(iso: string): void {
    this.fechaSeleccionada.set(iso);
  }

  protected fechaFinReceta(receta: Receta): string {
    const maxDias = Math.max(1, ...receta.medicamentos.map((m) => m.duracionDias || 1));
    const d = new Date(`${receta.fechaEmision}T00:00:00`);
    d.setDate(d.getDate() + maxDias - 1);
    return this.formatearIso(d);
  }

  protected cargar(): void {
    this.cargando.set(true);
    this.error.set(null);
    this.recetasService.listarMias().subscribe({
      next: (lista) => {
        this.cargando.set(false);
        this.recetas.set(lista);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err?.error?.mensaje || 'No se pudo cargar tu historial de recetas.');
      },
    });
  }

  protected alternarActiva(receta: Receta): void {
    this.actualizandoId.set(receta.id);
    this.recetasService.cambiarActiva(receta.id, !receta.activa).subscribe({
      next: ({ receta: actualizada }) => {
        this.actualizandoId.set(null);
        this.recetas.update((lista) =>
          lista.map((r) => (r.id === actualizada.id ? { ...r, activa: actualizada.activa } : r))
        );
      },
      error: (err) => {
        this.actualizandoId.set(null);
        this.error.set(err?.error?.mensaje || 'No se pudo cambiar el estado de la receta.');
      },
    });
  }

  private estaEnRango(fechaEmision: string, duracionDias: number, objetivoIso: string): boolean {
    const inicio = new Date(`${fechaEmision}T00:00:00`);
    const fin = new Date(inicio);
    fin.setDate(fin.getDate() + Math.max(1, duracionDias) - 1);
    const objetivo = new Date(`${objetivoIso}T00:00:00`);
    return objetivo >= inicio && objetivo <= fin;
  }

  private formatearIso(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
