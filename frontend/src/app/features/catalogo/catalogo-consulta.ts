import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InteraccionCatalogo, MedicamentoCatalogo } from '../../core/models/catalogo.model';
import { CatalogoService } from '../../core/services/catalogo.service';

@Component({
  selector: 'app-catalogo-consulta',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './catalogo-consulta.html',
  styleUrl: './catalogo-consulta.css',
})
export class CatalogoConsulta implements OnInit {
  private readonly catalogoService = inject(CatalogoService);

  protected readonly pestana = signal<'medicamentos' | 'interacciones'>('medicamentos');
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly medicamentos = signal<MedicamentoCatalogo[]>([]);
  protected readonly interacciones = signal<InteraccionCatalogo[]>([]);

  protected readonly busqueda = signal('');
  protected readonly severidadFiltro = signal<'TODAS' | 'GRAVE' | 'MODERADA' | 'LEVE'>('TODAS');
  protected readonly opcionesSeveridad: readonly ('TODAS' | 'GRAVE' | 'MODERADA' | 'LEVE')[] = [
    'TODAS',
    'GRAVE',
    'MODERADA',
    'LEVE',
  ];

  protected readonly medicamentosFiltrados = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    if (!q) return this.medicamentos();
    return this.medicamentos().filter(
      (m) =>
        m.nombreComercial.toLowerCase().includes(q) ||
        m.principioActivo.toLowerCase().includes(q) ||
        m.grupoTerapeutico.toLowerCase().includes(q)
    );
  });

  protected readonly interaccionesFiltradas = computed(() => {
    const sev = this.severidadFiltro();
    const q = this.busqueda().trim().toLowerCase();
    return this.interacciones().filter((inter) => {
      const okSev = sev === 'TODAS' || inter.severidad === sev;
      const okTexto =
        !q ||
        inter.principioA.toLowerCase().includes(q) ||
        inter.principioB.toLowerCase().includes(q) ||
        inter.explicacion.toLowerCase().includes(q);
      return okSev && okTexto;
    });
  });

  ngOnInit(): void {
    this.cargar();
  }

  private cargar(): void {
    this.cargando.set(true);
    this.error.set(null);

    this.catalogoService.listarMedicamentos().subscribe({
      next: (meds) => {
        this.medicamentos.set(meds);
        this.catalogoService.listarInteracciones().subscribe({
          next: (inters) => {
            this.interacciones.set(inters);
            this.cargando.set(false);
          },
          error: (err) => {
            this.cargando.set(false);
            this.error.set(err?.error?.mensaje || 'No se pudieron cargar las interacciones.');
          },
        });
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err?.error?.mensaje || 'No se pudo cargar el catálogo farmacológico.');
      },
    });
  }
}
