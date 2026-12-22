import { Component } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatTableDataSource } from '@angular/material/table';
import { PageEvent } from '@angular/material/paginator';
import { TranslateService } from '@ngx-translate/core';
import { OikosService } from 'src/app/services/oikos.service';
import { getRolesUsuario } from 'src/utils/auth.util';
import { PermisosUtils } from 'src/utils/role-permissions';
import { PopUpManager } from 'src/app/managers/popUpManager';
import { ParametrosService } from 'src/app/services/parametros.service';
import { InscripcionService } from 'src/app/services/inscripcion.service';
import { ProyectoAcademicoService } from 'src/app/services/proyecto_academico.service';
import { SgaAdmisionesMid } from 'src/app/services/sga_admisiones_mid.service';

/** Prefijos de SNP válidos (los mismos que acepta el cargue de la #386: AC bachillerato, VG validación). */
const PREFIJOS_SNP = ['AC', 'VG'];
/** Límites de las columnas de la ficha: codigo_icfes varchar(15) y numero_identificacion_icfes numeric(11). */
const MAX_LONGITUD_SNP = 15;
const MAX_DIGITOS_DOCUMENTO = 11;

/** Estados del recibo que devuelve el MID, con la clase de color que los pinta. */
const CLASE_ESTADO_RECIBO: Record<string, string> = {
  'Pago': 'pago',
  'Pendiente pago': 'pendiente',
  'Vencido': 'vencido',
  'Sin recibo': 'neutro',
  'Recibo no encontrado': 'neutro',
  'Sin verificar': 'sin-verificar',
};

@Component({
    selector: 'ngx-listado-aspirantes-pregrado',
    templateUrl: './listado-aspirantes-pregrado.component.html',
    styleUrls: ['./listado-aspirantes-pregrado.component.scss'],
    standalone: false
})
export class ListadoAspirantesPregradoComponent {

  dataSource = new MatTableDataSource<any>([]);

  colums: string[] = [
    'Orden',
    'Credencial',
    'IdentificacionEnExamenEstado',
    'IdentificacionActual',
    'NombreCompleto',
    'Telefono',
    'Correo',
    'CodigoProyecto',
    'TipoInscripcion',
    'Puntaje',
    'EstadoInscripcion',
    'EstadoRecibo',
    'SNP',
    'Acciones'
  ];

  // Solo el periodo es obligatorio; facultad y programa son filtros de la consulta y de los contadores.
  firstFormGroup = this._formBuilder.group({
    validatorPeriodo: ['', Validators.required],
    validatorFacultad: [''],
    validatorProyecto: [''],
  });

  periodos!: any[];
  facultades!: any[];
  proyectosPregrado: any[] = [];
  proyectosCurriculares: any[] = [];
  nombreProyecto = new Map<number, string>();

  // Listado paginado en el servidor y contadores del periodo (y del filtro, si lo hay).
  consultado = false;
  conFicha = 0;
  sinFicha = 0;
  sinDatosPersona = false;
  pageIndex = 0;
  pageSize = 25;
  private filtroConsulta: { periodo: number, programa: number | null, facultad: number | null } | null = null;
  private pedidoPagina = 0;

  // Edición de una fila (SNP y documento con que se presentó el examen)
  public editingRowId: number | null = null; // FichaId de la fila en edición
  private valorOriginal: { snp: string, documento: string } | null = null;

  loading = false;

  readonly opcionesPermisos = [
    'descargar_snp_listado_pregrado',
    'editar_snp_listado_pregrado',
  ];
  permisos: Record<string, boolean> = {};
  permisosListos = false;

  constructor(
    private _formBuilder: FormBuilder,
    private translate: TranslateService,
    private oikosService: OikosService,
    private parametrosService: ParametrosService,
    private inscripcionService: InscripcionService,
    private projectService: ProyectoAcademicoService,
    private sgaAdmisionService: SgaAdmisionesMid,
    private popUpManager: PopUpManager,
    private permisosUtils: PermisosUtils,
  ) { }

  async ngOnInit() {
    this.cargarPermisos();
    this.loading = true;
    try {
      await this.cargarSelects();
    } catch {
      // cada consulta que falla ya mostró su aviso
    } finally {
      this.loading = false;
    }
  }

  private cargarPermisos(): void {
    this.permisosListos = false;
    this.permisos = {};
    this.permisosUtils
      .obtenerPermisos(getRolesUsuario(), this.opcionesPermisos)
      .subscribe(permisos => {
        this.permisos = permisos;
        this.permisosListos = true;
      });
  }

  private tienePermiso(opcion: string): boolean {
    return this.permisosListos && this.permisos[opcion] === true;
  }

  get puedeDescargarSnp(): boolean { return this.tienePermiso('descargar_snp_listado_pregrado'); }
  get puedeEditarSnp(): boolean { return this.tienePermiso('editar_snp_listado_pregrado'); }

  // ---------------------------------------------------------------------------------------------------------------
  // Selectores

  async cargarSelects() {
    await Promise.all([this.cargarPeriodos(), this.cargarFacultades(), this.cargarProyectosPregrado()]);
  }

  cargarFacultades() {
    return new Promise((resolve, reject) => {
      this.oikosService.get('dependencia_padre/FacultadesConProyectos?Activo:true&limit=0')
        .subscribe((res: any) => {
          this.facultades = res;
          resolve(res)
        },
          (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('admision.facultades_error'));
            console.error(error);
            reject([]);
          });
    });
  }

  cargarPeriodos() {
    return new Promise((resolve, reject) => {
      this.parametrosService.get('periodo?query=CodigoAbreviacion:PA&sortby=InicioVigencia,Id&order=desc,desc&limit=0')
        .subscribe((res: any) => {
          this.periodos = res.Data;
          resolve(res)
        },
          (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('admision.periodo_error'));
            console.error(error);
            reject([]);
          });
    });
  }

  cargarProyectosPregrado() {
    return new Promise((resolve, reject) => {
      this.projectService.get('proyecto_academico_institucion?query=Activo:true,NivelFormacionId:1&sortby=Id&order=asc&limit=0')
        .subscribe((res: any) => {
          this.proyectosPregrado = Array.isArray(res) ? res.filter((p: any) => p && p.Id !== undefined) : [];
          this.nombreProyecto = new Map<number, string>(this.proyectosPregrado.map((p: any) => [Number(p.Id), p.Nombre]));
          this.proyectosCurriculares = this.proyectosPregrado;
          resolve(res)
        },
          (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('legalizacion_admision.facultades_error'));
            console.error(error);
            reject([]);
          });
    });
  }

  onFacultadChange(event: any) {
    this.firstFormGroup.get('validatorProyecto')?.setValue('');
    this.proyectosCurriculares = event.value
      ? this.proyectosPregrado.filter((item: any) => item.FacultadId == event.value)
      : this.proyectosPregrado;
  }

  limpiarFiltroPrograma() {
    this.firstFormGroup.get('validatorFacultad')?.setValue('');
    this.firstFormGroup.get('validatorProyecto')?.setValue('');
    this.proyectosCurriculares = this.proyectosPregrado;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Consulta (paginada en el servidor)

  async generarBusqueda() {
    const periodo = Number(this.firstFormGroup.get('validatorPeriodo')?.value);
    if (!periodo) return;
    const programa = Number(this.firstFormGroup.get('validatorProyecto')?.value) || null;
    const facultad = Number(this.firstFormGroup.get('validatorFacultad')?.value) || null;
    this.filtroConsulta = { periodo, programa, facultad };
    this.pageIndex = 0;
    this.cancelarEdicion();
    this.loading = true;
    try {
      await this.cargarPagina();
      this.consultado = true;
    } catch {
      // el aviso ya se mostró
    } finally {
      this.loading = false;
    }
  }

  async cambiarPagina(event: PageEvent) {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.cancelarEdicion();
    this.loading = true;
    try {
      await this.cargarPagina();
    } catch {
      // el aviso ya se mostró
    } finally {
      this.loading = false;
    }
  }

  private urlListado(): string {
    const f = this.filtroConsulta!;
    let url = 'admision/listado-snp-pregrado?periodo=' + f.periodo
      + '&limite=' + this.pageSize + '&desplazamiento=' + (this.pageIndex * this.pageSize);
    if (f.programa) url += '&programa=' + f.programa;
    if (f.facultad) url += '&facultad=' + f.facultad;
    return url;
  }

  /** Pide solo la página que se muestra: el MID resuelve personas y pagos de esas filas y devuelve los contadores. */
  private cargarPagina(): Promise<void> {
    if (!this.filtroConsulta) return Promise.resolve();
    const pedido = ++this.pedidoPagina;
    return new Promise((resolve, reject) => {
      this.sgaAdmisionService.get(this.urlListado()).subscribe({
        next: (res: any) => {
          if (pedido !== this.pedidoPagina) { resolve(); return; } // llegó una página más nueva
          const datos = res?.Success && res.Data && typeof res.Data === 'object' ? res.Data : null;
          if (!datos) {
            this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.error_consulta'));
            reject([]);
            return;
          }
          this.conFicha = Number(datos.ConFicha) || 0;
          this.sinFicha = Number(datos.SinFicha) || 0;
          this.sinDatosPersona = datos.SinDatosPersona === true;
          const filas: any[] = Array.isArray(datos.Filas) ? datos.Filas : [];
          this.dataSource.data = filas.map((f: any) => this.aFila(f));
          resolve();
        },
        error: (error: any) => {
          console.error(error);
          this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.error_consulta'));
          reject([]);
        },
      });
    });
  }

  private aFila(f: any) {
    return {
      ficha_id: f.FichaId,
      inscripcion_id: f.InscripcionId,
      persona_id: f.PersonaId,
      numeral: f.Orden,
      credencial: f.Credencial,
      num_doc_icfes: f.DocumentoExamen,
      num_doc_actual: f.Documento,
      nombre_completo: f.Nombre,
      telefono: f.Telefono,
      correo: f.Correo,
      cod_proyecto: this.nombreProyecto.get(Number(f.ProgramaId)) ?? f.ProgramaId,
      tipo_inscripcion: f.TipoInscripcion,
      puntaje: f.NotaFinal,
      estado_inscripcion: f.Estado,
      estado_recibo: f.EstadoRecibo,
      recibo: f.Recibo,
      snp: f.Snp,
      estado_edicion: false,
    };
  }

  claseEstadoRecibo(estado: string): string {
    return CLASE_ESTADO_RECIBO[estado] ?? 'sin-verificar';
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Edición del SNP y del documento con que se presentó el examen

  /** Menú de la fila: primer clic entra a edición, segundo guarda. */
  editar = async (fichaId: number) => {
    if (!this.validarPermisoEditar()) return;
    const fila = this.dataSource.data.find(r => r.ficha_id === fichaId);
    if (!fila) return;
    if (this.editingRowId === fichaId) {
      await this.guardarEdicion(fila);
    } else {
      this.cancelarEdicion();
      this.valorOriginal = { snp: String(fila.snp ?? ''), documento: String(fila.num_doc_icfes ?? '') };
      this.editingRowId = fichaId;
      fila.estado_edicion = true;
    }
  }

  /** El botón del menú ya se deshabilita sin permiso; esto protege contra llamadas directas o permisos que cambiaron. */
  private validarPermisoEditar(): boolean {
    if (this.puedeEditarSnp) return true;
    this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.sin_permiso_editar'));
    this.cancelarEdicion();
    return false;
  }

  /** Sale del modo edición y devuelve los valores que tenía la fila. */
  cancelarEdicion() {
    if (this.editingRowId !== null && this.valorOriginal) {
      const fila = this.dataSource.data.find(r => r.ficha_id === this.editingRowId);
      if (fila) {
        fila.snp = this.valorOriginal.snp;
        fila.num_doc_icfes = this.valorOriginal.documento;
        fila.estado_edicion = false;
      }
    }
    this.editingRowId = null;
    this.valorOriginal = null;
  }

  private salirDeEdicion(fila: any) {
    fila.estado_edicion = false;
    this.editingRowId = null;
    this.valorOriginal = null;
  }

  private async guardarEdicion(fila: any) {
    if (!this.validarPermisoEditar()) return;
    const snp = String(fila.snp ?? '').trim();
    const documento = String(fila.num_doc_icfes ?? '').trim();
    const original = this.valorOriginal!;

    if (!snp) { this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.snp_vacio')); return; }
    if (snp.length > MAX_LONGITUD_SNP) {
      this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.snp_muy_largo', { max: MAX_LONGITUD_SNP }));
      return;
    }
    if (documento && (!/^\d+$/.test(documento) || documento.length > MAX_DIGITOS_DOCUMENTO)) {
      this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.documento_invalido', { max: MAX_DIGITOS_DOCUMENTO }));
      return;
    }
    if (snp === original.snp && documento === original.documento.trim()) {
      this.cancelarEdicion(); // nada cambió: no se escribe
      return;
    }

    this.loading = true;
    try {
      // La ficha se vuelve a leer: sin ficha activa no se escribe nada
      const fichas = await this.fichasActivas(fila.inscripcion_id);
      const ficha = fichas.find((f: any) => f.Id === fila.ficha_id) ?? fichas[0];
      if (!ficha) {
        this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.snp_sin_ficha'));
        this.cancelarEdicion();
        return;
      }
      const advertencias = await this.advertenciasDelSnp(snp, fila, ficha);

      ficha.CodigoIcfes = snp;
      ficha.NumeroIdentificacionIcfes = documento ? Number(documento) : 0;
      await this.actualizarFicha(ficha);

      fila.snp = snp;
      fila.num_doc_icfes = documento;
      this.salirDeEdicion(fila);
      if (advertencias.length > 0) {
        this.popUpManager.showAlert(this.translate.instant('listado_pregrado.snp_guardado_con_advertencias'), advertencias.join('\n'));
      } else {
        this.popUpManager.showSuccessAlert(this.translate.instant('listado_pregrado.snp_actualizado'));
      }
    } catch (error) {
      // el aviso ya se mostró; la fila queda en edición para corregir o cancelar
      console.error(error);
    } finally {
      this.loading = false;
    }
  }

  private fichasActivas(inscripcionId: number): Promise<any[]> {
    return new Promise((resolve, reject) => {
      this.inscripcionService.get('inscripcion_pregrado?query=Activo:true,InscripcionId.Id:' + inscripcionId + '&sortby=Id&order=asc')
        .subscribe({
          next: (res: any) => resolve(this.registrosReales(res)),
          error: (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('admision.inscripciones_error'));
            reject(error);
          },
        });
    });
  }

  /** Advertencias que no bloquean el guardado: prefijo desconocido y SNP que ya tiene otra persona en el periodo. */
  private async advertenciasDelSnp(snp: string, fila: any, ficha: any): Promise<string[]> {
    const advertencias: string[] = [];
    if (!PREFIJOS_SNP.some(p => snp.toUpperCase().startsWith(p))) {
      advertencias.push(this.translate.instant('listado_pregrado.advertencia_prefijo', { prefijos: PREFIJOS_SNP.join(' / ') }));
    }
    const periodo = ficha?.InscripcionId?.PeriodoId;
    if (periodo) {
      try {
        const mismas = await new Promise<any[]>((resolve, reject) => {
          this.inscripcionService.get('inscripcion_pregrado?limit=0&fields=Id,InscripcionId&query=Activo:true,InscripcionId.PeriodoId:' + periodo
            + ',InscripcionId.Activo:true,CodigoIcfes__iexact:' + encodeURIComponent(snp))
            .subscribe({ next: (res: any) => resolve(this.registrosReales(res)), error: reject });
        });
        // Una misma persona puede tener el mismo SNP en las fichas de sus distintos programas: eso no es un repetido.
        const deOtros = mismas.filter((m: any) => m.Id !== ficha.Id && Number(m.InscripcionId?.PersonaId) !== Number(fila.persona_id));
        if (deOtros.length > 0) {
          advertencias.push(this.translate.instant('listado_pregrado.advertencia_repetido', { n: deOtros.length }));
        }
      } catch {
        advertencias.push(this.translate.instant('listado_pregrado.advertencia_repetido_no_verificado'));
      }
    }
    return advertencias;
  }

  private registrosReales(res: any): any[] {
    return Array.isArray(res)
      ? res.filter((x: any) => x !== null && typeof x === 'object' && Object.keys(x).length > 0)
      : [];
  }

  private actualizarFicha(ficha: any): Promise<any> {
    return new Promise((resolve, reject) => {
      this.inscripcionService.put('inscripcion_pregrado', ficha).subscribe({
        next: (res: any) => resolve(res),
        error: (error: any) => {
          this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.snp_error_guardar'));
          reject(error);
        },
      });
    });
  }
}
