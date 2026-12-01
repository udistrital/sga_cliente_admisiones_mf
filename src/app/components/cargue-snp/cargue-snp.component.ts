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

    this.inscripciones = await this.buscarInscripciones(proyecto, periodo);
    const requisitoPrograma: any = await this.buscarRequisitoProgramaAcademico(proyecto, periodo);
    if (requisitoPrograma.length > 0 && typeof requisitoPrograma[0] === 'object' && requisitoPrograma[0] !== null && Object.keys(requisitoPrograma[0]).length > 0) {
      this.requisitoPrograma = requisitoPrograma[0];
      this.detallesEvaluacion = await this.recuperarDetallesEvaluacion(this.requisitoPrograma.Id);
      const LOTE = 5;
      let count = 0;
      let omitidos = 0;
      for (let i = 0; i < this.inscripciones.length; i += LOTE) {
        const lote = this.inscripciones.slice(i, i + LOTE);
        const resultados = await Promise.allSettled(
          lote.map((inscripcion: any) =>
            Promise.allSettled([
              this.buscarInscripcionPregrado(inscripcion.Id),
              this.consultarTercero(inscripcion.PersonaId),
            ]).then(([icfesRes, personaRes]) => ({ inscripcion, icfesRes, personaRes }))
          )
        );
        for (const resultado of resultados) {
          if (resultado.status === 'rejected') { omitidos++; continue; }
          const { inscripcion, icfesRes, personaRes } = resultado.value;
          if (icfesRes.status === 'rejected') { omitidos++; continue; }
          const infoIcfes: any = icfesRes.value;
          if (!infoIcfes || infoIcfes.length === 0 || Object.keys(infoIcfes[0]).length === 0) continue;
          if (personaRes.status === 'rejected') { omitidos++; continue; }
          const persona: any = personaRes.value;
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
    this.loading = false;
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

  buscarInscripcionPregradoByCodigo(codigo_icfes: any) {
    return new Promise((resolve, reject) => {
      this.inscripcionService.get('inscripcion_pregrado?query=Activo:true,CodigoIcfes:' + codigo_icfes + '&sortby=Id&order=asc')
        .subscribe({
          next: (res: any) => resolve(res),
          error: (error: any) => reject(error),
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
        const lineasValidas: { cols: string[], inscripcionPregrado: any }[] = [];
        const erroresValidacion: string[] = [];
        const inscripcionIdsVistos = new Set<number>();
        let yaExistentes = 0;

        // Paso 1: validaciones síncronas — recolectar candidatos sin llamadas de red
        const candidatos: { cols: string[], codigoIcfes: string }[] = [];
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

          candidatos.push({ cols, codigoIcfes });
        }

        // Paso 2: consultas al servicio en lotes paralelos
        const LOTE_VAL = 5;
        for (let i = 0; i < candidatos.length; i += LOTE_VAL) {
          const lote = candidatos.slice(i, i + LOTE_VAL);
          const resultados = await Promise.allSettled(
            lote.map(c => this.buscarInscripcionPregradoByCodigo(c.codigoIcfes))
          );
          for (let j = 0; j < lote.length; j++) {
            const { cols, codigoIcfes } = lote[j];
            const resultado = resultados[j];

            if (resultado.status === 'rejected') {
              erroresValidacion.push(`${codigoIcfes}: error al consultar el servicio`);
              continue;
            }

            const inscripcion: any = resultado.value;
            if (!inscripcion || inscripcion.length === 0 || Object.keys(inscripcion[0]).length === 0) {
              erroresValidacion.push(`${codigoIcfes}: código ICFES no encontrado`);
              continue;
            }

            const inscripcionId = inscripcion[0].InscripcionId.Id;
            const yaExiste = detallesExistentes.find((d: any) => d.InscripcionId == inscripcionId);
            if (yaExiste || inscripcionIdsVistos.has(inscripcionId)) {
              yaExistentes++;
              continue;
            }
            inscripcionIdsVistos.add(inscripcionId);

            lineasValidas.push({ cols, inscripcionPregrado: inscripcion[0] });
          }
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

        if (lineasValidas.length === 0) {
          this.popUpManager.showSuccessAlert(
            this.translate.instant('admision.carga_snp_exito', { guardados: 0, omitidos: yaExistentes })
          );
          return;
        }

        // Fase 2: escritura — solo si toda la validación pasó
        let guardados = 0;
        let errorEscritura = false;
        for (const { cols, inscripcionPregrado } of lineasValidas) {
          const icfesData = {
            areas: [
              { PLC: Number(cols[11].trim()) },
              { PMA: Number(cols[12].trim()) },
              { PSC: Number(cols[13].trim()) },
              { PCN: Number(cols[14].trim()) },
              { PIN: Number(cols[15].trim()) },
            ],
            global: Number(cols[10].trim()),
          };
          const detalleEvaluacionData = {
            InscripcionId: inscripcionPregrado.InscripcionId.Id,
            RequisitoProgramaAcademicoId: { Id: this.requisitoPrograma.Id },
            // TODO: calcular NotaRequisito desde puntaje ICFES (pendiente confirmar fórmula con Diego)
            NotaRequisito: 10.00,
            Activo: true,
            EntrevistaId: null,
            DetalleCalificacion: JSON.stringify(icfesData),
          };
          try {
            const res: any = await this.crearDetalleEvaluacion(detalleEvaluacionData);
            if (res?.InscripcionId == inscripcionPregrado.InscripcionId.Id) {
              this.actualizarTablas(res.InscripcionId);
              guardados++;
            }
          } catch {
            errorEscritura = true;
            break;
          }
        }

        if (errorEscritura) {
          this.popUpManager.showErrorAlert(
            this.translate.instant('admision.carga_snp_error_parcial', { guardados, total: lineasValidas.length })
          );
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
      }
    };
    reader.readAsText(file);
  }

  crearDetalleEvaluacion(detalleEvaluacionBody: any) {
    return new Promise((resolve, reject) => {
      this.evaluacionInscripcionService.post('detalle_evaluacion', detalleEvaluacionBody)
        .subscribe({
          next: (res: any) => resolve(res),
          error: (error: any) => reject(error),
        });
    });
  }

  recuperarDetallesEvaluacion(requisitoProgramaAcademicoId: any) {
    return new Promise((resolve, reject) => {
      this.evaluacionInscripcionService.get('detalle_evaluacion?query=Activo:true,RequisitoProgramaAcademicoId.Id:' + requisitoProgramaAcademicoId + '&sortby=Id&order=desc&limit=0')
        .subscribe((res: any) => {
          resolve(res);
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

  actualizarTablas(inscripcionId: any) {
    for (const inscripcion of this.inscritosData) {
      if (inscripcion.inscripcion_id == inscripcionId) {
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
