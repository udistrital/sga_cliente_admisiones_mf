import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { debounceTime, distinctUntilChanged, Subscription } from 'rxjs';
import { FormBuilder, FormControl, Validators } from '@angular/forms';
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
import {
  BloqueDescarga, CATEGORIAS_REPORTE, Consolidado, consolidar, contenidoArchivo, ErrorBloque, Excluido, excluidosACsv,
  LIMITE_BLOQUE, motivoDeExcluido, ProgresoDescarga, recorrerPeriodo, ResultadoRecorrido, textoDeExcluido,
} from './descarga-snp.util';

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
export class ListadoAspirantesPregradoComponent implements OnInit, OnDestroy {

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
  /** Total que usa el paginador: las coincidencias si hay búsqueda, si no las fichas del alcance. */
  totalListado = 0;
  /** Texto de la caja de búsqueda y el que se aplicó a la consulta en pantalla. */
  readonly busquedaControl = new FormControl('', { nonNullable: true });
  busquedaAplicada = '';
  busquedaTruncada = false;
  /** El listado en pantalla cargó sin error y no se está recargando: es lo que habilita la descarga. */
  listadoOk = false;
  readonly minCaracteresBusqueda = 4;
  private readonly esperaBusquedaMs = 500;
  private suscripciones = new Subscription();
  private filtroConsulta: { periodo: number, programa: number | null, facultad: number | null, busqueda: string } | null = null;
  private pedidoPagina = 0;

  // Edición de una fila (SNP y documento con que se presentó el examen)
  public editingRowId: number | null = null; // FichaId de la fila en edición
  private valorOriginal: { snp: string, documento: string } | null = null;

  loading = false;

  // Descarga del archivo de SNP de todo el periodo (issue #389)
  descargando = false;
  cancelarDescargaSolicitado = false;
  popupDescargaAbierto = false;
  progresoDescarga: ProgresoDescarga | null = null;
  resultadoDescarga: { recorrido: ResultadoRecorrido, consolidado: Consolidado, periodo: number } | null = null;
  readonly categoriasReporte = CATEGORIAS_REPORTE;
  readonly filtroExcluidos = new FormControl('', { nonNullable: true });
  readonly maxExcluidosEnPantalla = 100;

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
    this.suscribirConsultaAutomatica();
    this.loading = true;
    try {
      await this.cargarSelects();
    } catch {
      // cada consulta que falla ya mostró su aviso
    } finally {
      this.loading = false;
    }
  }

  /** Periodo, facultad y programa consultan solos al cambiar; el buscador, al dejar de escribir. */
  private suscribirConsultaAutomatica() {
    this.suscripciones.add(
      this.firstFormGroup.valueChanges.pipe(
        debounceTime(100), // facultad y programa cambian juntos al elegir facultad: una sola consulta
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      ).subscribe(() => { void this.generarBusqueda(); }),
    );
    this.suscripciones.add(
      this.busquedaControl.valueChanges.pipe(
        debounceTime(this.esperaBusquedaMs),
        distinctUntilChanged((a, b) => a.trim() === b.trim()),
      ).subscribe(texto => {
        const t = texto.trim();
        if (t.length === 0) { if (this.busquedaAplicada) void this.buscar(); } // campo vacío: vuelve al listado completo
        else if (t.length >= this.minCaracteresBusqueda) void this.buscar();
        // con 1 a 3 caracteres no se consulta
      }),
    );
  }

  ngOnDestroy(): void {
    this.suscripciones.unsubscribe();
    // Si se sale de la pantalla en pleno descargue, se termina el bloque en curso y no se pide más.
    this.cancelarDescargaSolicitado = true;
  }

  @HostListener('window:beforeunload', ['$event'])
  avisarSalida(event: BeforeUnloadEvent) {
    if (this.descargando) {
      event.preventDefault();
      event.returnValue = '';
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

  /** Consulta el listado con el periodo y los filtros del formulario (conserva la búsqueda aplicada, si hay). */
  async generarBusqueda() {
    const periodo = Number(this.firstFormGroup.get('validatorPeriodo')?.value);
    if (!periodo) return;
    const programa = Number(this.firstFormGroup.get('validatorProyecto')?.value) || null;
    const facultad = Number(this.firstFormGroup.get('validatorFacultad')?.value) || null;
    this.filtroConsulta = { periodo, programa, facultad, busqueda: this.busquedaAplicada };
    this.pageIndex = 0;
    await this.consultar();
  }

  /** Busca por SNP, documento o nombre dentro del periodo y los filtros de la consulta (en el servidor). */
  async buscar() {
    if (!this.filtroConsulta) return;
    this.filtroConsulta = { ...this.filtroConsulta, busqueda: this.busquedaControl.value.trim() };
    this.pageIndex = 0;
    await this.consultar();
  }

  /** La X: limpia el campo y vuelve al listado completo de inmediato. */
  async limpiarBusqueda() {
    this.busquedaControl.setValue('', { emitEvent: false });
    await this.buscar();
  }

  async cambiarPagina(event: PageEvent) {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    await this.consultar();
  }

  /**
   * Pide la página con el filtro actual. Si mientras tanto salió otra consulta, esta se descarta y no toca la pantalla:
   * siempre se ve la última. La descarga queda en gris mientras se recarga o si la consulta falla.
   */
  private async consultar() {
    this.cancelarEdicion();
    this.listadoOk = false;
    this.loading = true;
    const respuesta = this.cargarPagina();
    const pedido = this.pedidoPagina;
    try {
      if (await respuesta) {
        this.consultado = true;
        this.listadoOk = true;
      }
    } catch {
      // el aviso ya se mostró
    } finally {
      if (pedido === this.pedidoPagina) this.loading = false;
    }
  }

  private urlListado(): string {
    const f = this.filtroConsulta!;
    let url = 'admision/listado-snp-pregrado?periodo=' + f.periodo
      + '&limite=' + this.pageSize + '&desplazamiento=' + (this.pageIndex * this.pageSize);
    if (f.programa) url += '&programa=' + f.programa;
    if (f.facultad) url += '&facultad=' + f.facultad;
    if (f.busqueda) url += '&busqueda=' + encodeURIComponent(f.busqueda);
    return url;
  }

  /** Pide solo la página que se muestra: el MID resuelve personas y pagos de esas filas y devuelve los contadores. */
  private cargarPagina(): Promise<boolean> {
    if (!this.filtroConsulta) return Promise.resolve(false);
    const pedido = ++this.pedidoPagina;
    return new Promise((resolve, reject) => {
      this.sgaAdmisionService.get(this.urlListado()).subscribe({
        next: (res: any) => {
          if (pedido !== this.pedidoPagina) { resolve(false); return; } // llegó una página más nueva: se descarta
          const datos = res?.Success && res.Data && typeof res.Data === 'object' ? res.Data : null;
          if (!datos) {
            this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.error_consulta'));
            reject([]);
            return;
          }
          this.conFicha = Number(datos.ConFicha) || 0;
          this.sinFicha = Number(datos.SinFicha) || 0;
          this.sinDatosPersona = datos.SinDatosPersona === true;
          this.busquedaAplicada = typeof datos.Busqueda === 'string' ? datos.Busqueda : '';
          this.busquedaTruncada = datos.Truncado === true;
          this.totalListado = this.busquedaAplicada ? (Number(datos.Coincidencias) || 0) : this.conFicha;
          const filas: any[] = Array.isArray(datos.Filas) ? datos.Filas : [];
          this.dataSource.data = filas.map((f: any) => this.aFila(f));
          resolve(true);
        },
        error: (error: any) => {
          if (pedido !== this.pedidoPagina) { resolve(false); return; } // un error viejo no pisa la pantalla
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
      motivo_recibo: f.MotivoRecibo,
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

  // ---------------------------------------------------------------------------------------------------------------
  // Descarga del archivo de SNP (todo el periodo, toda la universidad, sin importar los filtros de la pantalla)

  get periodoParaDescarga(): number {
    return Number(this.firstFormGroup.get('validatorPeriodo')?.value) || 0;
  }

  get puedeIniciarDescarga(): boolean {
    // Hay periodo y el listado cargó sin error; en gris mientras se recarga o si la consulta falla.
    return this.puedeDescargarSnp && this.periodoParaDescarga > 0 && this.listadoOk && !this.descargando && !this.loading;
  }

  async descargarSnp() {
    // Un segundo clic (o una llamada directa) mientras hay una descarga en curso no hace nada.
    if (this.descargando) return;
    if (!this.puedeDescargarSnp) {
      this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.sin_permiso_descargar'));
      return;
    }
    const periodo = this.periodoParaDescarga;
    if (!periodo) return;

    this.descargando = true;
    this.cancelarDescargaSolicitado = false;
    this.resultadoDescarga = null;
    this.filtroExcluidos.setValue('');
    this.progresoDescarga = { fase: 'descarga', hechas: 0, total: 0 };
    this.popupDescargaAbierto = true;
    try {
      const recorrido = await recorrerPeriodo(
        (desplazamiento, limite) => this.pedirBloqueDescarga(periodo, desplazamiento, limite),
        {
          cancelado: () => this.cancelarDescargaSolicitado,
          alAvanzar: p => { this.progresoDescarga = p; },
          limite: LIMITE_BLOQUE,
        },
      );
      this.resultadoDescarga = { recorrido, consolidado: consolidar(recorrido.filas), periodo };
      // El archivo NO se baja solo: se muestra el reporte y la persona lo pide con su botón.
    } catch (e) {
      console.error(e);
      this.popUpManager.showErrorAlert(this.translate.instant('listado_pregrado.descarga_error'));
      this.popupDescargaAbierto = false;
    } finally {
      this.descargando = false;
      this.cancelarDescargaSolicitado = false;
    }
  }

  cancelarDescarga() {
    if (this.descargando) this.cancelarDescargaSolicitado = true;
  }

  cerrarPopupDescarga() {
    if (!this.descargando) {
      this.popupDescargaAbierto = false;
      this.resultadoDescarga = null;
    }
  }

  private pedirBloqueDescarga(periodo: number, desplazamiento: number, limite: number): Promise<BloqueDescarga> {
    const url = 'admision/descarga-snp-pregrado?periodo=' + periodo + '&desplazamiento=' + desplazamiento + '&limite=' + limite;
    return new Promise((resolve, reject) => {
      this.sgaAdmisionService.get(url).subscribe({
        next: (res: any) => {
          if (res?.Success && res.Data && typeof res.Data === 'object' && Array.isArray(res.Data.Filas)) {
            resolve(res.Data as BloqueDescarga);
          } else {
            reject({ estado: 200, mensaje: res?.Message || this.translate.instant('listado_pregrado.descarga_respuesta_invalida') } as ErrorBloque);
          }
        },
        error: (e: any) => {
          const mensaje = typeof e?.error?.Message === 'string' ? e.error.Message : '';
          reject({ estado: Number(e?.status ?? 0), mensaje } as ErrorBloque);
        },
      });
    });
  }

  private guardarArchivo(consolidado: Consolidado, periodo: number) {
    this.bajar(contenidoArchivo(consolidado.lineas), 'text/plain;charset=utf-8', 'snp-pregrado-periodo-' + periodo + '.txt');
  }

  private bajar(contenido: string, tipo: string, nombre: string) {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** Hay archivo para bajar solo si la descarga llegó hasta el final y trae al menos un SNP. */
  get hayArchivo(): boolean {
    const r = this.resultadoDescarga;
    return !!r && r.recorrido.estado === 'completo' && r.consolidado.lineas.length > 0;
  }

  /** Baja el archivo para PRISMA (lo pide la persona desde el reporte). */
  descargarArchivoPrisma() {
    const r = this.resultadoDescarga;
    if (r && r.recorrido.estado === 'completo' && r.consolidado.lineas.length > 0) this.guardarArchivo(r.consolidado, r.periodo);
  }

  get porcentajeDescarga(): number {
    const p = this.progresoDescarga;
    return p && p.total > 0 ? Math.min(100, Math.floor((p.hechas / p.total) * 100)) : 0;
  }

  get motivoDescarga(): string {
    const m = this.resultadoDescarga?.recorrido.motivo;
    return m === 'sin_avance' ? this.translate.instant('listado_pregrado.descarga_motivo_sin_avance') : (m || '');
  }

  private get excluidosFiltrados(): Excluido[] {
    const todos = this.resultadoDescarga?.consolidado.excluidos ?? [];
    const f = this.filtroExcluidos.value.trim().toLowerCase();
    if (!f) return todos;
    const palabras = f.split(/\s+/);
    return todos.filter(e => {
      const texto = textoDeExcluido(e, this.motivoExcluido(e), this.etiquetaCategoriaDescarga(e.Categoria));
      return palabras.every(p => texto.includes(p));
    });
  }

  get excluidosEnPantalla(): Excluido[] {
    return this.excluidosFiltrados.slice(0, this.maxExcluidosEnPantalla);
  }

  get cantidadExcluidosFiltrados(): number {
    return this.excluidosFiltrados.length;
  }

  etiquetaCategoriaDescarga(categoria: string): string {
    return this.translate.instant('listado_pregrado.cat.' + categoria);
  }

  motivoExcluido(e: Excluido): string {
    return motivoDeExcluido(e, (clave, parametros) => this.translate.instant(clave, parametros));
  }

  descargarReporteExcluidos() {
    const r = this.resultadoDescarga;
    if (!r) return;
    const encabezados = ['snp', 'documento_examen', 'categoria', 'estado_recibo', 'recibo', 'nombre', 'documento', 'programa', 'inscripcion', 'persona', 'motivo']
      .map(c => this.translate.instant('listado_pregrado.csv.' + c));
    const csv = excluidosACsv(
      r.consolidado.excluidos,
      c => this.etiquetaCategoriaDescarga(c),
      id => this.nombreProyecto.get(id) ?? String(id),
      e => this.motivoExcluido(e),
      encabezados,
    );
    this.bajar(csv, 'text/csv;charset=utf-8', 'excluidos-snp-pregrado-periodo-' + r.periodo + '.csv');
  }
}
