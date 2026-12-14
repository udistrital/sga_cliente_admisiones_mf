import { Component, Input, OnChanges, OnInit, SimpleChanges } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { MatIconModule } from '@angular/material/icon';
import { ProgramaSinSuite, SuitePendienteService } from 'src/app/services/suite-pendiente.service';
import { idAcademico } from 'src/app/services/filtros-programa.service';

/**
 * Alerta persistente de suites de inscripción sin configurar (SGAv2 #941).
 *
 * Se monta en el listado de aspirantes de posgrado y evalúa, para el periodo
 * del filtro, los programas POS a cargo del usuario y el tipo NUEPOS. No
 * bloquea la carga del listado: la validación corre por fuera del flujo
 * principal y un error de consulta no genera falsos positivos.
 */
@Component({
  selector: 'app-alerta-suite-pendiente',
  imports: [CommonModule, TranslateModule, MatIconModule],
  templateUrl: './alerta-suite-pendiente.component.html',
  styleUrls: ['./alerta-suite-pendiente.component.scss'],
  standalone: true,
})
export class AlertaSuitePendienteComponent implements OnInit, OnChanges {
  /** Objeto periodo del filtro (con Id y Nombre). */
  @Input() periodo: any = null;
  /** Si hay un programa seleccionado en el filtro, la validación se acota a él. */
  @Input() programaId: number | null = null;
  @Input() autoCargar = true;

  cargando = false;
  pendientes: ProgramaSinSuite[] = [];
  private error = false;
  private revision = 0;
  private iniciado = false;

  constructor(
    private suitePendiente: SuitePendienteService,
    private router: Router,
  ) {}

  get periodoId(): number {
    return idAcademico(this.periodo);
  }

  get periodoNombre(): string {
    return String(this.periodo?.Nombre ?? this.periodoId);
  }

  get visible(): boolean {
    return !this.cargando && !this.error && this.pendientes.length > 0;
  }

  ngOnInit() {
    this.iniciado = true;
    if (this.autoCargar) {
      this.cargar();
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!this.iniciado || !this.autoCargar) {
      return;
    }
    const cambiaPeriodo = 'periodo' in changes
      && this.periodoId !== idAcademico(changes['periodo']?.previousValue);
    const cambiaPrograma = 'programaId' in changes
      && changes['programaId']?.currentValue !== changes['programaId']?.previousValue;
    if (cambiaPeriodo || cambiaPrograma) {
      this.cargar();
    }
  }

  async cargar() {
    if (!this.periodoId) {
      return;
    }
    const revision = ++this.revision;
    try {
      this.cargando = true;
      this.error = false;

      // Roles con todos los programas: validar solo el programa seleccionado
      // para no disparar decenas de consultas al entrar al listado.
      if (await this.suitePendiente.esUsuarioGlobal()) {
        if (revision !== this.revision) { return; }
        this.pendientes = this.programaId ? await this.validarProgramas(revision) : [];
        return;
      }

      this.pendientes = await this.validarProgramas(revision);
    } catch (e) {
      if (revision !== this.revision) { return; }
      this.error = true;
      this.pendientes = [];
      console.error('[SuitePendiente] Error al validar las suites pendientes', e);
    } finally {
      if (revision === this.revision) {
        this.cargando = false;
      }
    }
  }

  private async validarProgramas(revision: number): Promise<ProgramaSinSuite[]> {
    const [programas, tipo] = await Promise.all([
      this.suitePendiente.programasPosACargo(),
      this.suitePendiente.tipoNuepos(),
    ]);
    if (revision !== this.revision) { return this.pendientes; }

    if (!tipo) {
      console.warn('[SuitePendiente] No fue posible resolver el tipo de inscripción NUEPOS');
      return [];
    }

    const objetivo = this.programaId
      ? programas.filter(programa => idAcademico(programa) === Number(this.programaId))
      : programas;
    if (objetivo.length === 0) {
      return [];
    }

    return this.suitePendiente.pendientes(this.periodoId, objetivo, tipo);
  }

  configurar(pendiente: ProgramaSinSuite) {
    this.router.navigate(['suite-programa'], {
      queryParams: {
        periodo: pendiente.periodoId,
        programa: pendiente.programaId,
        tipoInscripcion: pendiente.tipoInscripcionId,
      },
    });
  }
}
