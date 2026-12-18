import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { MatStepper } from '@angular/material/stepper';
import { TranslateService } from '@ngx-translate/core';
import { OikosService } from 'src/app/services/oikos.service';
import { ParametrosService } from 'src/app/services/parametros.service';
import { PopUpManager } from 'src/app/managers/popUpManager';
import { InscripcionService } from 'src/app/services/inscripcion.service';
import { EvaluacionInscripcionService } from 'src/app/services/evaluacion_inscripcion.service';
import { ProyectoAcademicoService } from 'src/app/services/proyecto_academico.service';
import { TercerosService } from 'src/app/services/terceros.service';
import { SgaAdmisionesMid } from 'src/app/services/sga_admisiones_mid.service';
import { getRolesUsuario } from 'src/utils/auth.util';
import { PermisosUtils } from 'src/utils/role-permissions';
import {
  agruparEnBloques, detalleACsv, ejecutarCargue, ErrorEnvio, FilaArchivo, leerArchivo, Progreso, RespuestaBloque,
  ResultadoCargue,
} from './cargue-snp.util';

/** Criterio que se carga con este archivo: 1 = ICFES. */
const CRITERIO_ICFES = 1;
/** Filas por petición al MID. El MID acepta hasta 500 y corta por tiempo lo que no alcance a procesar. */
const TAMANO_BLOQUE = 200;
/** Filas que se dibujan del detalle del reporte; el archivo CSV trae todas. */
const MAX_DETALLE_EN_PANTALLA = 200;
/** Resultados que devuelve como máximo la búsqueda por documento o SNP. */
const MAX_RESULTADOS_BUSQUEDA = 50;
const MIN_CARACTERES_BUSQUEDA = 4;
const MAX_PERSONAS_POR_DOCUMENTO = 5;
const CATEGORIAS = [
  'guardadas', 'ya_cargadas', 'no_encontradas', 'pendientes_separacion', 'prefijo_desconocido', 'con_observaciones',
  'conflicto', 'programa_sin_configuracion', 'documento_ambiguo', 'sin_ficha_icfes', 'fila_invalida', 'error_escritura',
];

@Component({
    selector: 'ngx-cargue-snp',
    templateUrl: './cargue-snp.component.html',
    styleUrls: ['./cargue-snp.component.scss'],
    standalone: false
})
export class CargueSnpComponent implements OnInit, OnDestroy {
  colums: string[] = [
    'Orden',
    'IdentificacionEnExamenEstado',
    'IdentificacionActual',
    'NombreCompleto',
    'Correo',
    'Telefono',
    'CodigoProyecto',
    'SNP',
    'Acciones'
  ];

  // Solo el periodo es obligatorio; facultad y programa son filtros de la consulta y de los contadores.
  firstFormGroup = this._formBuilder.group({
    validatorPeriodo: ['', Validators.required],
    validatorFacultad: [''],
    validatorProyecto: [''],
  });
  secondFormGroup = this._formBuilder.group({
    secondCtrl: ['', Validators.required],
  });
  isLinear = true;

  tiles = [
    { cols: 3, rows: 1, color: '#03678F', textColor: 'white' },
    { cols: 1, rows: 2, color: 'white', textColor: 'black' },
    { cols: 1, rows: 2, color: 'white', textColor: 'black' },
    { cols: 1, rows: 2, color: 'white', textColor: 'black' },
  ];

  periodos!: any[];
  facultades!: any[];
  proyectosPregrado!: any[];
  proyectosCurriculares: any[] = [];
  nombreProyecto = new Map<number, string>();

  // Listado paginado en el servidor y contadores de todo el periodo (y programa, si se filtró).
  filas: any[] = [];
  consultado = false;
  totalInscritos = 0;
  inscritosPendientes = 0;
  inscritosCargados = 0;
  pageIndex = 0;
  pageSize = 10;
  private cargados = new Set<number>();
  private filtroConsulta: { periodo: number, programa: number | null } | null = null;
  private pedidoPagina = 0;
  private infoTelefonoId: number | null | undefined; // undefined = sin consultar; null = no se pudo resolver

  // Búsqueda de una persona concreta (se resuelve en el servidor)
  terminoBusqueda = '';
  modoBusqueda = false;
  resultadosBusqueda = 0;
  readonly minCaracteresBusqueda = MIN_CARACTERES_BUSQUEDA;
  readonly maxResultadosBusqueda = MAX_RESULTADOS_BUSQUEDA;

  loading = false;

  // Cargue en curso y reporte
  cargando = false;
  cancelarSolicitado = false;
  popupAbierto = false;
  progreso: Progreso | null = null;
  resultado: ResultadoCargue | null = null;
  readonly categorias = CATEGORIAS;
  readonly maxDetalleEnPantalla = MAX_DETALLE_EN_PANTALLA;

  readonly opcionesPermisos = ['cargar_snp'];
  permisos: Record<string, boolean> = {};
  permisosListos = false;

  constructor(
    private _formBuilder: FormBuilder,
    private translate: TranslateService,
    private oikosService: OikosService,
    private parametrosService: ParametrosService,
    private inscripcionService: InscripcionService,
    private evaluacionInscripcionService: EvaluacionInscripcionService,
    private projectService: ProyectoAcademicoService,
    private popUpManager: PopUpManager,
    private tercerosService: TercerosService,
    private admisionesMid: SgaAdmisionesMid,
    private permisosUtils: PermisosUtils,
  ) {}

  async ngOnInit() {
    this.cargarPermisos();
    this.loading = true;
    try {
      await this.cargarSelects();
    } catch {
      // cada servicio que falla ya mostró su aviso
    } finally {
      this.loading = false;
    }
  }

  ngOnDestroy(): void {
    // Si se sale de la pantalla en pleno cargue, se termina el bloque en curso y no se envía más.
    this.cancelarSolicitado = true;
  }

  @HostListener('window:beforeunload', ['$event'])
  avisarSalida(event: BeforeUnloadEvent) {
    if (this.cargando) {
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

  get puedeCargarSnp(): boolean { return this.tienePermiso('cargar_snp'); }

  /** El cargue solo necesita el periodo y el permiso; el programa es solo un filtro de consulta. */
  get puedeIniciarCargue(): boolean {
    return this.puedeCargarSnp && !!this.firstFormGroup.get('validatorPeriodo')?.value && !this.cargando;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Selectores

  async cargarSelects() {
    await this.cargarPeriodos();
    await this.cargarFacultades();
    await this.cargarProyectosPregrado();
  }

  cargarFacultades() {
    return new Promise((resolve, reject) => {
      this.oikosService.get('dependencia_padre/FacultadesConProyectos?Activo:true&limit=0')
        .subscribe((res: any) => {
          this.facultades = res;
          resolve(res);
        },
          (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('admision.facultades_error'));
            reject([]);
          });
    });
  }

  cargarPeriodos() {
    return new Promise((resolve, reject) => {
      this.parametrosService.get('periodo?query=CodigoAbreviacion:PA&sortby=InicioVigencia,Id&order=desc,desc&limit=0')
        .subscribe((res: any) => {
          this.periodos = res.Data;
          resolve(res);
        },
          (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('admision.periodo_error'));
            reject([]);
          });
    });
  }

  cargarProyectosPregrado() {
    return new Promise((resolve, reject) => {
      this.projectService.get('proyecto_academico_institucion?query=Activo:true,NivelFormacionId:1&sortby=Id&order=asc&limit=0')
        .subscribe((res: any) => {
          this.proyectosPregrado = this.listaDeRegistros(res);
          this.nombreProyecto = new Map<number, string>(this.proyectosPregrado.map((p: any) => [Number(p.Id), String(p.Nombre)]));
          resolve(res);
        },
          (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('admision.facultades_error'));
            this.loading = false;
            reject([]);
          });
    });
  }

  onFacultadChange(event: any) {
    this.firstFormGroup.get('validatorProyecto')?.setValue('');
    this.proyectosCurriculares = (this.proyectosPregrado || []).filter((item: any) => item.FacultadId == event.value);
  }

  limpiarFiltroPrograma() {
    this.firstFormGroup.get('validatorFacultad')?.setValue('');
    this.firstFormGroup.get('validatorProyecto')?.setValue('');
    this.proyectosCurriculares = [];
  }

  // Este CRUD responde sin datos de tres maneras: null, lista vacía y [{}] (lista con un objeto vacío).
  // Se normaliza a una lista que solo contiene registros reales.
  private listaDeRegistros(res: any): any[] {
    return Array.isArray(res)
      ? res.filter((x: any) => x !== null && typeof x === 'object' && Object.keys(x).length > 0)
      : [];
  }

  private consultar(servicio: { get: (e: string) => any }, endpoint: string, mensajeError: string): Promise<any[]> {
    return new Promise((resolve, reject) => {
      servicio.get(endpoint).subscribe({
        next: (res: any) => resolve(this.listaDeRegistros(res)),
        error: () => {
          this.popUpManager.showErrorAlert(this.translate.instant(mensajeError));
          reject([]);
        },
      });
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Consulta: contadores del periodo y listado paginado

  private get periodoElegido(): number { return Number(this.firstFormGroup.get('validatorPeriodo')?.value); }
  private get programaElegido(): number | null {
    const v = this.firstFormGroup.get('validatorProyecto')?.value;
    return v ? Number(v) : null;
  }

  private consultaFichas(f: { periodo: number, programa: number | null }): string {
    return 'Activo:true,InscripcionId.PeriodoId:' + f.periodo + ',InscripcionId.Activo:true'
      + (f.programa !== null ? ',InscripcionId.ProgramaAcademicoId:' + f.programa : '');
  }

  private consultaDetalles(f: { periodo: number, programa: number | null }): string {
    return 'Activo:true,RequisitoProgramaAcademicoId.PeriodoId:' + f.periodo
      + ',RequisitoProgramaAcademicoId.RequisitoId.Id:' + CRITERIO_ICFES
      + (f.programa !== null ? ',RequisitoProgramaAcademicoId.ProgramaAcademicoId:' + f.programa : '');
  }

  async generarBusqueda(stepper?: MatStepper) {
    if (!this.firstFormGroup.get('validatorPeriodo')?.value) return;
    this.loading = true;
    try {
      await this.refrescarConsulta({ periodo: this.periodoElegido, programa: this.programaElegido }, true);
      stepper?.next();
    } catch (err) {
      // los servicios que fallan ya muestran su propio aviso; lo demás es un error inesperado
      if (!Array.isArray(err)) {
        this.popUpManager.showErrorAlert(this.translate.instant('cargue_snp.error_estado'));
      }
    } finally {
      this.loading = false;
    }
  }

  /**
   * Contadores por consultas que solo traen identificadores (unos bytes por fila): inscripciones con ficha ICFES y
   * evaluaciones ICFES activas del periodo (y programa), contando inscripciones distintas porque `detalle_evaluacion`
   * no tiene restricción de unicidad. Luego se pide solo la página mostrada.
   */
  private async refrescarConsulta(filtro: { periodo: number, programa: number | null }, primeraPagina: boolean) {
    const [fichas, detalles] = await Promise.all([
      this.consultar(this.inscripcionService, 'inscripcion_pregrado?limit=0&fields=Id&query=' + this.consultaFichas(filtro), 'admision.inscripciones_error'),
      this.consultar(this.evaluacionInscripcionService, 'detalle_evaluacion?limit=0&fields=InscripcionId&query=' + this.consultaDetalles(filtro), 'admision.detalle_evaluacion_error'),
    ]);
    this.cargados = new Set<number>(detalles.map((d: any) => Number(d.InscripcionId)));
    this.totalInscritos = fichas.length;
    this.inscritosCargados = Math.min(this.cargados.size, this.totalInscritos);
    this.inscritosPendientes = Math.max(this.totalInscritos - this.cargados.size, 0);
    this.filtroConsulta = filtro;
    this.consultado = true;
    if (primeraPagina) this.pageIndex = 0;
    if (primeraPagina) { this.modoBusqueda = false; this.terminoBusqueda = ''; }
    await this.cargarPagina();
  }

  async cambiarPagina(event: PageEvent) {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.loading = true;
    try {
      await this.cargarPagina();
    } catch {
      // el aviso ya se mostró
    } finally {
      this.loading = false;
    }
  }

  /** Pide solo la página que se muestra, y los nombres y documentos solo de esas personas (una petición para cada uno). */
  private async cargarPagina() {
    const filtro = this.filtroConsulta;
    if (!filtro) return;
    const pedido = ++this.pedidoPagina;
    const offset = this.pageIndex * this.pageSize;
    const fichas = await this.consultar(this.inscripcionService,
      'inscripcion_pregrado?limit=' + this.pageSize + '&offset=' + offset + '&sortby=Id&order=asc&query=' + this.consultaFichas(filtro),
      'admision.inscripciones_error');
    const filas = await this.construirFilas(fichas, offset);
    if (pedido !== this.pedidoPagina) return; // llegó una página más nueva
    this.filas = filas;
  }

  /** Teléfono principal: una consulta por página a info_complementaria_tercero (tipo TELEFONO), la más reciente de cada persona. */
  private async telefonosDe(personas: number[]): Promise<Map<number, string>> {
    const resultado = new Map<number, string>();
    if (personas.length === 0) return resultado;
    try {
      if (this.infoTelefonoId === undefined) {
        const tipos = await this.consultarSinAviso(this.tercerosService, 'info_complementaria?limit=1&fields=Id&query=Activo:true,CodigoAbreviacion:TELEFONO');
        this.infoTelefonoId = tipos.length > 0 ? Number(tipos[0].Id) : null;
      }
      if (this.infoTelefonoId === null) return resultado;
      const filas = await this.consultarSinAviso(this.tercerosService,
        'info_complementaria_tercero?limit=0&sortby=Id&order=desc&query=Activo:true,InfoComplementariaId.Id:' + this.infoTelefonoId
        + ',TerceroId.Id__in:' + personas.join('|'));
      for (const f of filas) {
        const id = Number(f.TerceroId?.Id ?? f.TerceroId);
        if (resultado.has(id)) continue; // ya está la más reciente
        try {
          const dato = typeof f.Dato === 'string' ? JSON.parse(f.Dato) : f.Dato;
          if (dato?.principal) resultado.set(id, String(dato.principal));
        } catch { /* dato ilegible: la persona queda sin teléfono */ }
      }
    } catch { /* el teléfono es un dato accesorio: si falla, la fila sale sin él */ }
    return resultado;
  }

  private consultarSinAviso(servicio: { get: (e: string) => any }, endpoint: string): Promise<any[]> {
    return new Promise((resolve, reject) => {
      servicio.get(endpoint).subscribe({
        next: (res: any) => resolve(this.listaDeRegistros(res)),
        error: (e: any) => reject(e),
      });
    });
  }

  /** Nombres, documentos y teléfonos solo de las personas de las fichas que se muestran: una petición de cada tipo. */
  private async construirFilas(fichas: any[], offset: number): Promise<any[]> {
    const personas = [...new Set<number>(fichas.map((f: any) => Number(f.InscripcionId?.PersonaId)).filter(n => !!n))];
    let terceros: any[] = [];
    let documentos: any[] = [];
    let telefonos = new Map<number, string>();
    let sinDatosTercero = false;
    if (personas.length > 0) {
      try {
        [terceros, documentos, telefonos] = await Promise.all([
          this.consultar(this.tercerosService, 'tercero?limit=0&query=Activo:true,Id__in:' + personas.join('|'), 'cargue_snp.error_terceros'),
          this.consultar(this.tercerosService, 'datos_identificacion?limit=0&query=Activo:true,TerceroId.Id__in:' + personas.join('|'), 'cargue_snp.error_terceros'),
          this.telefonosDe(personas),
        ]);
      } catch {
        sinDatosTercero = true; // la lista se muestra sin nombres; el aviso ya salió
      }
    }
    const nombrePorId = new Map<number, any>(terceros.map((t: any) => [Number(t.Id), t]));
    const documentosPorId = new Map<number, string[]>();
    for (const d of documentos) {
      const id = Number(d.TerceroId?.Id ?? d.TerceroId);
      if (!documentosPorId.has(id)) documentosPorId.set(id, []);
      documentosPorId.get(id)!.push(String(d.Numero));
    }
    return fichas.map((ficha: any, i: number) => {
      const insc = ficha.InscripcionId || {};
      const persona = Number(insc.PersonaId);
      const tercero = nombrePorId.get(persona);
      return {
        numeral: offset + i + 1,
        num_doc_icfes: ficha.NumeroIdentificacionIcfes,
        num_doc_actual: (documentosPorId.get(persona) || []).join(' / '),
        nombre_completo: tercero?.NombreCompleto ?? (sinDatosTercero ? '' : this.translate.instant('cargue_snp.sin_datos_tercero')),
        correo: tercero?.UsuarioWSO2 ?? '',
        telefono: telefonos.get(persona) ?? '',
        cod_proyecto: this.nombreProyecto.get(Number(insc.ProgramaAcademicoId)) ?? insc.ProgramaAcademicoId,
        snp: ficha.CodigoIcfes,
        estado_carga: this.cargados.has(Number(insc.Id)),
      };
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Búsqueda de una persona por documento o SNP (resuelta en el servidor, dentro del periodo y programa consultados)

  /**
   * Busca por (a) código SNP (parcial, sin distinguir mayúsculas), (b) documento con que se presentó el examen, que guarda
   * la ficha, y (c) documento en terceros, activo o no, y de ahí las inscripciones de esa persona. Une los resultados.
   */
  async buscar() {
    const filtro = this.filtroConsulta;
    const termino = this.terminoBusqueda.trim();
    if (!filtro || termino.length < MIN_CARACTERES_BUSQUEDA) return;
    const pedido = ++this.pedidoPagina;
    this.loading = true;
    try {
      const base = 'inscripcion_pregrado?limit=' + MAX_RESULTADOS_BUSQUEDA + '&sortby=Id&order=asc&query=' + this.consultaFichas(filtro);
      const consultas: Promise<any[]>[] = [
        this.consultar(this.inscripcionService, base + ',CodigoIcfes__icontains:' + encodeURIComponent(termino), 'admision.inscripciones_error'),
      ];
      if (/^\d{1,15}$/.test(termino)) {
        consultas.push(this.consultar(this.inscripcionService, base + ',NumeroIdentificacionIcfes:' + termino, 'admision.inscripciones_error'));
        consultas.push((async () => {
          const docs = await this.consultar(this.tercerosService, 'datos_identificacion?limit=' + MAX_PERSONAS_POR_DOCUMENTO + '&fields=TerceroId&query=Numero:' + termino, 'cargue_snp.error_terceros');
          const personas = [...new Set<number>(docs.map((d: any) => Number(d.TerceroId?.Id ?? d.TerceroId)).filter(n => !!n))].slice(0, MAX_PERSONAS_POR_DOCUMENTO);
          const porPersona = await Promise.all(personas.map(id =>
            this.consultar(this.inscripcionService, base + ',InscripcionId.PersonaId:' + id, 'admision.inscripciones_error')));
          return porPersona.flat();
        })());
      }
      const unidas = new Map<number, any>();
      for (const lista of await Promise.all(consultas)) for (const f of lista) unidas.set(Number(f.Id), f);
      const fichas = [...unidas.values()].sort((a, b) => Number(a.Id) - Number(b.Id)).slice(0, MAX_RESULTADOS_BUSQUEDA);
      const filas = await this.construirFilas(fichas, 0);
      if (pedido !== this.pedidoPagina) return;
      this.filas = filas;
      this.modoBusqueda = true;
      this.resultadosBusqueda = filas.length;
    } catch {
      // el aviso ya se mostró
    } finally {
      this.loading = false;
    }
  }

  async limpiarBusqueda() {
    this.terminoBusqueda = '';
    if (!this.modoBusqueda) return;
    this.modoBusqueda = false;
    this.loading = true;
    try {
      await this.cargarPagina();
    } catch { /* el aviso ya se mostró */ } finally {
      this.loading = false;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Cargue del archivo

  manejarEntradaArchivos() {
    if (!this.puedeIniciarCargue) return;
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.txt,.csv';
    fileInput.onchange = (event: any) => {
      const file = event.target.files[0];
      if (file) {
        this.iniciarCargue(file);
      }
    };
    fileInput.click();
  }

  async iniciarCargue(file: File) {
    if (!this.puedeIniciarCargue) return;
    let contenido: string;
    try {
      contenido = await file.text();
    } catch {
      this.popUpManager.showErrorAlert(this.translate.instant('cargue_snp.error_estado'));
      return;
    }
    const archivo = leerArchivo(contenido);
    if (archivo.filas.length === 0) {
      this.popUpManager.showAlert(
        this.translate.instant('admision.titulo_inscripcion_no_encontrada'),
        this.translate.instant('admision.archivo_sin_lineas')
      );
      return;
    }
    const periodo = this.periodoElegido;
    const bloques = agruparEnBloques(archivo.filas, archivo.encabezado, TAMANO_BLOQUE);

    this.cargando = true;
    this.cancelarSolicitado = false;
    this.resultado = null;
    this.progreso = { bloque: 0, totalBloques: bloques.length, filasProcesadas: 0, filasTotales: archivo.filas.length };
    this.popupAbierto = true;
    try {
      this.resultado = await ejecutarCargue(
        bloques,
        archivo.encabezado,
        (filas, encabezado) => this.enviarBloque(periodo, filas, encabezado),
        {
          cancelado: () => this.cancelarSolicitado,
          alAvanzar: p => { this.progreso = p; },
        },
      );
    } catch {
      this.popUpManager.showErrorAlert(this.translate.instant('cargue_snp.error_estado'));
      this.popupAbierto = false;
    } finally {
      this.cargando = false;
      this.cancelarSolicitado = false;
    }
    // Los contadores y la página reflejan lo que se alcanzó a guardar.
    if (this.consultado && this.filtroConsulta) {
      try {
        await this.refrescarConsulta(this.filtroConsulta, false);
      } catch { /* el aviso ya se mostró */ }
    }
  }

  /** Cancelar: termina el bloque en curso, no envía más y muestra el reporte parcial. */
  cancelarCargue() {
    if (this.cargando) this.cancelarSolicitado = true;
  }

  cerrarPopup() {
    if (!this.cargando) {
      this.popupAbierto = false;
      this.resultado = null;
    }
  }

  private enviarBloque(periodo: number, filas: FilaArchivo[], encabezado: string[] | null): Promise<RespuestaBloque> {
    const body: any = { PeriodoId: periodo, Filas: filas };
    if (encabezado) body.Encabezado = encabezado;
    return new Promise((resolve, reject) => {
      this.admisionesMid.post('admision/cargue-snp', body).subscribe({
        next: (res: any) => {
          if (res?.Success && res.Data && typeof res.Data === 'object') {
            resolve(res.Data as RespuestaBloque);
          } else {
            reject({ estado: 200, mensaje: res?.Message || this.translate.instant('cargue_snp.respuesta_invalida') } as ErrorEnvio);
          }
        },
        error: (e: any) => {
          const mensaje = typeof e?.error?.Message === 'string' ? e.error.Message : '';
          reject({ estado: Number(e?.status ?? 0), mensaje } as ErrorEnvio);
        },
      });
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Reporte

  get porcentaje(): number {
    const p = this.progreso;
    return p && p.filasTotales > 0 ? Math.floor((p.filasProcesadas / p.filasTotales) * 100) : 0;
  }

  etiquetaCategoria(categoria: string): string {
    return this.translate.instant('cargue_snp.cat.' + categoria);
  }

  conteo(categoria: string): number {
    return this.resultado?.conteos[categoria] ?? 0;
  }

  get categoriasConResultado(): string[] {
    return CATEGORIAS.filter(c => this.conteo(c) > 0);
  }

  get detalleEnPantalla() {
    return (this.resultado?.detalle ?? []).slice(0, MAX_DETALLE_EN_PANTALLA);
  }

  get motivoDetencion(): string {
    const r = this.resultado;
    if (!r || r.estado !== 'detenido') return '';
    return r.motivo === 'sin_avance' ? this.translate.instant('cargue_snp.motivo_sin_avance') : (r.motivo || '');
  }

  descargarReporte() {
    const r = this.resultado;
    if (!r) return;
    const encabezados = ['linea', 'snp', 'documento', 'categoria', 'programa', 'inscripcion', 'motivo', 'documentos_persona', 'nota']
      .map(c => this.translate.instant('cargue_snp.csv.' + c));
    const csv = detalleACsv(r.detalle, c => this.etiquetaCategoria(c), encabezados);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'reporte-cargue-snp-periodo-' + this.periodoElegido + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
