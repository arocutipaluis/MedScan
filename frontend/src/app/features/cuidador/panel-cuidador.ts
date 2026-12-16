import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { MedicamentoCatalogo } from '../../core/models/catalogo.model';
import {
  CandidatoMedicamento,
  CorreccionMedicamentoPayload,
  Receta,
} from '../../core/models/receta.model';
import { CatalogoService } from '../../core/services/catalogo.service';
import { NotificacionesService } from '../../core/services/notificaciones.service';
import { RecetasService } from '../../core/services/recetas.service';
import { SocketService } from '../../core/services/socket.service';

@Component({
  selector: 'app-panel-cuidador',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './panel-cuidador.html',
  styleUrl: './panel-cuidador.css',
})
export class PanelCuidador implements OnInit, OnDestroy {
  private readonly recetasService = inject(RecetasService);
  private readonly catalogoService = inject(CatalogoService);
  private readonly route = inject(ActivatedRoute);
  protected readonly socket = inject(SocketService);
  protected readonly notificaciones = inject(NotificacionesService);

  private subs = new Subscription();

  protected readonly cargando = signal(true);
  protected readonly validando = signal(false);
  protected readonly soloPendientes = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly mensajeExito = signal<string | null>(null);

  protected readonly recetas = signal<Receta[]>([]);
  protected readonly catalogo = signal<MedicamentoCatalogo[]>([]);
  protected readonly seleccionadaId = signal<number | null>(null);

  protected correcciones: CorreccionMedicamentoPayload[] = [];
  protected comentarioCuidador = '';

  protected readonly seleccionada = computed(() => {
    const id = this.seleccionadaId();
    return this.recetas().find((r) => r.id === id) || null;
  });

  protected readonly totalPendientes = computed(
    () => this.recetas().filter((r) => r.estado === 'EN_REVISION').length
  );

  ngOnInit(): void {
    this.catalogoService.listarMedicamentos().subscribe({
      next: (lista) => this.catalogo.set(lista),
      error: () => {},
    });

    this.subs.add(
      this.route.queryParamMap.subscribe((params) => {
        const id = Number(params.get('recetaId'));
        if (id > 0) this.seleccionadaId.set(id);
      })
    );

    this.subs.add(
      this.socket.revisionSolicitada$.subscribe((ev) => {
        this.mensajeExito.set(
          `Aviso en vivo: Receta #${ev.recetaId} de ${ev.pacienteNombre} (${ev.motivo}).`
        );
        this.cargarBandeja(ev.recetaId);
      })
    );

    this.subs.add(
      this.socket.recetaValidada$.subscribe(() => {
        this.cargarBandeja(this.seleccionadaId());
      })
    );

    this.cargarBandeja();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  protected cambiarFiltro(soloPend: boolean): void {
    this.soloPendientes.set(soloPend);
    this.cargarBandeja();
  }

  protected async alternarNotificaciones(): Promise<void> {
    if (this.notificaciones.habilitadas()) {
      this.notificaciones.desactivar();
    } else {
      await this.notificaciones.activar();
    }
  }

  protected async probarNotificacion(): Promise<void> {
    await this.notificaciones.enviarPrueba('CUIDADOR');
  }

  protected cargarBandeja(preferirId?: number | null): void {
    this.cargando.set(true);
    this.error.set(null);
    this.recetasService.bandejaRevision(this.soloPendientes()).subscribe({
      next: (lista) => {
        this.cargando.set(false);
        this.recetas.set(lista);
        const objetivo =
          (preferirId && lista.find((r) => r.id === preferirId)) ||
          (this.seleccionadaId() && lista.find((r) => r.id === this.seleccionadaId())) ||
          lista[0] ||
          null;
        if (objetivo) {
          this.seleccionar(objetivo);
        } else {
          this.seleccionadaId.set(null);
          this.correcciones = [];
        }
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err?.error?.mensaje || 'No se pudo cargar la bandeja de apoyo familiar.');
      },
    });
  }

  protected seleccionar(receta: Receta): void {
    this.seleccionadaId.set(receta.id);
    this.comentarioCuidador = receta.comentarioRevisor || '';
    this.correcciones = receta.medicamentos.map((m) => ({
      id: m.id,
      nombreLeido: m.nombreLeido,
      principioActivo: m.principioActivo,
      dosis: m.dosis,
      frecuenciaHoras: m.frecuenciaHoras,
      duracionDias: m.duracionDias,
      instrucciones: m.instrucciones || '',
    }));
  }

  protected aplicarCandidato(index: number, cand: CandidatoMedicamento): void {
    const fila = this.correcciones[index];
    if (!fila) return;
    fila.nombreLeido = cand.nombre;
    fila.principioActivo = cand.principioActivo;
  }

  protected confirmarRevision(): void {
    const receta = this.seleccionada();
    if (!receta) return;

    this.validando.set(true);
    this.error.set(null);
    this.mensajeExito.set(null);

    this.recetasService
      .validarReceta(receta.id, {
        comentarioRevisor:
          this.comentarioCuidador.trim() ||
          'Receta revisada junto al cuidador familiar y horarios confirmados.',
        medicamentos: this.correcciones,
      })
      .subscribe({
        next: (resp) => {
          this.validando.set(false);
          this.mensajeExito.set(
            `Receta #${resp.receta.id} confirmada y notificada en tiempo real a tu familiar.`
          );
          this.cargarBandeja(resp.receta.id);
        },
        error: (err) => {
          this.validando.set(false);
          this.error.set(err?.error?.mensaje || 'No se pudo confirmar la receta.');
        },
      });
  }
}
