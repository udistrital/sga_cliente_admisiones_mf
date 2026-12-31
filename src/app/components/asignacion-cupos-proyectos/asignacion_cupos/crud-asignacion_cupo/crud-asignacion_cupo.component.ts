import { Component, Input, Output, EventEmitter, ViewChild, SimpleChanges, AfterViewInit, inject } from '@angular/core';
import { AccesoConfiguracionAdmisionService, PERMISOS_CONFIGURACION } from 'src/app/services/acceso-configuracion-admision.service';
import { MatTableDataSource } from '@angular/material/table';
import { InscripcionMidService } from 'src/app/services/inscripcion_mid.service';
import { MatPaginator } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';
import { TiposCuposComponent } from '../tipos-cupos/tipos-cupos.component';
import { InscripcionService } from 'src/app/services/inscripcion.service';
import { SoporteCupoInscripcionComponent } from '../soporte-cupo-inscripcion/soporte-cupo-inscripcion.component';
import { NewNuxeoService } from 'src/app/services/new_nuxeo.service';
import { PopUpManager } from 'src/app/managers/popUpManager';
import { TranslateService } from '@ngx-translate/core';
import { SgaAdmisionesMid } from 'src/app/services/sga_admisiones_mid.service';
import { catchError, EMPTY, finalize, firstValueFrom, switchMap, tap } from 'rxjs';
import { EvaluacionInscripcionService } from 'src/app/services/evaluacion_inscripcion.service';
import { ParametrosService } from 'src/app/services/parametros.service';

const CUPOS_POR_BLOQUE = 40;

const ESTADO_INSCRIPCION_SOLICITADA = 'INSCSOL';

const CATEGORIAS_ESPECIALES = [
  { clave: 'ComunidadesIndiginas', codigo: 'TC_CI', etiqueta: 'cupos.comunidades_indigenas', cantidad: 2, porBloque: true },
  { clave: 'ComunidadesNegras', codigo: 'TC_CN', etiqueta: 'cupos.comunidades_negras', cantidad: 2, porBloque: true },
  { clave: 'DesplazadosVictimasConflicto', codigo: 'TC_DV', etiqueta: 'cupos.desplazados_victimas', cantidad: 1, porBloque: true },
  { clave: 'MejorBachiller', codigo: 'TC_MB', etiqueta: 'cupos.mejor_bachiller', cantidad: 1, porBloque: true },
  { clave: 'Ley1084', codigo: 'TC_LEY1084', etiqueta: 'cupos.ley_1084', cantidad: 1, porBloque: false },
  { clave: 'ProgramaReincorporacion', codigo: 'TC_REINC', etiqueta: 'cupos.reincorporacion', cantidad: 1, porBloque: false },
];

interface InscritosCategoria {
  tieneTipoCupo: boolean;
  tieneDocumento: boolean;
  inscritos: number;
  conSoporte: number;
}

@Component({
    selector: "crud-asignacion-cupo",
    templateUrl: "./crud-asignacion_cupo.component.html",
    styleUrls: ["./crud-asignacion_cupo.component.scss"],
    standalone: false
})
export class CrudAsignacionCupoComponent implements AfterViewInit {
  readonly acceso = inject(AccesoConfiguracionAdmisionService).crear(PERMISOS_CONFIGURACION.cuposProyecto);

  get puedeGuardar(): boolean { return this.acceso.permite('asignar_cupos_proyecto'); }
  get puedeRetirar(): boolean { return this.acceso.permite('retirar_cupo_proyecto'); }
  get puedeCargarSoporte(): boolean { return this.acceso.permite('cargar_soporte_cupo_proyecto'); }
  soportesPendientes: Record<number, { nombre: string; comentario: string; base64: string }> = {};

  seleccionarSoporteProyecto(cupo: any): void {
    if (this.loading || !this.acceso.validar('cargar_soporte_cupo_proyecto')) return;
    if (!this.esCupoDelContexto(cupo)) return;
    this.loading = true;
    const dialogRef = this.dialogService.open(SoporteCupoInscripcionComponent, {
      width: '800px',
      maxWidth: '95vw',
      data: { ...cupo, soloSeleccion: true },
    });
    dialogRef.afterClosed().pipe(finalize(() => { this.loading = false; })).subscribe({
      next: (resultado: any) => {
        if (!resultado?.result || !this.acceso.validar('cargar_soporte_cupo_proyecto')) return;
        if (!this.esCupoDelContexto(cupo)) return;
        const soporte = resultado.result;
        if (!soporte.base64 || !soporte.comentario?.trim()) return;
        this.soportesPendientes[cupo.Id] = {
          nombre: soporte.nombreArchivo,
          comentario: soporte.comentario,
          base64: soporte.base64,
        };
      },
      error: () => this.popUpManager.showErrorAlert('No fue posible seleccionar el soporte.'),
    });
  }

  async retirarCupoProyecto(cupo: any): Promise<void> {
    if (this.loading || !this.acceso.validar('retirar_cupo_proyecto')) return;
    if (!this.esCupoDelContexto(cupo)) return;
    this.loading = true;
    try {
      const confirmacion = await this.popUpManager.showConfirmAlert(
        '¿Desea retirar esta asignación de cupos del proyecto y periodo seleccionados?',
      );
      if (!confirmacion.isConfirmed || !this.acceso.validar('retirar_cupo_proyecto')) return;
      if (!this.esCupoDelContexto(cupo)) return;
      const respuesta: any = await firstValueFrom(this.evaluacionService.put(
        'cupos_por_dependencia', { ...cupo, Activo: false },
      ));
      if (!respuesta || respuesta.Success === false || respuesta.Type === 'error' ||
          (respuesta.Status && Number(respuesta.Status) >= 400)) {
        throw new Error('No se pudo retirar la asignación');
      }
      if (this.esCupoDelContexto(cupo)) {
        delete this.soportesPendientes[cupo.Id];
        await firstValueFrom(this.obtenerCupos(), { defaultValue: null });
      }
      this.popUpManager.showSuccessAlert('La asignación de cupos fue retirada.');
      this.eventChange.emit(true);
    } catch {
      this.popUpManager.showErrorAlert('No fue posible retirar la asignación de cupos.');
    } finally {
      this.loading = false;
    }
  }

  private esCupoDelContexto(cupo: any): boolean {
    return !!cupo?.Id && cupo.Activo !== false
      && Number(cupo.DependenciaId) === Number(this.info_proyectos?.Id)
      && Number(cupo.PeriodoId) === Number(this.info_periodo?.Id);
  }

  cupo: any;
  cuposAdmitidos: number = 0;
  cuposOpcionados: number = 0;
  cuposDisponibles: number = 0;
  show_posgrado: boolean = false;
  show_calculos_cupos: boolean = false;
  show_listado: boolean = false;
  base64String!: string;
  errorMessage!: string;
  dataSource = new MatTableDataSource<any>();
  displayedColumns: string[] = ['nombre', 'descripcion', 'estado', 'tipo', 'cuposhabilitados', "cuposopcionados", "cuposDisponibles", "soporte", 'acciones'];
  loading: boolean = false;

  formModel: any = {
    CuposAsignados: null,
    CuposOpcionados: null,
  };
  errors: any = {};
  opcionadosDefinidos: boolean = false;
  distribucionEspeciales: Record<string, number | null> = {};
  distribucionAjustada: boolean = false;
  inscritosEspeciales: Record<string, InscritosCategoria> = {};
  cargandoInscritos: boolean = false;
  errorInscritos: boolean = false;
  private revisionInscritos: number = 0;

  get totalCupos(): number {
    const total = Number(this.formModel.CuposAsignados);
    return this.esCantidadValida(total) ? total : 0;
  }

  get opcionadosSugeridos(): number {
    return Math.round(this.totalCupos / 2);
  }

  get maximosEspeciales(): { clave: string; etiqueta: string; maximo: number }[] {
    const total = this.show_posgrado ? 0 : this.totalCupos;
    const bloques = Math.ceil(total / CUPOS_POR_BLOQUE);
    return CATEGORIAS_ESPECIALES.map(({ clave, etiqueta, cantidad, porBloque }) => ({
      clave,
      etiqueta,
      maximo: total === 0 ? 0 : cantidad * (porBloque ? bloques : 1),
    }));
  }

  get totalEspeciales(): number {
    return CATEGORIAS_ESPECIALES.reduce((suma, { clave }) => suma + Number(this.distribucionEspeciales[clave] ?? 0), 0);
  }

  get cuposOrdinarios(): number {
    return Math.max(this.totalCupos - this.totalEspeciales, 0);
  }

  get especialesSuperanTotal(): boolean {
    return this.totalEspeciales > this.totalCupos;
  }

  cambiarCuposAsignados(): void {
    this.errors = {};
    if (this.show_posgrado) return;
    if (!this.distribucionAjustada) this.proponerDistribucionMaxima();
    if (this.opcionadosDefinidos) return;
    this.formModel.CuposOpcionados = this.totalCupos > 0 ? this.opcionadosSugeridos : null;
  }

  cambiarDistribucionEspeciales(): void {
    this.errors = {};
    this.distribucionAjustada = this.difiereDelMaximo();
  }

  esEspecialValido(clave: string, maximo: number): boolean {
    const cantidad = this.distribucionEspeciales[clave];
    return cantidad !== null && this.esCantidadValida(cantidad) && cantidad <= maximo;
  }

  get puedeProponerInscritos(): boolean {
    return CATEGORIAS_ESPECIALES.some(({ clave }) => this.inscritosEspeciales[clave]?.tieneDocumento);
  }

  proponerSegunInscritos(): void {
    if (this.loading || !this.acceso.validar('asignar_cupos_proyecto')) return;
    this.maximosEspeciales.forEach(({ clave, maximo }) => {
      const categoria = this.inscritosEspeciales[clave];
      if (categoria?.tieneDocumento) {
        this.distribucionEspeciales[clave] = Math.min(categoria.conSoporte, maximo);
      }
    });
    this.cambiarDistribucionEspeciales();
  }

  async cargarInscritosEspeciales(): Promise<void> {
    const revision = ++this.revisionInscritos;
    const programaId = Number(this.info_proyectos?.Id);
    const periodoId = Number(this.info_periodo?.Id);
    this.inscritosEspeciales = {};
    this.errorInscritos = false;
    this.cargandoInscritos = false;
    if (this.show_posgrado || !programaId || !periodoId) return;

    this.cargandoInscritos = true;
    try {
      const respuestaTipos: any = await firstValueFrom(this.parametrosService.get(
        'parametro?query=Activo:true,TipoParametroId.CodigoAbreviacion:TIP_CUP&limit=0'));
      const tiposCupo = this.registrosValidos(respuestaTipos);
      const idsPorClave = new Map(CATEGORIAS_ESPECIALES.map(({ clave, codigo }) => [
        clave,
        tiposCupo.filter(tipo => String(tipo.CodigoAbreviacion).trim() === codigo).map(tipo => Number(tipo.Id)),
      ]));
      const idsEspeciales = [...idsPorClave.values()].flat();

      let inscripciones: any[] = [];
      let documentos: any[] = [];
      let soportes: any[] = [];
      if (idsEspeciales.length > 0) {
        [inscripciones, documentos, soportes] = (await Promise.all([
          firstValueFrom(this.inscripcion.get('inscripcion?query=Activo:true,ProgramaAcademicoId:' + programaId
            + ',PeriodoId:' + periodoId + ',TipoCupo__in:' + idsEspeciales.join('|') + '&limit=0')),
          firstValueFrom(this.inscripcion.get('documento_programa?query=Activo:true,ProgramaId:' + programaId
            + ',PeriodoId:' + periodoId + ',TipoCupo__gt:0&limit=0')),
          firstValueFrom(this.inscripcion.get('soporte_documento_programa?query=DocumentoProgramaId.Activo:true,InscripcionId.ProgramaAcademicoId:'
            + programaId + ',InscripcionId.PeriodoId:' + periodoId + ',DocumentoProgramaId.TipoCupo__gt:0&limit=0')),
        ])).map(respuesta => this.registrosValidos(respuesta));
      }
      if (revision !== this.revisionInscritos) return;

      this.inscritosEspeciales = Object.fromEntries(CATEGORIAS_ESPECIALES.map(({ clave }) => {
        const ids = idsPorClave.get(clave) ?? [];
        const inscritos = inscripciones.filter(inscripcion => ids.includes(Number(inscripcion.TipoCupo))
          && inscripcion.EstadoInscripcionId?.CodigoAbreviacion !== ESTADO_INSCRIPCION_SOLICITADA);
        const conSoporte = inscritos.filter(inscripcion => soportes.some(soporte =>
          Number(soporte.InscripcionId?.Id) === Number(inscripcion.Id)
          && Number(soporte.DocumentoProgramaId?.TipoCupo) === Number(inscripcion.TipoCupo)));
        return [clave, {
          tieneTipoCupo: ids.length > 0,
          tieneDocumento: documentos.some(documento => ids.includes(Number(documento.TipoCupo))),
          inscritos: inscritos.length,
          conSoporte: conSoporte.length,
        }];
      }));
    } catch {
      if (revision === this.revisionInscritos) this.errorInscritos = true;
    } finally {
      if (revision === this.revisionInscritos) this.cargandoInscritos = false;
    }
  }

  private registrosValidos(respuesta: any): any[] {
    if (respuesta?.Success === false || Number(respuesta?.Status) >= 400) throw new Error('consulta_fallida');
    const registros = Array.isArray(respuesta) ? respuesta : (respuesta?.Data ?? []);
    return Array.isArray(registros) ? registros.filter((registro: any) => registro?.Id) : [];
  }

  private proponerDistribucionMaxima(): void {
    this.distribucionEspeciales = Object.fromEntries(
      this.maximosEspeciales.map(({ clave, maximo }) => [clave, maximo]),
    );
  }

  private difiereDelMaximo(): boolean {
    return this.maximosEspeciales.some(({ clave, maximo }) => this.distribucionEspeciales[clave] !== maximo);
  }

  private cargarDistribucionGuardada(cuposEspeciales: any): void {
    this.proponerDistribucionMaxima();
    try {
      const guardados = typeof cuposEspeciales === 'string' ? JSON.parse(cuposEspeciales) : cuposEspeciales;
      CATEGORIAS_ESPECIALES.forEach(({ clave }) => {
        const cantidad = Number(guardados?.[clave] ?? NaN);
        if (this.esCantidadValida(cantidad)) this.distribucionEspeciales[clave] = cantidad;
      });
    } catch {
      this.proponerDistribucionMaxima();
    }
    this.distribucionAjustada = this.difiereDelMaximo();
  }

  cambiarCuposOpcionados(): void {
    this.errors = {};
    this.opcionadosDefinidos = true;
  }

  private esCantidadValida(cantidad: number): boolean {
    return Number.isInteger(cantidad) && cantidad >= 0 && cantidad <= 999;
  }

  @Input() info_periodo: any;
  @Input() info_proyectos: any;
  @Input() info_nivel!: boolean;
  @Input() tipo_inscripcion!: any;
  @Input() autoPrecargaCupos: boolean = true;
  @Input() inicializarCerosSinCupos: boolean = true;
  @Input() mostrarAlertaSinCupos: boolean = true;
  @Input() endpointCupos: string = 'cupos';
  @Output() eventChange = new EventEmitter();
  @ViewChild(MatPaginator) paginator!: MatPaginator;
  @Output('result') result: EventEmitter<any> = new EventEmitter();

  constructor(
    private readonly newNuxeoService: NewNuxeoService,
    private readonly popUpManager: PopUpManager,
    private readonly dialogService: MatDialog,
    private readonly translate: TranslateService,
    private readonly inscripcion: InscripcionService,
    private readonly inscripcionMidService: InscripcionMidService,
    private readonly evaluacionService: EvaluacionInscripcionService,
    private readonly sgaAdmisionesMid: SgaAdmisionesMid,
    private readonly parametrosService: ParametrosService

  ) {
    this.dataSource = new MatTableDataSource<any>([]);
  }

  ngAfterViewInit() {
    this.dataSource.paginator = this.paginator;
  }

  obtenerCupos() {
    const proyectoId = this.info_proyectos?.Id;
    const periodoId = this.info_periodo?.Id;
    if (!this.info_periodo?.Id || !this.info_proyectos?.Id) {
      this.dataSource.data = [];
      this.formModel.CuposAsignados = null;
      this.formModel.CuposOpcionados = null;
      return EMPTY;
    }

    return this.evaluacionService.get('cupos_por_dependencia/?query=DependenciaId:' + Number(this.info_proyectos.Id) + ',PeriodoId:' + Number(this.info_periodo.Id)).pipe(
      tap((response: any) => {
        if (proyectoId !== this.info_proyectos?.Id || periodoId !== this.info_periodo?.Id) return;
        const registros = Array.isArray(response) ? response : (response?.Data ?? []);
        const data = registros.filter((registro: any) => registro?.Id && registro.Activo !== false);
        this.cuposAdmitidos = 0;
        this.cuposOpcionados = 0;
        this.cuposDisponibles = 0;
        this.opcionadosDefinidos = data.length > 0;
        if (data.length === 0) {
          this.dataSource.data = [];
          this.formModel.CuposAsignados = null;
          this.formModel.CuposOpcionados = null;
          this.distribucionAjustada = false;
          this.proponerDistribucionMaxima();
          if (this.mostrarAlertaSinCupos && response?.Message) {
            this.popUpManager.showAlert(this.translate.instant('GLOBAL.info'), response.Message);
          }
          return;
        }
        this.cuposAdmitidos = 0
        this.cuposOpcionados = 0
        this.cuposDisponibles = 0
        data.forEach((element: any) => {
          this.cuposAdmitidos = this.cuposAdmitidos + element.CuposHabilitados
          this.cuposOpcionados = this.cuposOpcionados + element.CuposOpcionados
          this.cuposDisponibles += Number(element.CuposDisponibles ?? Math.max(element.CuposHabilitados - element.CuposOpcionados, 0));
        });
        this.formModel.CuposAsignados = this.cuposAdmitidos;
        this.formModel.CuposOpcionados = this.cuposOpcionados;
        this.cargarDistribucionGuardada(data[0].CuposEspeciales);
        this.dataSource.data = data;
      }),
      catchError(() => {
        this.popUpManager.showErrorAlert(this.translate.instant('cupos.errorCupos'));
        return EMPTY;
      })
    );
  }

  submitForm() {
    if (this.loading || !this.acceso.validar('asignar_cupos_proyecto')) return;
    this.errors = {};
    const cuposAsignados = Number(this.formModel.CuposAsignados);
    const cuposOpcionados = Number(this.formModel.CuposOpcionados || 0);

    if (!this.esCantidadValida(cuposAsignados)) {
      this.errors.CuposAsignados = this.translate.instant('cupos.error_cupos_asignados');
      return;
    }
    if (!this.show_posgrado && !this.esCantidadValida(cuposOpcionados)) {
      this.errors.CuposOpcionados = this.translate.instant('cupos.error_cupos_opcionados');
      return;
    }
    if (!this.show_posgrado && (this.especialesSuperanTotal
      || this.maximosEspeciales.some(({ clave, maximo }) => !this.esEspecialValido(clave, maximo)))) {
      return;
    }

    this.cuposAdmitidos = cuposAsignados;
    this.cuposOpcionados = this.show_posgrado ? 0 : cuposOpcionados;
    this.cuposDisponibles = Math.max(cuposAsignados - this.cuposOpcionados, 0);
    this.show_calculos_cupos = true;
    this.show_listado = true;

    const cuposEspeciales = Object.fromEntries(
      CATEGORIAS_ESPECIALES.map(({ clave }) => [clave, String(this.show_posgrado ? 0 : this.distribucionEspeciales[clave])]),
    );

    const payload = {
      CuposAsignados: this.cuposAdmitidos,
      CuposOpcionados: this.cuposOpcionados,
      CuposEspeciales: cuposEspeciales,
      Proyectos: [this.info_proyectos],
      Periodo: this.info_periodo,
    };

    this.loading = true;
    this.sgaAdmisionesMid.post('admision/cupos', payload).pipe(
      tap((response: any) => {
        if (response?.Status !== 200) {
          throw new Error('error_guardar_documento');
        }
        this.popUpManager.showSuccessAlert(this.translate.instant('cupos.documento_guardado'));
        this.eventChange.emit(true);
      }),
      switchMap(() => this.obtenerCupos()),
      catchError(() => {
        this.popUpManager.showErrorAlert(this.translate.instant('cupos.error_guardar_documento'));
        return EMPTY;
      }),
      finalize(() => {
        this.loading = false;
      })
    ).subscribe();
  }

  CargarSoporte(data: any) {
    if (!this.acceso.validar('cargar_soporte_cupo_proyecto')) return;
    const dialogRef = this.dialogService.open(SoporteCupoInscripcionComponent, {
      width: '800px',
      data
    });
    dialogRef.afterClosed().subscribe({
      next: (result: any) => {
        if (!result?.result || !this.acceso.validar('cargar_soporte_cupo_proyecto')) return;
        data.base64 = result.result.base64;
        data.Comentario = result.result.comentario;
        data.TipoInscripcionId = this.dataSource.data[0].TipoInscripcionId
        data.PeriodoId = this.dataSource.data[0].PeriodoId
        data.ProyectoAcademicoId = this.dataSource.data[0].ProyectoAcademicoId
      },
    });
  }

  TiposCupos() {
    if (!this.acceso.validar('asignar_cupos_proyecto')) return;
    const dialogRef = this.dialogService.open(TiposCuposComponent, {
      width: '1500px',
      data: this.dataSource.data
    });
    dialogRef.afterClosed().subscribe({
      next: (result: any) => {
        if (!result?.result) return;
        this.logicaTablaCloseModal(result.result)
      },
    });

  }

  logicaTablaCloseModal(result: any) {
    if (!this.acceso.validar('asignar_cupos_proyecto')) return;
    const retiraCupos = this.dataSource.data.some((element: any) =>
      !result.some((item: any) => item.Id === element.CupoId));
    if (retiraCupos && !this.acceso.validar('retirar_cupo_proyecto')) return;
    this.dataSource.data.forEach((element: any) => {
      const exist = result.some((item: any) => item.Id === element.CupoId);
      if (exist == false) {
        this.dataSource.data.splice(this.dataSource.data.indexOf(element), 1)
        this.dataSource.paginator = this.paginator;
      }
    });

    result.forEach((element: any) => {
      const exist = this.dataSource.data.some((item: any) => item.CupoId === element.Id);
      if (exist == false) {
        const registro = {
          Nombre: element.Nombre,
          Descripcion: element.Descripcion,
          Tipo: element.Tipo,
          Activo: true,
          // NombreInscripcion: this.dataSource.data[0].NombreInscripcion,
          NombreInscripcion: (this.dataSource.data[0] && this.dataSource.data[0].NombreInscripcion) ? this.dataSource.data[0].NombreInscripcion : this.tipo_inscripcion.Nombre,
          CuposHabilitados: element.CuposHabilitados,
          CuposOpcionados: element.CuposOpcionados,
          CupoId: element.Id,
          PeriodoId: this.info_periodo.Id,
          ProyectoAcademicoId: this.info_proyectos.Id,
          TipoInscripcionId: this.tipo_inscripcion.Id
        }
        this.dataSource.data.push(registro)
        this.dataSource.paginator = this.paginator;
      }
    });
  }


  EliminarCupo(cupo: any) {
    if (!this.acceso.validar('retirar_cupo_proyecto')) return;
    const data = {
      Activo: false,
      CupoId: cupo.CupoId,
      CuposHabilitados: cupo.CuposHabilitados,
      CuposOpcionados: cupo.CuposOpcionados,
      cuposDisponibles: cupo.cuposDisponibles,
      NombreInscripcion: cupo.NombreInscripcion,
      Nombre: cupo.Nombre,
      PeriodoId: cupo.PeriodoId,
      Descripcion: cupo.Descripcion,
      ProyectoAcademicoId: cupo.ProyectoAcademicoId,
      TipoInscripcionId: { Id: cupo.TipoInscripcionId },
    }
    this.inscripcion.put(`cupo_inscripcion/` + cupo.Id, data).subscribe({
      next: (response: any) => {
        if (response) {
          this.popUpManager.showErrorAlert(this.translate.instant('cupos.cupoEliminado'));
          this.dataSource.data = [];
          this.obtenerCupos().subscribe();
        }
      },
    });
  }

  onAction(event: any) {
    if (event.action == 'eliminar') {
      if (!this.acceso.validar('retirar_cupo_proyecto')) return;
      if (event.data.Id == undefined) {
        this.dataSource.data = this.dataSource.data.filter((item: any) => item.Nombre !== event.data.Nombre);
      } else {
        this.EliminarCupo(event.data)
      }
    }
    if (event.action == 'soporte') {
      this.CargarSoporte(event.data)

    }
  }

  guardarDocumento() {
    if (!this.acceso.validar('cargar_soporte_cupo_proyecto')) return;
    this.dataSource.data.forEach((element: any, index: any) => {
      const file: any[] = [];;
      if (element.Id == undefined) {
        file.push({
          IdDocumento: 74,
          base64: element.base64,
          nombre: element.Nombre,
          descripcion: element.Descripcion
        })
      }
      this.newNuxeoService.uploadFiles(file).subscribe({
        next: (response: any) => {
          if (response[0].Status == "200") {
            //element.Enlace = response[0].res.Enlace
            this.dataSource.data[index].Enlace = response[0].res.Enlace
          }
        },
      });
    });
  }


  async guardarCupos() {
    if (this.loading || !this.acceso.validar('asignar_cupos_proyecto')) return;
    if (!this.acceso.validar('cargar_soporte_cupo_proyecto')) return;
    this.loading = true;
    let Validar = true;
    this.dataSource.data.forEach((element: any) => {
      if (element.Id == undefined) {
        if (element.base64 == undefined || element.Comentario == undefined || element.base64 == "" || element.Comentario == "") {
          Validar = false;
          this.popUpManager.showErrorAlert(this.translate.instant('cupos.cargar_soporte'));
          this.loading = false;
          return;
        }

        if (element.CuposOpcionados == undefined || element.CuposHabilitados == undefined || element.CuposDisponibles == undefined || element.cuposOpcionados == 0 || element.cuposHabilitados == 0 || element.CuposDisponibles == 0) {
          Validar = false;
          this.popUpManager.showErrorAlert(this.translate.instant('cupos.cargar_cantidad_cupos'));
          this.loading = false;
          return;
        }
      }
    });
    if (Validar) {
      await this.guardarDocumento();
      setTimeout(() => {
        if (!this.acceso.validar('asignar_cupos_proyecto') ||
            !this.acceso.validar('cargar_soporte_cupo_proyecto')) {
          this.loading = false;
          return;
        }
        this.inscripcionMidService.post('cupos', this.dataSource.data).subscribe({
          next: (response: any) => {
            console.log(this.dataSource.data)
            if (response.Status == 200) {
              this.popUpManager.showSuccessAlert(this.translate.instant('cupos.documento_guardado'));
              this.dataSource.data = [];
              this.obtenerCupos().subscribe();
            }
            this.loading = false;
          },
          error: (error: any) => {
            console.error(error);
            this.popUpManager.showErrorAlert(this.translate.instant('cupos.error_guardar_documento'));
            this.loading = false;
          },
        });
      }, 3000);
    } else {
      this.loading = false;
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['info_proyectos'] || changes['info_periodo']) {
      this.soportesPendientes = {};
      this.errors = {};
      this.opcionadosDefinidos = false;
      this.distribucionAjustada = false;
      this.distribucionEspeciales = {};
      this.dataSource.data = [];
      this.formModel.CuposAsignados = null;
      this.formModel.CuposOpcionados = null;
    }
    this.show_posgrado = !!this.info_nivel;
    if (this.autoPrecargaCupos) {
      this.obtenerCupos().subscribe();
      this.cargarInscritosEspeciales();
    }
  }

}
