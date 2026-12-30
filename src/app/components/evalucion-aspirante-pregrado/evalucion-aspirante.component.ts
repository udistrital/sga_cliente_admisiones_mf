import { Router } from '@angular/router';
import { Component, ViewChild, inject } from '@angular/core';
import { finalize } from 'rxjs';
import { FiltrosProgramaService, nivelPrograma } from 'src/app/services/filtros-programa.service';
import { AccesoConfiguracionAdmisionService, PERMISOS_CONFIGURACION } from 'src/app/services/acceso-configuracion-admision.service';
import { TranslateService } from '@ngx-translate/core';
import { FormControl, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatPaginator } from '@angular/material/paginator';
import { MatTableDataSource } from '@angular/material/table';
import { PopUpManager } from 'src/app/managers/popUpManager';
import { InscripcionService } from 'src/app/services/inscripcion.service';
import { ParametrosService } from '../../services/parametros.service';
import { SgaAdmisionesMid } from '../../services/sga_admisiones_mid.service';
import { ProyectoAcademicoService } from '../../services/proyecto_academico.service';
import { EvaluacionInscripcionService } from 'src/app/services/evaluacion_inscripcion.service';
import { OikosService } from 'src/app/services/oikos.service';
import { MatSort } from '@angular/material/sort';
import { TerceroMidService } from 'src/app/services/sga_tercero_mid.service';
import { cifrasDe, cuerpoAplicar, cuerpoVistaPrevia, gruposDe, leerResultado, puedeAplicar, ResultadoPuntajeMinimo } from './puntaje-minimo.util';
import { criteriosCalificables } from './listado-pregrado.util';





@Component({
    selector: 'udistrital-evalucion-aspirante',
    templateUrl: './evalucion-aspirante.component.html',
    styleUrls: ['./evalucion-aspirante.component.scss'],
    standalone: false
})


export class EvalucionAspirantePregradoComponent {
  private readonly filtrosPrograma = inject(FiltrosProgramaService);
  readonly acceso = inject(AccesoConfiguracionAdmisionService).crear(PERMISOS_CONFIGURACION.evaluacionPregrado);
  get puedeConsultar(): boolean { return this.acceso.permite('ver_evaluacion_aspirantes_pregrado'); }
  get puedeDescargar(): boolean { return this.puedeConsultar && this.acceso.permite('ver_reporte_evaluacion_pregrado'); }
  get puedeRevisarDocumentos(): boolean { return this.puedeConsultar && this.acceso.permite('ver_documentos_evaluacion_pregrado'); }
  get periodoId(): number { return Number(this.periodo?.Id ?? this.periodo) || 0; }
  descargando = false;
  actualizandoPuntaje = false;
  private vista: ResultadoPuntajeMinimo | null = null;
  cifras: ReturnType<typeof cifrasDe> = [];
  grupos: ReturnType<typeof gruposDe> = [];
  get vistaPuntaje(): ResultadoPuntajeMinimo | null { return this.vista; }
  set vistaPuntaje(vista: ResultadoPuntajeMinimo | null) {
    this.vista = vista;
    this.cifras = vista && !vista.Motivos?.length ? cifrasDe(vista) : [];
    this.grupos = vista && !vista.Motivos?.length ? gruposDe(vista) : [];
  }
  /** El periodo elegido en el desplegable, para nombrarlo en los avisos. */
  get nombrePeriodo(): string {
    return this.periodos.find((p: any) => Number(p.Id) === this.periodoId)?.Nombre ?? '';
  }
  get nombrePrograma(): string {
    return this.proyectosPregrado?.find(p => Number(p.Id) === Number(this.selectedcurricular))?.Nombre ?? '';
  }
  get puedeAplicarPuntaje(): boolean { return this.puedeFiltrar && puedeAplicar(this.vistaPuntaje); }
  get puedeEvaluar(): boolean { return this.puedeConsultar && this.acceso.permite('guardar_evaluacion_aspirantes_pregrado'); }
  get puedeFiltrar(): boolean { return this.puedeConsultar && this.acceso.permite('filtrar_aspirantes_puntaje_minimo'); }
  @ViewChild('paginator1') paginator1!: MatPaginator;
  @ViewChild(MatSort) sort1!: MatSort;
  @ViewChild('paginator2') paginator2!: MatPaginator;
  @ViewChild(MatSort) sort2!: MatSort;
  @ViewChild('paginator3') paginator3!: MatPaginator;
  @ViewChild(MatSort) sort3!: MatSort;

  criterios: any;
  notas: boolean = false;
  periodo!: any;
  loading!: boolean;
  facultades!: any[];
  periodos: any = [];
  nivel_load: any = [];
  criterio_selected: any;
  selectCriterio!: any[];
  selectednivel: undefined;
  btnCalculo: boolean = true;
  selectedcurricular!: number;
  requisitosActuales: any = [];
  proyectosCurriculares!: any[];
  viewVariables: boolean = false;
  viewVariablesPuntajeMinimo: boolean = false;
  selectcriterio: boolean = true;
  proyectosPregrado!: any[];

  viewSubcriterios: boolean = false;
  viewTablePuntaje: boolean = false;
  viewCurriculares: boolean = false;

  datasourceFacultades !: MatTableDataSource<any>;
  datasourceCurriculares !: MatTableDataSource<any>;
  datasourcePuntajeAspirantes!: MatTableDataSource<any[]>;

  nivelControl = new FormControl('', [Validators.required]);
  periodoControl = new FormControl('', [Validators.required]);
  criterioControl = new FormControl('', [Validators.required]);

  columnsCurriculares = ['curricular', 'estado', 'accion'];
  columnsFacultades = ['facultad', 'estado', '%', 'accion'];
  columnspuntajeaspirantes: string[] = ['Credencial', 'Nombre'];

  constructor(
    private router: Router,
    private popUpManager: PopUpManager,
    private translate: TranslateService,
    private sgaMidAdmisiones: SgaAdmisionesMid,
    private parametrosService: ParametrosService,
    private projectService: ProyectoAcademicoService,
    private InscripcionService: InscripcionService,
    private EvalaucionInscripcionServices: EvaluacionInscripcionService,
    private terceroMidService: TerceroMidService
  ) { }

  async ngOnInit() {
    this.loading = true;
    try {
      await this.cargarProyectosPregrado();
      await this.cargarFacultades();
    } catch (error) {
      this.popUpManager.showErrorAlert(this.translate.instant('admision.facultades_error'));
    } finally {
      this.loading = false;
    }
  }

  cargarFacultades() {
    return new Promise((resolve, reject) => {
      this.sgaMidAdmisiones.get('admision/facultad/inscritos')
        .subscribe((res: any) => {
          const datos = res?.Data ?? res?.data;
          if (res?.Success === false || (res?.Status != null && Number(res.Status) !== 200) || !Array.isArray(datos)) {
            reject(new Error('Respuesta inválida al consultar facultades'));
            return;
          }
            const permitidos = new Set((this.proyectosPregrado || []).map(p => Number(p.Id)));
            this.facultades = datos.map((facultad: any) => ({
              ...facultad,
              ProyectosAcademicos: (Array.isArray(facultad.ProyectosAcademicos) ? facultad.ProyectosAcademicos : []).filter((p: any) => permitidos.has(Number(p.ProyectoAcademicoId))),
            })).filter((facultad: any) => facultad.ProyectosAcademicos.length > 0);
            this.datasourceFacultades = new MatTableDataSource<any>(this.facultades);
            this.datasourceFacultades.paginator = this.paginator1;
            this.datasourceFacultades.sort = this.sort1;
          if (this.facultades.length === 0) {
            this.popUpManager.showAlert(this.translate.instant('GLOBAL.info'), this.translate.instant('admision.facultades_no_data'));
          }
          resolve(res)
        },
          (error: any) => {
            reject(error);
          });
    });
  }

  async cargarProyectosPregrado() {
    const { programas } = await this.filtrosPrograma.cargar();
    this.proyectosPregrado = programas.filter(p => Number(nivelPrograma(p)?.Id) === 1);
  }

  private proyectoPermitido(id: number): boolean {
    return this.proyectosPregrado?.some(p => Number(p.Id) === Number(id)) === true;
  }

  cargarProyectosCurriculares(data: any) {
    if (!this.acceso.validar('ver_evaluacion_aspirantes_pregrado') || this.loading || this.actualizandoPuntaje) return;
    this.loading = true;
    this.viewCurriculares = false;
    this.viewVariables = false;
    this.viewSubcriterios = false;
    const proyectoAcademicoIds = new Set(data.ProyectosAcademicos.map((item: any) => item.ProyectoAcademicoId));
    // Estos son los proyectos de la facultad
    const proyectosFiltrados = this.proyectosPregrado.filter(item => proyectoAcademicoIds.has(item.Id));
    if (proyectosFiltrados) {
      this.proyectosCurriculares = proyectosFiltrados;
      this.datasourceCurriculares = new MatTableDataSource<any>(this.proyectosCurriculares);
      this.datasourceCurriculares.paginator = this.paginator2;
      this.datasourceCurriculares.sort = this.sort2;
    }
    this.viewCurriculares = true;
    this.loading = false;
  }

  cargarPeriodo() {
    return new Promise((resolve, reject) => {
      this.parametrosService.get('periodo?query=CodigoAbreviacion:PA&sortby=InicioVigencia,Id&order=desc,desc&limit=0')
        .subscribe((res: any) => {
          const r = <any>res;
          if (res !== null && r.Status === '200') {
            this.periodo = res.Data.find((p: any) => p.Activo);
            window.localStorage.setItem('IdPeriodo', String(this.periodo['Id']));
            resolve(this.periodo);
            const periodos = <any[]>res['Data'];
            periodos.forEach((element: any) => {
              this.periodos.push(element);
            });

          }
        },
          (error: HttpErrorResponse) => {
            this.loading = false;
            reject(error);
          });
    });
  }

  loadLevel() {
    return new Promise((resolve, reject) => {
      this.projectService.get('nivel_formacion?limit=0')
        .subscribe((response: any) => {
          if (response !== null || response !== undefined) {
            this.nivel_load = <any>response;
            resolve(response);
          }
        },
          (error: HttpErrorResponse) => {
            console.error(error);
            this.loading = false;
            this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
            reject(error);
          });
    });
  }

  async filtrarAspirantesPuntajeMinimo(id: number) {
    if (!this.acceso.validar('ver_evaluacion_aspirantes_pregrado') || !this.acceso.validar('filtrar_aspirantes_puntaje_minimo')
      || this.loading || this.actualizandoPuntaje || !this.proyectoPermitido(id)) return;
    this.loading = true;
    this.selectedcurricular = id;
    this.vistaPuntaje = null;
    await this.cargarPeriodo();
    this.periodo = this.periodoId; // el desplegable maneja Id: así se ve cuál periodo está elegido
    this.viewVariablesPuntajeMinimo = true;
    this.loading = false;
  }

  async realizarBusquedaPuntajeMinimo() {
    if (!this.puedeFiltrar || !this.periodoId || !this.selectedcurricular || this.actualizandoPuntaje) return;
    this.vistaPuntaje = null;
    await this.enviarPuntajeMinimo(cuerpoVistaPrevia(this.selectedcurricular, this.periodoId));
  }

  async aplicarPuntajeMinimo() {
    if (!this.puedeAplicarPuntaje || this.actualizandoPuntaje) return;
    await this.enviarPuntajeMinimo(cuerpoAplicar(this.selectedcurricular!, this.periodoId, this.vistaPuntaje!));
  }

  cerrarPuntajeMinimo() {
    this.vistaPuntaje = null;
    this.viewVariablesPuntajeMinimo = false;
  }

  private enviarPuntajeMinimo(body: { proyecto: string, periodo: string }): Promise<void> {
    if (!this.acceso.validar('ver_evaluacion_aspirantes_pregrado') || !this.acceso.validar('filtrar_aspirantes_puntaje_minimo')
      || !this.proyectoPermitido(this.selectedcurricular!)) return Promise.resolve();
    this.actualizandoPuntaje = true;
    const fallo = (error: any) => {
      this.vistaPuntaje = null;
      this.popUpManager.showErrorAlert(this.translate.instant('admision.error_actualizar_aspirantes'));
      console.error(error);
    };
    return new Promise(resolve => {
      this.sgaMidAdmisiones.put('admision/puntaje-minimo', body)
        .pipe(finalize(() => { this.actualizandoPuntaje = false; resolve(); }))
        .subscribe((res: any) => {
          // si entretanto se cambió de programa o de periodo, la respuesta ya no corresponde a lo que se ve
          if (!this.puedeFiltrar || Number(body.proyecto) !== this.selectedcurricular || Number(body.periodo) !== this.periodoId) return;
          const resultado = leerResultado(res);
          if (resultado) { this.vistaPuntaje = resultado; } else { fallo(res); }
        }, fallo);
    });
  }

  async consultarproyecto(Id: number) {
    if (!this.acceso.validar('ver_evaluacion_aspirantes_pregrado') || this.loading || this.actualizandoPuntaje || !this.proyectoPermitido(Id)) return;
    this.loading = true;
    this.viewVariables = false;
    this.viewSubcriterios = false;
    window.sessionStorage.setItem('IdProyecto', String(Id));
    window.localStorage.setItem('IdProyecto', String(Id));
    this.viewVariables = true;
    this.selectedcurricular = Id
    await this.cargarPeriodo();
    await this.loadLevel();
    this.loading = false;
  }

  async loadCriterios() {
    if (!this.puedeConsultar || !this.periodoId || !this.proyectoPermitido(this.selectedcurricular)) return;
    this.loading = true;
    const requisito: any = await this.recuperarRequisitoProgramaAcademico(this.selectedcurricular, this.periodoId);
    if (!this.puedeConsultar) { this.loading = false; return; }
    this.requisitosActuales = criteriosCalificables(requisito);

    this.selectcriterio = false;
    this.criterio_selected = [];
    this.selectCriterio = [];

    for (const element of this.requisitosActuales) {
      this.selectCriterio.push(element.RequisitoId);
    }
    this.loading = false;
  }

  recuperarRequisitoProgramaAcademico(programaId: any, periodoId: any) {
    return new Promise((resolve, reject) => {
      this.EvalaucionInscripcionServices.get('requisito_programa_academico?query=Activo:true,ProgramaAcademicoId:' + programaId + ',PeriodoId:' + periodoId + '&sortby=Id&order=asc&limit=0')
        .subscribe((res: any) => {
          if (res !== null || res !== undefined && res.status == 200) {
            resolve(res);
          } else {
            this.loading = false;
            reject(false);
          }
        },
          (error: HttpErrorResponse) => {
            console.error(error);
            this.loading = false;
            this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
            reject(error);
          });
    });
  }

  async realizarBusqueda() {
    if (!this.acceso.validar('ver_evaluacion_aspirantes_pregrado') || this.loading || !this.periodoId || !this.proyectoPermitido(this.selectedcurricular)) return;
    try {
    this.loading = true;
    this.viewSubcriterios = false;
    let inscritosData: any[] = [];
    const respuestaInscripciones: any = await this.recuperarInscripciones(this.selectedcurricular, this.periodoId);
    // el CRUD responde sin datos como null, [] o [{}]: solo cuentan los registros reales
    const inscripciones: any[] = Array.isArray(respuestaInscripciones) ? respuestaInscripciones.filter((i: any) => i && i.Id !== undefined) : [];
    const sinResolver: any[] = [];
    for (const inscripcion of inscripciones) {
      if (!this.puedeConsultar) return;
      const persona: any = await this.consultarTercero(inscripcion.PersonaId);
      // Un aspirante cuyo tercero no se puede resolver NO se descarta: se muestra sin nombre y se avisa al final.
      if (!persona || Array.isArray(persona)) {
        sinResolver.push(inscripcion.PersonaId);
      }

      const dataInscrito: any = {
        "Credencial": 123,
        "Nombre": persona?.NombreCompleto ?? this.translate.instant('evaluacionPregrado.sin_datos_tercero'),
        "InscripcionId": inscripcion.Id
      }
      inscritosData.push(dataInscrito);
    }
    if (!this.puedeConsultar) return;
    inscritosData = this.agregarColumnasCriterios(inscritosData)
    await this.agregarNotasCriterios(inscritosData);
    if (!this.puedeConsultar) return;
    this.datasourcePuntajeAspirantes = new MatTableDataSource(inscritosData);
    this.datasourcePuntajeAspirantes.paginator = this.paginator3;
    this.datasourcePuntajeAspirantes.sort = this.sort3;
    this.viewSubcriterios = true;
    this.loading = false;
    if (sinResolver.length > 0) {
      this.popUpManager.showAlert(
        this.translate.instant('evaluacionPregrado.sin_datos_tercero_titulo'),
        this.translate.instant('evaluacionPregrado.sin_datos_tercero_aviso', { n: sinResolver.length, personas: sinResolver.join(', ') })
      );
    }
    } catch (error) {
      console.error('Error al consultar aspirantes de pregrado', error);
    } finally {
      this.loading = false;
    }
  }

  agregarColumnasCriterios(data: any) {
    this.columnspuntajeaspirantes = ['Credencial', 'Nombre'];
    this.requisitosActuales.forEach((element: any) => {
      this.columnspuntajeaspirantes.push(element.RequisitoId.Nombre);
    });
    for (const item of data) {
      for (const requisito of this.requisitosActuales) {
        item[requisito.RequisitoId.Nombre] = "";
      }
    }
    return data;
  }

  // Rellena cada columna de criterio con la NotaRequisito de la evaluación activa de esa inscripción.
  // Una consulta por criterio (no por aspirante); sin evaluación la celda queda vacía y muestra el botón de evaluar.
  async agregarNotasCriterios(data: any[]) {
    for (const requisito of this.requisitosActuales) {
      let evaluaciones: any[] = [];
      try {
        const res: any = await this.recuperarEvaluacionesActivas(requisito.Id);
        evaluaciones = Array.isArray(res) ? res : [];
      } catch {
        continue;
      }
      const notaPorInscripcion = new Map<string, any>();
      // la lista llega ordenada de la más reciente a la más antigua: se conserva la primera de cada inscripción
      for (const evaluacion of evaluaciones) {
        if (evaluacion?.InscripcionId === undefined || evaluacion?.InscripcionId === null || evaluacion.NotaRequisito === undefined) continue;
        const clave = String(evaluacion.InscripcionId?.Id ?? evaluacion.InscripcionId);
        if (!notaPorInscripcion.has(clave)) notaPorInscripcion.set(clave, evaluacion.NotaRequisito);
      }
      for (const item of data) {
        const nota = notaPorInscripcion.get(String(item.InscripcionId));
        if (nota !== undefined && nota !== null && !isNaN(Number(nota))) {
          item[requisito.RequisitoId.Nombre] = String(Math.round(Number(nota) * 100) / 100);
        }
      }
    }
  }

  recuperarEvaluacionesActivas(requisitoProgramaAcademicoId: any) {
    return new Promise((resolve, reject) => {
      this.EvalaucionInscripcionServices.get('detalle_evaluacion?query=Activo:true,RequisitoProgramaAcademicoId.Id:' + requisitoProgramaAcademicoId + '&sortby=Id&order=desc&limit=0')
        .subscribe({
          next: (res: any) => resolve(res),
          error: (error: any) => {
            // el CRUD puede responder sin cuerpo cuando no hay evaluaciones: se trata como lista vacía
            if (error == undefined) { resolve([]); return; }
            console.error(error);
            reject(error);
          },
        });
    });
  }

  //TODO: AÑADIR ESTADO DE INSCRIPCIÓN A ESTA PETICIÓN PARA QUE SE MUESTREN LOS INSCRITOS
  recuperarInscripciones(programaId: any, periodoId: any) {
    return new Promise((resolve, reject) => {
      this.InscripcionService.get(`inscripcion?query=Activo:true,ProgramaAcademicoId:${programaId},PeriodoId:${periodoId}&sortby=Id&order=asc&limit=0`)
        .subscribe((res: any) => {
          resolve(res)
        },
          (error: any) => {
            this.loading = false;
            this.popUpManager.showErrorAlert(this.translate.instant('admision.inscripciones_error'));
            console.error(error);
            reject([]);
          });
    });
  }

  // terceros_mid devuelve la persona dentro de Data; ante un fallo devuelve [] y quien llama lo cuenta
  async consultarTercero(personaId: any): Promise<any | []> {
    try {
      const response: any = await this.terceroMidService.get('personas/' + personaId).toPromise();
      return response?.Data ?? [];
    } catch (error) {
      console.error(error);
      return [];
    }
  }

  ModuleEvaluarDoucimentos() {
    if (!this.acceso.validar('ver_evaluacion_aspirantes_pregrado') || !this.acceso.validar('ver_documentos_evaluacion_pregrado')
      || !this.periodoId || !this.selectedcurricular) return;
    if (!this.proyectoPermitido(this.selectedcurricular)) return;
    window.localStorage.setItem('IdPeriodoSelected', String(this.periodoId));
    window.localStorage.setItem('IdProyecto', String(this.selectedcurricular));
    window.localStorage.setItem('Nivel', "1");
    this.router.navigate(['evaluacion-documentos-inscritos']);
  }

  ModuloevaluarAspirante(data: any) {
    if (!this.acceso.validar('ver_evaluacion_aspirantes_pregrado') || !this.acceso.validar('guardar_evaluacion_aspirantes_pregrado')
      || !this.periodoId || !this.selectedcurricular) return;
    if (!this.proyectoPermitido(this.selectedcurricular)) return;
    const criterio: any = this.requisitosActuales.find((item: any) => item.RequisitoId.Nombre === data)
    if (!criterio?.RequisitoId?.Id) return;
    //console.log(data, this.requisitosActuales, criterio);
    window.sessionStorage.setItem('tipo_criterio', criterio.RequisitoId.Id.toString());
    // la pantalla de evaluar abre con este criterio elegido
    window.sessionStorage.setItem('criterio_inicial', criterio.RequisitoId.Id.toString());
    window.localStorage.setItem('IdPeriodoSelected', String(this.periodoId));
    window.localStorage.setItem('IdProyecto', String(this.selectedcurricular));
    window.localStorage.setItem('Nivel', "1");
    this.router.navigate(['/evaluacion-aspirantes-pregrado/evaluar']);

  }

  applyFilterFacultades(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.datasourceFacultades.filter = filterValue.trim().toLowerCase();

    if (this.datasourceFacultades.paginator) {
      this.datasourceFacultades.paginator.firstPage();
    }
  }

  applyFilterCurriculares(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.datasourceCurriculares.filter = filterValue.trim().toLowerCase();

    if (this.datasourceCurriculares.paginator) {
      this.datasourceCurriculares.paginator.firstPage();
    }
  }

  applyFilterPuntaje(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.datasourcePuntajeAspirantes.filter = filterValue.trim().toLowerCase();

    if (this.datasourcePuntajeAspirantes.paginator) {
      this.datasourcePuntajeAspirantes.paginator.firstPage();
    }
  }

  descargarExcel() {
    if (!this.acceso.validar('ver_evaluacion_aspirantes_pregrado') || !this.acceso.validar('ver_reporte_evaluacion_pregrado')
      || this.descargando || this.loading || !this.periodoId || !this.selectedcurricular) return;
    if (!this.proyectoPermitido(this.selectedcurricular)) return;
    this.descargando = true;
    this.sgaMidAdmisiones.get('reporte/inscripcion-evaluacion/id_periodo/id_proyecto?id_periodo=' + this.periodoId + '&id_proyedcto=' + this.selectedcurricular)
      .pipe(finalize(() => { this.descargando = false; }))
      .subscribe((response: any) => {
        if (!this.puedeDescargar) return;
        // el MID responde Data, con mayúscula
        if (response?.Data?.Excel) {
          this.loading = true;
          const base64Excel = response.Data.Excel;
          const binaryString = atob(base64Excel);

          // Paso 2: Crear un array de bytes
          const len = binaryString.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }

          // Paso 3: Crear un Blob a partir de los datos decodificados
          const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

          // Paso 4: Crear un enlace de descarga
          const link = document.createElement('a');
          link.href = window.URL.createObjectURL(blob);
          link.download = 'ListadoEvaluacion.xlsx';
          // Paso 5: Hacer clic en el enlace de descarga programáticamente
          link.click();
          this.loading = false;
        } else {
          this.popUpManager.showErrorAlert(this.translate.instant('evaluacionPregrado.error_descarga'));
          this.loading = false;
        }
      },
      (error: any) => {
        this.popUpManager.showErrorAlert(this.translate.instant('evaluacionPregrado.error_descarga'));
        console.error(error);
        this.loading = false;
      });
  }

}
