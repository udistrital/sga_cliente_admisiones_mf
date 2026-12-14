import { Component, ViewChild } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatTableDataSource } from '@angular/material/table';
import { LangChangeEvent, TranslateService } from '@ngx-translate/core';
import { OikosService } from 'src/app/services/oikos.service';
import { ParametrosService } from 'src/app/services/parametros.service';
import { PopUpManager } from 'src/app/managers/popUpManager';
import { MatStepper } from '@angular/material/stepper';
import { InscripcionService } from 'src/app/services/inscripcion.service';
import { EvaluacionInscripcionService } from 'src/app/services/evaluacion_inscripcion.service';
import { MatSort } from '@angular/material/sort';
import { MatPaginator } from '@angular/material/paginator';
import { ProyectoAcademicoService } from 'src/app/services/proyecto_academico.service';
import { TerceroMidService } from 'src/app/services/sga_tercero_mid.service';
import { SgaAdmisionesMid } from 'src/app/services/sga_admisiones_mid.service';
import { getRolesUsuario } from 'src/utils/auth.util';
import { PermisosUtils } from 'src/utils/role-permissions';


@Component({
    selector: 'ngx-cargue-snp',
    templateUrl: './cargue-snp.component.html',
    styleUrls: ['./cargue-snp.component.scss'],
    standalone: false
})
export class CargueSnpComponent {
  @ViewChild(MatPaginator) paginator!: MatPaginator;
  @ViewChild(MatSort) sort!: MatSort;

  formulario: boolean = false;
  dataSource = new MatTableDataSource<any>();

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

  firstFormGroup = this._formBuilder.group({
    validatorProyecto: ['', Validators.required],
    validatorPeriodo: ['', Validators.required],
    validatorFacultad: ['', Validators.required],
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

  proyectosCurriculares!: any[];
  periodos!: any[];
  facultades!: any[];
  proyectosPregrado!: any[];

  inscripciones: any = [];
  inscritosData: any[] = [];
  requisitoPrograma: any;
  detallesEvaluacion: any;

  totalInscritos: any = 0;
  inscritosPendientes: any = 0;
  inscritosCargados: any = 0;

  loading: boolean = false;
  progreso: { hechos: number, total: number } | null = null;

  // Columnas del archivo SNP (por posición) y la abreviación del subcriterio ICFES que contiene cada una.
  // El cruce con el catálogo se hace por abreviación, nunca por posición.
  readonly columnasAreas: { col: number, abreviacion: string }[] = [
    { col: 11, abreviacion: 'PLC' },
    { col: 12, abreviacion: 'PMA' },
    { col: 13, abreviacion: 'PSC' },
    { col: 14, abreviacion: 'PCN' },
    { col: 15, abreviacion: 'PIN' },
  ];
  // Aspirantes por petición al MID: ~0,3 s por aspirante en pruebas locales, así ~25 filas son unos 8 s por
  // petición (lejos de un tiempo de espera del gateway) y 150 filas dan 6 avances visibles.
  readonly tamanoLote = 25;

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
    private terceroMidService: TerceroMidService,
    private admisionesMid: SgaAdmisionesMid,
    private permisosUtils: PermisosUtils,
  ) {
    this.translate.onLangChange.subscribe((event: LangChangeEvent) => {
    });
  }

  async ngOnInit() {
    this.cargarPermisos();
    this.loading = true;
    await this.cargarSelects();
    this.loading = false;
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
          this.proyectosPregrado = res;
          resolve(res);
        },
          (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('admision.facultades_error'));
            this.loading = false;
            console.error(error);
            reject([]);
          });
    });
  }

  onFacultadChange(event: any) {
    this.loading = true;
    const programas = this.proyectosPregrado.filter((item: any) => item.FacultadId == event.value);
    this.proyectosCurriculares = programas;
    this.loading = false;
  }

  // Este CRUD responde sin datos de tres maneras: null, lista vacía y [{}] (lista con un objeto vacío).
  // Se normaliza a una lista que solo contiene registros reales.
  private listaDeRegistros(res: any): any[] {
    return Array.isArray(res)
      ? res.filter((x: any) => x !== null && typeof x === 'object' && Object.keys(x).length > 0)
      : [];
  }

  async generarBusqueda(stepper: MatStepper) {
    this.loading = true;
    const proyecto = this.firstFormGroup.get('validatorProyecto')?.value;
    const periodo = this.firstFormGroup.get('validatorPeriodo')?.value;

    this.inscripciones = [];
    this.detallesEvaluacion = [];
    this.inscritosData = [];
    this.requisitoPrograma = null;
    this.inscritosCargados = 0;
    this.inscritosPendientes = 0;
    this.totalInscritos = 0;

    try {
    this.inscripciones = this.listaDeRegistros(await this.buscarInscripciones(proyecto, periodo));
    const requisitoPrograma: any[] = this.listaDeRegistros(await this.buscarRequisitoProgramaAcademico(proyecto, periodo));
    if (requisitoPrograma.length > 0) {
      this.requisitoPrograma = requisitoPrograma[0];
      this.detallesEvaluacion = await this.recuperarDetallesEvaluacion(this.requisitoPrograma.Id);
      let count = 0;
      let omitidos = 0;
      for (const inscripcion of this.inscripciones) {
        const infoIcfes: any[] = this.listaDeRegistros(await this.buscarInscripcionPregrado(inscripcion.Id));
        if (infoIcfes.length > 0) {
          let persona: any;
          try {
            persona = await this.consultarTercero(inscripcion.PersonaId);
          } catch {
            omitidos++;
            continue;
          }
          if (!persona?.Data) {
            omitidos++;
            continue;
          }
          count += 1;
          const detalle = this.detallesEvaluacion.find((item: any) => item.InscripcionId === inscripcion.Id);
          if (detalle) {
            this.inscritosCargados += 1;
          } else {
            this.inscritosPendientes += 1;
          }
          const inscritoData = {
            persona_id: inscripcion.PersonaId,
            inscripcion_id: inscripcion.Id,
            inscripcion_pregrado_id: infoIcfes[0].Id,
            numeral: count,
            num_doc_icfes: infoIcfes[0].NumeroIdentificacionIcfes,
            num_doc_actual: persona.Data.NumeroIdentificacion,
            nombre_completo: persona.Data.NombreCompleto,
            telefono: persona.Data.Telefono,
            correo: persona.Data.UsuarioWSO2,
            cod_proyecto: inscripcion.ProgramaAcademicoId,
            snp: infoIcfes[0].CodigoIcfes,
            estado_carga: detalle ? true : false,
          };
          this.inscritosData.push(inscritoData);
        }
      }
      this.totalInscritos = this.inscritosPendientes + this.inscritosCargados;
      this.dataSource = new MatTableDataSource<any>(this.inscritosData);
      this.dataSource.paginator = this.paginator;
      this.dataSource.sort = this.sort;
      if (omitidos > 0) {
        this.popUpManager.showAlert(
          this.translate.instant('cargue_snp.omitidos_titulo'),
          this.translate.instant('cargue_snp.omitidos_aviso', { omitidos })
        );
      }
      stepper.next();
    } else {
      this.popUpManager.showAlert(this.translate.instant('admision.titulo_programa_sin_requisitos'), this.translate.instant('admision.programa_sin_requisitos'));
    }
    } catch (err) {
      // los servicios que fallan ya muestran su propio aviso y rechazan con una lista; lo demás es un error inesperado
      if (!Array.isArray(err)) {
        console.error(err);
        this.popUpManager.showErrorAlert(this.translate.instant('cargue_snp.error_estado'));
      }
    } finally {
      this.loading = false;
    }
  }

  buscarInscripciones(proyecto: any, periodo: any) {
    return new Promise((resolve, reject) => {
      this.inscripcionService.get('inscripcion?query=Activo:true,ProgramaAcademicoId:' + proyecto + ',PeriodoId:' + periodo + '&sortby=Id&order=asc&limit=0')
        .subscribe((res: any) => {
          resolve(res);
        },
          (error: any) => {
            this.loading = false;
            this.popUpManager.showErrorAlert(this.translate.instant('admision.inscripciones_error'));
            reject([]);
          });
    });
  }

  buscarInscripcionPregrado(inscripcionId: any) {
    return new Promise((resolve, reject) => {
      this.inscripcionService.get('inscripcion_pregrado?query=Activo:true,InscripcionId.Id:' + inscripcionId + '&sortby=Id&order=asc')
        .subscribe((res: any) => {
          resolve(res);
        },
          (error: any) => {
            this.loading = false;
            this.popUpManager.showErrorAlert(this.translate.instant('admision.inscripciones_error'));
            reject([]);
          });
    });
  }

  consultarTercero(personaId: any) {
    return new Promise((resolve, reject) => {
      this.terceroMidService.get('personas/' + personaId)
        .subscribe((res: any) => {
          resolve(res);
        },
          (error: any) => {
            reject(error);
          });
    });
  }

  buscarRequisitoProgramaAcademico(proyecto: any, periodo: any) {
    return new Promise((resolve, reject) => {
      this.evaluacionInscripcionService.get('requisito_programa_academico?query=Activo:true,RequisitoId:1,ProgramaAcademicoId:' + proyecto + ',PeriodoId:' + periodo + '&sortby=Id&order=asc&limit=0')
        .subscribe((res: any) => {
          resolve(res);
        },
          (error: any) => {
            this.popUpManager.showErrorAlert(this.translate.instant('admision.requisito_programa_error'));
            this.loading = false;
            console.error(error);
            reject([]);
          });
    });
  }

  manejarEntradaArchivos() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.txt';
    fileInput.onchange = (event: any) => {
      const file = event.target.files[0];
      if (file) {
        this.leerArchivos(file);
      }
    };
    fileInput.click();
  }

  leerArchivos(file: File) {
    const reader = new FileReader();
    reader.onload = async (event: any) => {
      this.loading = true;
      try {
        const fileContent: string = event.target.result;
        const lineas = fileContent.split(/\r?\n/).filter(l => l.trim().length > 0);

        if (lineas.length === 0) {
          this.popUpManager.showAlert(
            this.translate.instant('admision.titulo_inscripcion_no_encontrada'),
            this.translate.instant('admision.archivo_sin_lineas')
          );
          return;
        }

        // Fase 1: validación — no escribe nada hasta que el archivo sea correcto
        const detallesExistentes: any = await this.recuperarDetallesEvaluacion(this.requisitoPrograma.Id);
        const lineasValidas: { cols: string[], inscrito: any }[] = [];
        const inscritosPorCodigo = new Map<string, any>(this.inscritosData.map((i: any) => [String(i.snp).trim(), i]));
        const erroresValidacion: string[] = [];
        const inscripcionIdsVistos = new Set<number>();
        let yaExistentes = 0;
        let otrosProgramas = 0;

        for (const linea of lineas) {
          const cols = linea.split(',');
          const codigoIcfes = cols[0].trim();

          if (!/^AC\d+/.test(codigoIcfes)) continue;

          if (cols.length < 16) {
            erroresValidacion.push(`${codigoIcfes}: ${cols.length} columnas (mínimo 16)`);
            continue;
          }

          const colsNumericas = [10, 11, 12, 13, 14, 15];
          const colNaN = colsNumericas.find(i => cols[i].trim() !== '' && isNaN(Number(cols[i].trim())));
          if (colNaN !== undefined) {
            erroresValidacion.push(`${codigoIcfes}: columna ${colNaN} no es numérica`);
            continue;
          }

          // El código se resuelve entre los inscritos ya consultados (programa y periodo), sin una consulta por fila.
          const inscrito = inscritosPorCodigo.get(codigoIcfes);
          if (!inscrito) {
            // El archivo del SNP es global (todas las personas): lo que no es de este programa y periodo no es un error.
            otrosProgramas++;
            continue;
          }

          const inscripcionId = inscrito.inscripcion_id;
          const yaExiste = detallesExistentes.find((d: any) => d.InscripcionId == inscripcionId);
          if (yaExiste || inscripcionIdsVistos.has(inscripcionId)) {
            yaExistentes++;
            continue;
          }
          inscripcionIdsVistos.add(inscripcionId);

          lineasValidas.push({ cols, inscrito });
        }

        if (erroresValidacion.length > 0) {
          const MAX_DETALLE = 10;
          const detalle = erroresValidacion.slice(0, MAX_DETALLE).join('\n');
          const resto = erroresValidacion.length - MAX_DETALLE;
          const mensaje = resto > 0
            ? detalle + '\n' + this.translate.instant('cargue_snp.errores_adicionales', { resto })
            : detalle;
          this.popUpManager.showAlert(
            this.translate.instant('admision.titulo_archivo_invalido'),
            mensaje
          );
          return;
        }

        const notaOtrosProgramas = otrosProgramas > 0
          ? '\n' + this.translate.instant('cargue_snp.otros_programas', { n: otrosProgramas })
          : '';

        if (lineasValidas.length === 0) {
          const mensajeVacio = this.translate.instant('admision.carga_snp_exito', { guardados: 0, omitidos: yaExistentes }) + notaOtrosProgramas;
          if (otrosProgramas > 0) {
            this.popUpManager.showAlert(this.translate.instant('cargue_snp.cargue_con_avisos'), mensajeVacio);
          } else {
            this.popUpManager.showSuccessAlert(mensajeVacio);
          }
          return;
        }

        // Fase 2: escritura por lotes a través del MID, que calcula la nota ponderada con la configuración del programa
        const areasPorAbreviacion = await this.mapaAreasPorAbreviacion();
        const sinCruzar: Record<string, number> = {};
        const contarSinCruzar = (abreviacion: string) => { sinCruzar[abreviacion] = (sinCruzar[abreviacion] || 0) + 1; };

        const aspirantes = lineasValidas.map(({ cols, inscrito }) => {
          const subcriterios: any[] = [];
          for (const { col, abreviacion } of this.columnasAreas) {
            const valor = cols[col].trim();
            const criterioId = areasPorAbreviacion.get(abreviacion);
            if (criterioId === undefined || valor === '') {
              contarSinCruzar(abreviacion);
              continue;
            }
            subcriterios.push({ criterioId, puntaje: Number(valor), titulo: abreviacion });
          }
          const global = cols[10].trim();
          return {
            Id: inscrito.persona_id,
            inscripcionId: inscrito.inscripcion_id,
            Asistencia: null,
            global: global === '' ? null : Number(global),
            subcriterios,
          };
        });

        let guardados = 0;
        let sinRegistrar = 0;
        let errorEscritura = false;
        this.progreso = { hechos: 0, total: aspirantes.length };
        for (let i = 0; i < aspirantes.length; i += this.tamanoLote) {
          const lote = aspirantes.slice(i, i + this.tamanoLote);
          try {
            const res: any = await this.registrarEvaluaciones(lote);
            if (!res?.Success || !Array.isArray(res.Data)) {
              throw new Error('respuesta sin éxito');
            }
            const idsGuardados = new Set<string>(res.Data.map((r: any) => String(r?.InscripcionId?.Id ?? r?.InscripcionId)));
            const guardadosLote = lote.filter(a => idsGuardados.has(String(a.inscripcionId)));
            guardados += guardadosLote.length;
            sinRegistrar += lote.length - guardadosLote.length;
            this.actualizarTablasLote(guardadosLote.map(a => a.inscripcionId));
          } catch {
            errorEscritura = true;
            break;
          }
          this.progreso = { hechos: Math.min(i + lote.length, aspirantes.length), total: aspirantes.length };
        }

        const detalleSinCruzar = Object.entries(sinCruzar).map(([k, v]) => `${k}: ${v}`).join(', ');
        const totalSinCruzar = Object.values(sinCruzar).reduce((x, y) => x + y, 0);
        if (errorEscritura) {
          this.popUpManager.showErrorAlert(
            this.translate.instant('admision.carga_snp_error_parcial', { guardados, total: lineasValidas.length })
          );
        } else if (sinRegistrar > 0 || totalSinCruzar > 0 || otrosProgramas > 0) {
          let aviso = this.translate.instant('admision.carga_snp_exito', { guardados, omitidos: yaExistentes }) + notaOtrosProgramas;
          if (sinRegistrar > 0) {
            aviso += '\n' + this.translate.instant('cargue_snp.sin_registrar', { n: sinRegistrar });
          }
          if (totalSinCruzar > 0) {
            aviso += '\n' + this.translate.instant('cargue_snp.areas_sin_cruzar', { n: totalSinCruzar, detalle: detalleSinCruzar });
          }
          this.popUpManager.showAlert(this.translate.instant('cargue_snp.cargue_con_avisos'), aviso);
        } else {
          this.popUpManager.showSuccessAlert(
            this.translate.instant('admision.carga_snp_exito', { guardados, omitidos: yaExistentes })
          );
        }

      } catch (err) {
        if (Array.isArray(err)) {
          // recuperarDetallesEvaluacion ya mostró su propio popup — no duplicar
        } else if (err instanceof TypeError || err instanceof ReferenceError) {
          this.popUpManager.showErrorAlert(this.translate.instant('cargue_snp.error_estado'));
        } else {
          this.popUpManager.showErrorAlert(this.translate.instant('cargue_snp.error_servicio'));
        }
      } finally {
        this.loading = false;
        this.progreso = null;
      }
    };
    reader.readAsText(file);
  }

  registrarEvaluaciones(aspirantes: any[]) {
    const body = {
      ProgramaId: this.requisitoPrograma.ProgramaAcademicoId,
      PeriodoId: this.requisitoPrograma.PeriodoId,
      CriterioId: this.requisitoPrograma.RequisitoId?.Id ?? 1,
      Aspirantes: aspirantes.map(({ Id, Asistencia, global, subcriterios }) => ({ Id, Asistencia, global, subcriterios })),
    };
    return new Promise((resolve, reject) => {
      this.admisionesMid.post('admision/evaluacion', body)
        .subscribe({
          next: (res: any) => resolve(res),
          error: (error: any) => reject(error),
        });
    });
  }

  // abreviación (código del catálogo) -> id del subcriterio, solo si además está en la configuración del programa y periodo
  mapaAreasPorAbreviacion(): Promise<Map<string, number>> {
    return new Promise((resolve, reject) => {
      this.evaluacionInscripcionService.get('requisito?query=Activo:true,RequisitoPadreId.Id:' + (this.requisitoPrograma.RequisitoId?.Id ?? 1) + '&limit=0')
        .subscribe({
          next: (res: any) => {
            let configuradas = new Set<number>();
            try {
              const pe = typeof this.requisitoPrograma.PorcentajeEspecifico === 'string'
                ? JSON.parse(this.requisitoPrograma.PorcentajeEspecifico)
                : this.requisitoPrograma.PorcentajeEspecifico;
              configuradas = new Set<number>((pe?.areas || []).map((a: any) => Number(a.Id)));
            } catch { /* sin configuración legible: nada se cruza */ }
            const mapa = new Map<string, number>();
            for (const r of (Array.isArray(res) ? res : [])) {
              if (r?.Id !== undefined && r.CodigoAbreviacion && configuradas.has(Number(r.Id))) {
                mapa.set(String(r.CodigoAbreviacion).trim().toUpperCase(), Number(r.Id));
              }
            }
            resolve(mapa);
          },
          error: (error: any) => reject(error),
        });
    });
  }

  recuperarDetallesEvaluacion(requisitoProgramaAcademicoId: any) {
    return new Promise((resolve, reject) => {
      this.evaluacionInscripcionService.get('detalle_evaluacion?query=Activo:true,RequisitoProgramaAcademicoId.Id:' + requisitoProgramaAcademicoId + '&sortby=Id&order=desc&limit=0')
        .subscribe((res: any) => {
          resolve(this.listaDeRegistros(res));
        },
          (error: any) => {
            if (error == undefined) {
              resolve([]);
            } else {
              this.popUpManager.showErrorAlert(this.translate.instant('admision.detalle_evaluacion_error'));
              reject([]);
            }
            this.loading = false;
          });
    });
  }

  actualizarTablasLote(inscripcionIds: any[]) {
    const ids = new Set(inscripcionIds.map(String));
    for (const inscripcion of this.inscritosData) {
      if (ids.has(String(inscripcion.inscripcion_id)) && !inscripcion.estado_carga) {
        this.inscritosCargados += 1;
        this.inscritosPendientes = this.inscritosPendientes == 0 ? 0 : this.inscritosPendientes - 1;
        inscripcion.estado_carga = true;
      }
    }
    this.dataSource = new MatTableDataSource<any>(this.inscritosData);
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
  }

  applyFilter(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.dataSource.filter = filterValue.trim().toLowerCase();

    if (this.dataSource.paginator) {
      this.dataSource.paginator.firstPage();
    }
  }
}
