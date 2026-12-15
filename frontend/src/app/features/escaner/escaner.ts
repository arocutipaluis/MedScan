import { DecimalPipe } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  AlertaClinica,
  CandidatoMedicamento,
  MedicamentoRecetado,
  Receta,
  ResumenAlertas,
} from '../../core/models/receta.model';
import { AuthService } from '../../core/services/auth.service';
import { RecetasService } from '../../core/services/recetas.service';
import { SocketService } from '../../core/services/socket.service';

interface BorradorMedicamento {
  nombreLeido: string;
  principioActivo: string;
  dosis: string;
  frecuenciaHoras: number;
  duracionDias: number;
  instrucciones: string;
}

@Component({
  selector: 'app-escaner',
  standalone: true,
  imports: [FormsModule, RouterLink, DecimalPipe],
  templateUrl: './escaner.html',
  styleUrl: './escaner.css',
})
export class Escaner implements OnInit, OnDestroy {
  private readonly recetasService = inject(RecetasService);
  private readonly route = inject(ActivatedRoute);
  private readonly socket = inject(SocketService);
  protected readonly auth = inject(AuthService);

  @ViewChild('canvasPreview') private canvasRef?: ElementRef<HTMLCanvasElement>;

  private imagenOriginal: HTMLImageElement | null = null;
  private subs = new Subscription();

  protected readonly tieneImagen = signal(false);
  protected readonly nombreArchivo = signal<string | null>(null);
  protected readonly escenarioDemoActivo = signal<string | null>(null);
  protected readonly filtroAuto = signal(true);
  protected readonly filtroGrises = signal(false);
  protected readonly filtroContraste = signal(112);
  protected readonly filtroBinarizar = signal(false);
  protected readonly verOriginal = signal(false);
  protected readonly resumenAutoFiltro = signal<string | null>(null);

  protected readonly escaneando = signal(false);
  protected readonly guardandoMedId = signal<number | null>(null);
  protected readonly solicitandoRevision = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly mensajeExito = signal<string | null>(null);

  protected readonly recetaActual = signal<Receta | null>(null);
  protected readonly alertas = signal<AlertaClinica[]>([]);
  protected readonly resumenAlertas = signal<ResumenAlertas>({
    total: 0,
    graves: 0,
    moderadas: 0,
    leves: 0,
  });
  protected readonly fuenteOcr = signal<string | null>(null);

  protected readonly editandoMedId = signal<number | null>(null);
  protected borrador: BorradorMedicamento = {
    nombreLeido: '',
    principioActivo: '',
    dosis: '',
    frecuenciaHoras: 8,
    duracionDias: 7,
    instrucciones: '',
  };

  protected readonly medicamentosDuda = computed(
    () => (this.recetaActual()?.medicamentos || []).filter((m) => m.confianza !== 'ALTA').length
  );

  protected readonly pasoActivo = computed(() => {
    if (this.recetaActual()) return 3;
    if (this.tieneImagen()) return 2;
    return 1;
  });

  ngOnInit(): void {
    this.subs.add(
      this.route.queryParamMap.subscribe((params) => {
        const recetaId = Number(params.get('recetaId'));
        if (recetaId > 0) {
          this.cargarRecetaPorId(recetaId);
        }
      })
    );

    this.subs.add(
      this.socket.recetaValidada$.subscribe((ev) => {
        if (this.recetaActual()?.id === ev.recetaId) {
          this.cargarRecetaPorId(ev.recetaId);
          this.mensajeExito.set(
            `Receta #${ev.recetaId} confirmada en vivo por ${ev.revisadoPorNombre}.`
          );
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  protected horariosEstimados(frecuenciaHoras: number): string[] {
    if (frecuenciaHoras >= 24) return ['08:00'];
    if (frecuenciaHoras === 12) return ['08:00', '20:00'];
    if (frecuenciaHoras === 8) return ['07:00', '15:00', '23:00'];
    if (frecuenciaHoras === 6) return ['06:00', '12:00', '18:00', '23:30'];
    return ['08:00', '16:00'];
  }

  protected alSeleccionarArchivo(event: Event): void {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;

    this.error.set(null);
    this.mensajeExito.set(null);
    this.escenarioDemoActivo.set(null);
    this.nombreArchivo.set(archivo.name);

    const lector = new FileReader();
    lector.onload = () => {
      this.cargarDataUrlEnCanvas(String(lector.result || ''));
    };
    lector.readAsDataURL(archivo);
  }

  protected cargarMuestra(escenario: 'riesgo_completo' | 'duda_manuscrita' | 'receta_segura'): void {
    this.error.set(null);
    this.mensajeExito.set(null);
    this.escenarioDemoActivo.set(escenario);

    const off = document.createElement('canvas');
    off.width = 760;
    off.height = 520;
    const ctx = off.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#f5f2e8';
    ctx.fillRect(0, 0, off.width, off.height);
    ctx.strokeStyle = '#c5bfb0';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, off.width - 36, off.height - 36);

    ctx.fillStyle = '#0d6e6e';
    ctx.fillRect(36, 36, 44, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('Rx', 44, 67);

    ctx.fillStyle = '#23353a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('RECETA MÉDICA PERSONAL', 96, 56);
    ctx.font = '14px monospace';
    ctx.fillStyle = '#536267';

    const lineasPorEscenario: Record<string, { doctor: string; items: string[]; nota: string }> = {
      riesgo_completo: {
        doctor: 'Dr. Jorge Salcedo — Medicina Interna',
        items: [
          '1) Amoxil 500 mg (Amoxicilina) — 1 cap c/8h x 7 dias',
          '2) Naproxeno 550 mg — 1 tab c/12h x 5 dias (con comida)',
          '3) Clorfen... / Cetiriz... (?) 10 mg — 1 tab noche x 5d',
        ],
        nota: 'Control en 7 dias.',
      },
      duda_manuscrita: {
        doctor: 'Dra. Patricia Valdivia — Medicina Familiar',
        items: [
          '1) Loratad... / Losar... 10 mg (?) — 1 tab c/24h x 7 dias',
          '2) Paracetamol 500 mg — 1 tab c/8h x 4 dias',
        ],
        nota: 'Trazo manuscrito poco nitido en primer renglon.',
      },
      receta_segura: {
        doctor: 'Dr. Ernesto Paredes — Medicina General',
        items: [
          '1) Paracetamol 500 mg — 1 tab c/8h x 4 dias',
          '2) Cetirizina 10 mg — 1 tab c/24h x 5 dias',
        ],
        nota: 'Hidratacion abundante y reposo relativo.',
      },
    };

    const datos = lineasPorEscenario[escenario];
    ctx.fillText(datos.doctor, 96, 78);
    ctx.beginPath();
    ctx.moveTo(36, 102);
    ctx.lineTo(off.width - 36, 102);
    ctx.strokeStyle = '#9aa6aa';
    ctx.stroke();

    ctx.fillStyle = '#243d63';
    let y = 166;
    for (const linea of datos.items) {
      ctx.font = 'italic 23px Georgia, serif';
      ctx.fillText(linea, 44, y);
      y += 78;
    }

    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#5d6b70';
    ctx.fillText(datos.nota, 44, 458);

    this.nombreArchivo.set(`muestra-${escenario}.jpg`);
    this.cargarDataUrlEnCanvas(off.toDataURL('image/jpeg', 0.92));
  }

  protected actualizarFiltros(): void {
    this.renderizarCanvas();
  }

  protected analizarReceta(): void {
    if (!this.tieneImagen() && !this.escenarioDemoActivo()) {
      this.error.set('Sube una fotografía de tu receta o elige una muestra visual.');
      return;
    }

    this.error.set(null);
    this.mensajeExito.set(null);
    this.escaneando.set(true);

    let imagenBase64: string | undefined;
    let imagenOriginalBase64: string | undefined;
    const canvas = this.canvasRef?.nativeElement;
    if (canvas && this.tieneImagen()) {
      imagenBase64 = canvas.toDataURL('image/jpeg', 0.9);
      imagenOriginalBase64 = this.generarOriginalRedimensionada() || imagenBase64;
    }

    this.recetasService
      .escanear({
        imagenBase64,
        imagenOriginalBase64,
        mimeType: 'image/jpeg',
        escenarioDemo: this.escenarioDemoActivo(),
      })
      .subscribe({
        next: (resp) => {
          this.escaneando.set(false);
          this.aplicarRespuesta(resp);
          this.mensajeExito.set(
            resp.requiereRevisionHumana
              ? 'Receta analizada. Se envió aviso en vivo a tu Cuidador Familiar por alerta grave o letra dudosa.'
              : 'Receta analizada y agregada a tu calendario de tomas.'
          );
        },
        error: (err) => {
          this.escaneando.set(false);
          this.error.set(err?.error?.mensaje || 'No se pudo procesar la receta.');
        },
      });
  }

  protected elegirCandidato(med: MedicamentoRecetado, cand: CandidatoMedicamento): void {
    const receta = this.recetaActual();
    if (!receta) return;

    this.guardandoMedId.set(med.id);
    this.error.set(null);
    this.recetasService
      .actualizarMedicamento(receta.id, med.id, {
        nombreLeido: cand.nombre,
        principioActivo: cand.principioActivo,
        dosis: med.dosis,
        frecuenciaHoras: med.frecuenciaHoras,
        duracionDias: med.duracionDias,
        instrucciones: med.instrucciones,
        confianza: 'ALTA',
        confirmado: true,
      })
      .subscribe({
        next: (resp) => {
          this.guardandoMedId.set(null);
          this.aplicarRespuesta(resp);
          this.mensajeExito.set(`Confirmado ${cand.principioActivo}. Alertas recalculadas.`);
        },
        error: (err) => {
          this.guardandoMedId.set(null);
          this.error.set(err?.error?.mensaje || 'No se pudo actualizar el candidato.');
        },
      });
  }

  protected abrirEdicion(med: MedicamentoRecetado): void {
    this.editandoMedId.set(med.id);
    this.borrador = {
      nombreLeido: med.nombreLeido,
      principioActivo: med.principioActivo,
      dosis: med.dosis,
      frecuenciaHoras: med.frecuenciaHoras,
      duracionDias: med.duracionDias,
      instrucciones: med.instrucciones || '',
    };
  }

  protected cancelarEdicion(): void {
    this.editandoMedId.set(null);
  }

  protected guardarEdicion(med: MedicamentoRecetado): void {
    const receta = this.recetaActual();
    if (!receta) return;

    this.guardandoMedId.set(med.id);
    this.error.set(null);
    this.recetasService
      .actualizarMedicamento(receta.id, med.id, {
        nombreLeido: this.borrador.nombreLeido.trim(),
        principioActivo: this.borrador.principioActivo.trim(),
        dosis: this.borrador.dosis.trim(),
        frecuenciaHoras: Number(this.borrador.frecuenciaHoras),
        duracionDias: Number(this.borrador.duracionDias),
        instrucciones: this.borrador.instrucciones.trim() || null,
        confianza: 'ALTA',
        confirmado: true,
      })
      .subscribe({
        next: (resp) => {
          this.guardandoMedId.set(null);
          this.editandoMedId.set(null);
          this.aplicarRespuesta(resp);
          this.mensajeExito.set('Cambios guardados y alertas actualizadas.');
        },
        error: (err) => {
          this.guardandoMedId.set(null);
          this.error.set(err?.error?.mensaje || 'No se pudieron guardar los cambios.');
        },
      });
  }

  protected solicitarApoyoCuidador(): void {
    const receta = this.recetaActual();
    if (!receta) return;

    this.solicitandoRevision.set(true);
    this.error.set(null);
    this.recetasService
      .solicitarRevision(receta.id, 'Paciente solicitó apoyo de su cuidador familiar desde el escáner')
      .subscribe({
        next: (resp) => {
          this.solicitandoRevision.set(false);
          this.aplicarRespuesta(resp);
          this.mensajeExito.set('Aviso enviado en tiempo real al panel de tu Cuidador Familiar.');
        },
        error: (err) => {
          this.solicitandoRevision.set(false);
          this.error.set(err?.error?.mensaje || 'No se pudo enviar la solicitud.');
        },
      });
  }

  private cargarRecetaPorId(id: number): void {
    this.escaneando.set(true);
    this.error.set(null);
    this.recetasService.obtener(id).subscribe({
      next: (resp) => {
        this.escaneando.set(false);
        this.aplicarRespuesta(resp);
        if (resp.receta.imagenRef) {
          this.cargarDataUrlEnCanvas(resp.receta.imagenRef);
        }
      },
      error: (err) => {
        this.escaneando.set(false);
        this.error.set(err?.error?.mensaje || 'No se pudo cargar la receta.');
      },
    });
  }

  private aplicarRespuesta(resp: {
    receta: Receta;
    alertas: AlertaClinica[];
    resumenAlertas: ResumenAlertas;
    fuenteOcr?: string;
  }): void {
    this.recetaActual.set(resp.receta);
    this.alertas.set(resp.alertas || []);
    this.resumenAlertas.set(
      resp.resumenAlertas || { total: 0, graves: 0, moderadas: 0, leves: 0 }
    );
    if (resp.fuenteOcr) this.fuenteOcr.set(resp.fuenteOcr);
  }

  private cargarDataUrlEnCanvas(dataUrl: string): void {
    const img = new Image();
    img.onload = () => {
      this.imagenOriginal = img;
      this.tieneImagen.set(true);
      setTimeout(() => this.renderizarCanvas(), 0);
    };
    img.src = dataUrl;
  }

  private generarOriginalRedimensionada(): string | null {
    const img = this.imagenOriginal;
    if (!img) return null;
    const off = document.createElement('canvas');
    const maxAncho = 1280;
    const escala = img.width > maxAncho ? maxAncho / img.width : 1;
    off.width = Math.round(img.width * escala);
    off.height = Math.round(img.height * escala);
    const ctx = off.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, off.width, off.height);
    return off.toDataURL('image/jpeg', 0.9);
  }

  private renderizarCanvas(): void {
    const canvas = this.canvasRef?.nativeElement;
    const img = this.imagenOriginal;
    if (!canvas || !img) return;

    const maxAncho = 1280;
    const escala = img.width > maxAncho ? maxAncho / img.width : 1;
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (this.verOriginal()) {
      this.resumenAutoFiltro.set('Vista original (al analizar se envía original + realce)');
      return;
    }

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    const auto = this.filtroAuto();
    const grises = this.filtroGrises();
    const binarizar = this.filtroBinarizar();

    // Realce adaptativo automático: calcula histograma de luminancia (p5..p95)
    // para corregir fotos oscuras o con poco contraste sin borrar tinta fina.
    let low = 0;
    let high = 255;
    if (auto) {
      const hist = new Uint32Array(256);
      let total = 0;
      for (let i = 0; i < data.length; i += 16) {
        const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        hist[lum]++;
        total++;
      }
      const p5 = total * 0.03;
      const p95 = total * 0.97;
      let acum = 0;
      for (let v = 0; v < 256; v++) {
        acum += hist[v];
        if (acum >= p5) {
          low = v;
          break;
        }
      }
      acum = 0;
      for (let v = 0; v < 256; v++) {
        acum += hist[v];
        if (acum >= p95) {
          high = v;
          break;
        }
      }
      if (high - low < 40) {
        low = 0;
        high = 255;
      }
      this.resumenAutoFiltro.set(`Auto-realce aplicado (rango ${low}–${high}) · se envía original + realzada`);
    } else {
      this.resumenAutoFiltro.set('Ajuste manual activo · se envía original + filtrada');
    }

    const span = Math.max(1, high - low);
    const factorContraste = auto ? 1.08 : this.filtroContraste() / 100;

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      if (auto && (low > 5 || high < 250)) {
        r = Math.min(255, Math.max(0, ((r - low) * 255) / span));
        g = Math.min(255, Math.max(0, ((g - low) * 255) / span));
        b = Math.min(255, Math.max(0, ((b - low) * 255) / span));
      }

      if (grises || binarizar) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = lum;
      }

      r = Math.min(255, Math.max(0, (r - 128) * factorContraste + 128));
      g = Math.min(255, Math.max(0, (g - 128) * factorContraste + 128));
      b = Math.min(255, Math.max(0, (b - 128) * factorContraste + 128));

      if (binarizar) {
        const v = r > 152 ? 250 : 22;
        r = g = b = v;
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }

    ctx.putImageData(imgData, 0, 0);
  }
}
