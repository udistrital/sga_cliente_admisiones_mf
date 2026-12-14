import { Component, OnInit, ViewChild, inject, DestroyRef } from "@angular/core";
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { AccesoConfiguracionAdmisionService, PERMISOS_CONFIGURACION } from 'src/app/services/acceso-configuracion-admision.service';
import { FormControl, Validators } from "@angular/forms";
import { TranslateService, LangChangeEvent } from "@ngx-translate/core";
import { UserService } from "src/app/services/users.service";
import { ParametrosService } from "src/app/services/parametros.service";
import { ProyectoAcademicoService } from "src/app/services/proyecto_academico.service";
import { InscripcionService } from "src/app/services/inscripcion.service";
import { TercerosService } from "src/app/services/terceros.service";
import { DocumentoService } from "src/app/services/documento.service";
import { NotificacionesMidService } from "src/app/services/notificaciones_mid.service";
import { HttpErrorResponse } from "@angular/common/http";
import { PopUpManager } from "../../../managers/popUpManager";
import { MatDialog, MatDialogRef } from "@angular/material/dialog";
import { DialogoDocumentosComponent } from "../dialogo-documentos/dialogo-documentos.component";
import { Invitacion } from "src/app/models/correo/invitacion";
import { InvitacionTemplate } from "../../../models/correo/invitacionTemplate";
// @ts-ignore
import Swal from "sweetalert2/dist/sweetalert2";
import { PivotDocument } from "src/utils/pivot_document.service";
import { EvaluacionInscripcionService } from "src/app/services/evaluacion_inscripcion.service";
import { TAGS_INSCRIPCION_PROGRAMA } from "../def_suite_inscrip_programa/def_tags_por_programa";
import { ImplicitAutenticationService } from "src/app/services/implicit_autentication.service";
import { Tercero } from "src/app/models/terceros/tercero";
import { OikosService } from "src/app/services/oikos.service";
import { MODALS } from "../../../models/diccionario/diccionario";
import { MatTableDataSource } from "@angular/material/table";
import { MatPaginator } from "@angular/material/paginator";
import { MatSort } from "@angular/material/sort";
import { SgaAdmisionesMid } from "src/app/services/sga_admisiones_mid.service";
import { InscripcionMidService } from "src/app/services/sga_inscripcion_mid.service";
import { DependenciasVinculacionTercero } from "src/app/models/admision/dependencia_vinculacion_tercero";
import { RespFormat } from "src/app/models/respuesta/response-format";
import { CalendarioMidService } from "src/app/services/calendario_mid.service";
import { EventosService } from "src/app/services/eventos.service";

import { SeleccionPrograma } from 'src/app/models/proyecto_academico/filtros-programa.models';

@Component({
    // tslint:disable-next-line: component-selector
    selector: "evaluacion-documentos-inscritos",
    templateUrl: "./evaluacion-documentos-inscritos.component.html",
    styleUrls: ["./evaluacion-documentos-inscritos.component.scss"],
    standalone: false
})
export class EvaluacionDocumentosInscritosComponent implements OnInit {
  readonly acceso = inject(AccesoConfiguracionAdmisionService).crear(PERMISOS_CONFIGURACION.evaluacionDocumentos);
  private readonly destroyRef = inject(DestroyRef);
  get puedeConsultar(): boolean { return this.acceso.permite('ver_evaluacion_documentos_inscritos'); }
  get puedeGuardar(): boolean { return this.puedeConsultar && this.acceso.permite('guardar_revision_documentos_inscritos'); }
  get puedeNotificar(): boolean { return this.puedeConsultar && this.acceso.permite('notificar_observaciones_documentos_inscritos'); }
  guardandoRevision = false;
  notificando = false;
  private dialogoRevision?: MatDialogRef<DialogoDocumentosComponent>;

  private contextoVigente(revision: number): boolean {
    return !this.destroyRef.destroyed && this.puedeConsultar && revision === this.revisionFiltros;
  }
  @ViewChild(MatPaginator) paginator!: MatPaginator;
  @ViewChild(MatSort) sort!: MatSort;

  loading: boolean = false;
  CampoControl = new FormControl(null, [Validators.required]);
  Campo1Control = new FormControl({ value: null, disabled: true }, [Validators.required]);
  Campo2Control = new FormControl({ value: null, disabled: true }, [Validators.required]);
  settings: any;
  dataSourceColumn = [
    "credencial",
    "identificacion",
    "nombre",
    "estado",
    "acciones",
  ];
  dataSource!: MatTableDataSource<any>;
  info_persona_id: any;
  periodo: any;
  nivel_load: any;
  selectednivel: any;
  proyectos_selected: any = null;
  inscripcion_id: any;
  showProfile: boolean;
  proyecto: any;
  aspirante: any;
  invitacion: Invitacion;
  invitacionTemplate: InvitacionTemplate;
  cantidad_aspirantes: number = 0;
  cantidad_admitidos: number = 0;
  cantidad_inscritos: number = 0;
  cantidad_inscritos_obs: number = 0;
  mostrarConteos: boolean = false;
  tagsObject = { ...TAGS_INSCRIPCION_PROGRAMA };
  folderTagtoReload: string = "";
  inscripcionInfo: any;
  observacionesDoc: any = [];
  selectMultipleNivel: boolean = false;
  mostrarBoton = false;
  mostrarMensajeInicial = false;
  nombresPeriodos: string = "";

  periodos: any = [];
  proyectos: any = [];
  Aspirantes: any = [];

  //info para notificaciones
  nombreRevisor = "";
  telefonoDep = "";

  periodoMultiple: any;
  listaPeriodos: any[] = [];
  nivelEsDoctorado: boolean = false;
  periodoSeleccionadoId: number | null = null;
  periodoSeleccionadoNombre: string = "";

  constructor(
    private translate: TranslateService,
    private userService: UserService,
    private parametrosService: ParametrosService,
    private projectService: ProyectoAcademicoService,
    private popUpManager: PopUpManager,
    private inscripcionService: InscripcionService,
    private tercerosService: TercerosService,
    private documentoService: DocumentoService,
    private notificacionesMidService: NotificacionesMidService,
    private dialog: MatDialog,
    private pivotDocument: PivotDocument,
    private sgaMiAdmisiones: SgaAdmisionesMid,
    private inscripcionesMidService: InscripcionMidService,
    private evaluacionInscripcionService: EvaluacionInscripcionService,
    private autenticationService: ImplicitAutenticationService,
    private oikosService: OikosService,
    private calendarioMidService: CalendarioMidService,
    private eventosService: EventosService
  ) {
    this.invitacion = new Invitacion();
    this.invitacionTemplate = new InvitacionTemplate();
    this.showProfile = true;
    this.loadData();
    this.createTable();
    this.translate.onLangChange.subscribe((event: LangChangeEvent) => {
      this.createTable();
    });
    this.updateNextSelectAvailability();
  }

  applyFilterProces(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;

    this.dataSource.filter = filterValue.trim().toLowerCase();

    if (this.dataSource.paginator) {
      this.dataSource.paginator.firstPage();
    }
  }

  ngOnInit() {
    this.pivotDocument.document$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((document: any) => {
      if (document && !this.showProfile && this.puedeConsultar) {
        this.revisarDocumento(document);
      }
    });
    this.destroyRef.onDestroy(() => this.dialogoRevision?.close());
    localStorage.setItem("goToEdit", String(false));
  }

  private updateNextSelectAvailability() {
    if (this.selectednivel) {
      this.Campo1Control.enable({ emitEvent: false });
    } else {
      this.Campo1Control.disable({ emitEvent: false });
    }

    if (this.proyectos_selected) {
      this.Campo2Control.enable({ emitEvent: false });
    } else {
      this.Campo2Control.disable({ emitEvent: false });
    }
  }

  async loadData() {
    try {
      this.info_persona_id = this.userService.getPersonaId();
      await this.cargarPeriodo();
      await this.loadLevel();
    } catch (error) {
      this.popUpManager.showErrorAlert(
        this.translate.instant("inscripcion.error_cargar_informacion")
      );
    }
  }

  cargarPeriodo() {
    return new Promise((resolve, reject) => {
      this.parametrosService
        .get("periodo?query=CodigoAbreviacion:PA&sortby=InicioVigencia,Id&order=desc,desc&limit=0")
        .subscribe(
          (res: any) => {
            const r = <any>res;
            if (res !== null && r.Status === "200") {
              if (window.localStorage.getItem("IdPeriodoSelected")) {
                this.periodo = res.Data.find(
                  (p: any) =>
                    p.Id == window.localStorage.getItem("IdPeriodoSelected")
                );
              } else {
                this.periodo = res.Data.find((p: any) => p.Activo);
              }
              window.localStorage.setItem(
                "IdPeriodo",
                String(this.periodo["Id"])
              );
              this.updateNextSelectAvailability();
              resolve(this.periodo);
              const periodos = <any[]>res["Data"];
              periodos.forEach((element) => {
                this.periodos.push(element);
              });
            }
            window.localStorage.removeItem("IdPeriodoSelected");
          },
          (error: HttpErrorResponse) => {
            reject(error);
          }
        );
    });
  }

  private revisionFiltros = 0;
  seleccionFiltros: SeleccionPrograma | null = null;
  programaInicial = Number(window.localStorage.getItem('IdProyecto')) || null;

  seleccionarPrograma(seleccion: SeleccionPrograma) {
    if (!this.puedeConsultar || this.guardandoRevision || this.notificando) return;
    this.dialogoRevision?.close();
    this.seleccionFiltros = seleccion;
    this.revisionFiltros++;
    this.loading = false;
    this.periodo = seleccion.periodo;
    this.selectPeriodo();
    this.Aspirantes = [];
    this.dataSource = new MatTableDataSource();
    this.selectednivel = seleccion.nivel?.Id;
    this.proyectos_selected = seleccion.programa?.Id;
    this.proyectos = seleccion.programa ? [seleccion.programa] : [];
    this.updateNextSelectAvailability();
    if (seleccion.programa) {
      this.onProyectoChange();
      this.periodoMultiple = seleccion.periodo.Id;
      this.Campo2Control.setValue(this.periodoMultiple, { emitEvent: false });
      if (!this.selectMultipleNivel) { this.loadInscritos(); }
    }
  }

  selectPeriodo() {
    this.selectednivel = undefined;
    this.proyectos_selected = undefined;
    this.periodoMultiple = undefined;
    this.proyectos = [];
    this.Campo1Control.reset(null, { emitEvent: false });
    this.Campo2Control.reset(null, { emitEvent: false });
    this.mostrarConteos = false;
    this.updateNextSelectAvailability();
  }

  changePeriodo() {
    this.CampoControl.setValue(null);
    this.Campo1Control.setValue(null);
    this.Campo2Control.setValue(null);
    this.updateNextSelectAvailability();
  }

  loadLevel() {
    this.projectService.get("nivel_formacion?query=codigo_abreviacion:POS&limit=0").subscribe(
      (response: any) => {
        if (response !== null || response !== undefined) {
          this.nivel_load = <any>response;
          if (window.localStorage.getItem("Nivel")) {
            window.localStorage.removeItem("Nivel");
            window.localStorage.removeItem("IdProyecto");
          }
        }
      },
      (error) => {
        this.popUpManager.showErrorToast(
          this.translate.instant("ERROR.general")
        );
      }
    );
  }

  filtrarProyecto(proyecto: any) {
    if (this.selectednivel === proyecto["NivelFormacionId"]["Id"]) {
      return true;
    }
    if (proyecto["NivelFormacionId"]["NivelFormacionPadreId"] !== null) {
      if (
        proyecto["NivelFormacionId"]["NivelFormacionPadreId"]["Id"] ===
        this.selectednivel
      ) {
        return true;
      } else {
        return false;
      }
    } else {
      return false;
    }
  }

  onPeriodoChange(nivelSeleccionado: any) {
    // const nivelDoctorado = this.nivel_load.find(
    //   (nivel: any) => nivel.Nombre === "Doctorado"
    // );
    // this.nivelEsDoctorado = nivelDoctorado.Id === nivelSeleccionado;
    this.selectMultipleNivel = this.nivelEsDoctorado;
    this.mostrarBoton = this.nivelEsDoctorado;
    this.mostrarMensajeInicial = this.nivelEsDoctorado;
    this.proyectos_selected = undefined;
    this.periodoMultiple = undefined;
    this.proyectos = [];
    this.Aspirantes = [];
    this.mostrarConteos = false;
    this.nombresPeriodos = "";
    this.Campo1Control.reset(null, { emitEvent: false });
    this.Campo2Control.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
    this.loadProyectos();
  }

  onProyectoChange() {
    this.periodoMultiple = undefined;
    this.mostrarConteos = false;
    this.nombresPeriodos = "";
    this.Campo2Control.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();

    if (this.proyectos_selected) {
      this.consultarPeriodosDoctorado(this.proyectos_selected);
    }
  }

  consultarPeriodosDoctorado(idProyecto: number) {
    if (this.nivelEsDoctorado) {
      this.calendarioMidService
        .get(`calendario-proyecto/${idProyecto}`)
        .subscribe(
          (response: any) => {
            const CalendarioId = response.Data.CalendarioId;
            this.eventosService.get(`calendario/${CalendarioId}`).subscribe(
              (response2: any) => {
                const listaPeriodos: number[] = JSON.parse(
                  response2.MultiplePeriodoId
                );
                listaPeriodos.forEach((periodoId) => {
                  this.parametrosService
                    .get(`periodo/${periodoId}`)
                    .subscribe((response3: any) => {
                      this.nombresPeriodos =
                        this.nombresPeriodos + response3.Data.Nombre + ", ";
                    });
                });
              },
              (error: any) => {
                this.popUpManager.showErrorAlert(
                  this.translate.instant("calendario.sin_calendario") +
                  ". " +
                  this.translate.instant("GLOBAL.comunicar_OAS_error")
                );
              }
            );
          },
          (error: any) => {
            this.popUpManager.showErrorAlert(
              this.translate.instant("calendario.sin_calendario") +
              ". " +
              this.translate.instant("GLOBAL.comunicar_OAS_error")
            );
          }
        );
    }
  }

  loadProyectos() {
    this.dataSource = new MatTableDataSource();
    this.Aspirantes = [];
    this.proyectos_selected = undefined;
    this.periodoMultiple = undefined;
    this.Campo1Control.reset(null, { emitEvent: false });
    this.Campo2Control.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
    if (!Number.isNaN(this.selectednivel)) {
      this.projectService
        .get("proyecto_academico_institucion?limit=0")
        .subscribe(
          (response: any) => {
            this.autenticationService.getRole().then((rol: any) => {
              
              let r = rol.find(
                (role: any) =>
                  role == "ADMIN_SGA" ||
                  role == "VICERRECTOR" ||
                  role == "ASESOR_VICE"
              ); // rol admin o vice
              if (r) {      
                this.proyectos = <any[]>(
                  response.filter((proyecto: any) =>
                    this.filtrarProyecto(proyecto)
                  )
                );

                if (window.localStorage.getItem("IdProyecto")) {
                  const idProyecto = window.localStorage.getItem("IdProyecto");
                  const proyecto = this.proyectos.find(
                    (p: any) => p.Id == idProyecto
                  );
                  if (proyecto) {
                    this.proyectos_selected = proyecto.Id;
                    this.Campo1Control.setValue(this.proyectos_selected, {
                      emitEvent: false,
                    });
                    this.updateNextSelectAvailability();
                    this.loadInscritos();
                  }
                }
                window.localStorage.removeItem("IdProyecto");
                this.updateNextSelectAvailability();
              } else {
                const id_tercero = this.userService.getPersonaId();
                this.sgaMiAdmisiones
                  .get<RespFormat<DependenciasVinculacionTercero>>("admision/dependencia_vinculacion_tercero/" + id_tercero)
                  .subscribe(
                    (respDependencia) => {
                      const dependencias = respDependencia.Data.DependenciaId;
                      this.proyectos = <any[]>(
                        response.filter((proyecto: any) =>
                          dependencias.includes(proyecto.DependenciaId)
                        )
                      );
                      if (dependencias.length > 1) {
                        this.popUpManager.showAlert(
                          this.translate.instant("GLOBAL.info"),
                          this.translate.instant(
                            "admision.multiple_vinculacion"
                          )
                        ); //+". "+this.translate.instant('GLOBAL.comunicar_OAS_error'));
                        //this.proyectos.forEach(p => { p.Id = undefined })
                      }
                      this.updateNextSelectAvailability();
                    },
                    (error: any) => {
                      this.popUpManager.showErrorAlert(
                        this.translate.instant(
                          "admision.no_vinculacion_no_rol"
                        ) +
                        ". " +
                        this.translate.instant("GLOBAL.comunicar_OAS_error")
                      );
                    }
                  );
              }
            });
          },
          (error) => {
            this.popUpManager.showErrorToast(
              this.translate.instant("ERROR.general")
            );
          }
        );
    }
  }

  loadInscritos() {
    if (!this.acceso.validar('ver_evaluacion_documentos_inscritos') || this.loading || !this.proyectos_selected || !this.Campo2Control.value) return;
    const revision = this.revisionFiltros;
    this.mostrarConteos = false;
    if (this.selectMultipleNivel) {
      let selectPeriodo: any[] = this.periodoMultiple;
      this.Aspirantes = [];
      this.loading = true;
      this.dataSource = new MatTableDataSource();
      selectPeriodo.forEach(async (periodo: any, i) => {
        await this.sgaMiAdmisiones
          .get(
            "admision/aspirantespor?id_periodo=" +
            periodo +
            "&id_proyecto=" +
            this.proyectos_selected +
            "&tipo_lista=1"
          )
          .subscribe(
            (response: any) => {
              if (!this.contextoVigente(revision)) { return; }
              if (response.Success == true && response.Status == 200) {
                response.Data.forEach((aspirante: any) => {
                  aspirante.IdPeriodo = periodo;
                });
                this.Aspirantes.push(...response.Data);

                if (i == selectPeriodo.length - 1) {
                  this.cantidad_inscritos = this.Aspirantes.filter(
                    (aspirante: any) => aspirante.Estado == "INSCRITO"
                  ).length;
                  this.cantidad_inscritos_obs = this.Aspirantes.filter(
                    (aspirante: any) =>
                      aspirante.Estado == "INSCRITO con Observación"
                  ).length;
                  this.cantidad_admitidos = this.Aspirantes.filter(
                    (aspirante: any) => aspirante.Estado == "ADMITIDO"
                  ).length;
                  this.cantidad_aspirantes =
                    this.cantidad_inscritos +
                    this.cantidad_inscritos_obs +
                    this.cantidad_admitidos;
                  this.dataSource = new MatTableDataSource(this.Aspirantes);
                  setTimeout(() => {
                    this.dataSource.paginator = this.paginator;
                    this.dataSource.sort = this.sort;
                  }, 300);
                  this.loading = false;
                  this.mostrarConteos = true;
                }
              }
            },
            (error: HttpErrorResponse) => {
              // ? No es error simplemente no había inscritos para ese periodo
            }
          );
      });
    } else {
      this.loading = true;
      this.dataSource = new MatTableDataSource();
      this.Aspirantes = [];
      this.sgaMiAdmisiones
        .get(
          "admision/aspirantespor?id_periodo=" +
          this.Campo2Control.value +
          "&id_proyecto=" +
          this.proyectos_selected +
          "&tipo_lista=1"
        )
        .subscribe(
          (response: any) => {
            if (!this.contextoVigente(revision)) { return; }
            if (response.Success == true && response.Status == 200) {
              this.Aspirantes = response.Data;
              this.Aspirantes.forEach((aspirante: any) => {
                aspirante.IdPeriodo = this.Campo2Control.value;
              });
              this.cantidad_inscritos = this.Aspirantes.filter(
                (aspirante: any) => aspirante.Estado == "INSCRITO"
              ).length;
              this.cantidad_inscritos_obs = this.Aspirantes.filter(
                (aspirante: any) =>
                  aspirante.Estado == "INSCRITO con Observación"
              ).length;
              this.cantidad_admitidos = this.Aspirantes.filter(
                (aspirante: any) => aspirante.Estado == "ADMITIDO"
              ).length;
              this.cantidad_aspirantes =
                this.cantidad_inscritos +
                this.cantidad_inscritos_obs +
                this.cantidad_admitidos;
              this.dataSource = new MatTableDataSource(this.Aspirantes);
              setTimeout(() => {
                this.dataSource.paginator = this.paginator;
                this.dataSource.sort = this.sort;
              }, 300);
              this.loading = false;
              this.mostrarConteos = true;
            }
          },
          (error: HttpErrorResponse) => {
            this.loading = false;
            this.mostrarConteos = false;
            Swal.fire({
              icon: "warning",
              title: this.translate.instant("admision.titulo_no_aspirantes"),
              text: this.translate.instant("admision.error_no_aspirantes"),
              confirmButtonText: this.translate.instant("GLOBAL.aceptar"),
            });
          }
        );
    }

    /* this.inscripcionService.get('inscripcion?query=EstadoInscripcionId__Id:5,ProgramaAcademicoId:' +
      this.proyectos_selected + ',PeriodoId:' + this.periodo.Id +
      '&sortby=Id&order=asc').subscribe(
        (response: any) => {
          if (Object.keys(response[0]).length !== 0) {
            const data = <Array<any>>response;
            data.forEach(element => {
              if (element.PersonaId !== undefined) {
                this.tercerosService.get('datos_identificacion?query=TerceroId:' + element.PersonaId).subscribe(
                  (res: any) => {
                    const aspiranteAux = {
                      Credencial: element.Id,
                      Identificacion: res[0].Numero,
                      Nombre: res[0].TerceroId.NombreCompleto,
                      Estado: element.EstadoInscripcionId.Nombre,
                    }
                    this.Aspirantes.push(aspiranteAux);
                    this.dataSource.load(this.Aspirantes);
                  },
                  error => {
                    this.popUpManager.showErrorToast(this.translate.instant('admision.error_cargar'));

                  },
                );
              }
            });
          } else {
            Swal.fire({
              icon: 'warning',
              title: this.translate.instant('admision.titulo_no_aspirantes'),
              text: this.translate.instant('admision.error_no_aspirantes'),
              confirmButtonText: this.translate.instant('GLOBAL.aceptar'),
            });
          }
        },
        error => {
          this.popUpManager.showErrorToast(this.translate.instant('admision.error_cargar'));
        },
      ); */
  }

  activateTab() {
    if (this.guardandoRevision || this.notificando) return;
    this.revisionFiltros++;
    this.dialogoRevision?.close();
    this.loading = false;
    this.showProfile = true;
  }

  loadPerfil(event: any) {
    if (!this.acceso.validar('ver_evaluacion_documentos_inscritos') || this.guardandoRevision || this.notificando
      || !this.Aspirantes.includes(event.data)) return;
    const revision = ++this.revisionFiltros;
    this.aspirante = event.data;
    const periodoIdSeleccionado = this.selectMultipleNivel
      ? this.aspirante?.IdPeriodo || this.Campo2Control.value
      : this.Campo2Control.value;
    this.periodoSeleccionadoId = periodoIdSeleccionado
      ? Number(periodoIdSeleccionado)
      : Number(this.periodo?.Id);
    const periodoEncontrado = this.periodos.find(
      (p: any) => Number(p.Id) === this.periodoSeleccionadoId
    );
    this.periodoSeleccionadoNombre = periodoEncontrado?.Nombre || this.periodo?.Nombre || "";

    this.tercerosService
      .get(
        "datos_identificacion?query=Activo:true,numero:" +
        event.data.Identificacion
      )
      .subscribe(
        (response: any) => {
          if (!this.contextoVigente(revision)) return;
          this.projectService
            .get("proyecto_academico_institucion/" + this.proyectos_selected)
            .subscribe(
              (res: any) => {
                if (!this.contextoVigente(revision)) return;
                this.proyecto = res;
                this.inscripcion_id = event.data["Credencial"];
                this.inscripcionService
                  .get("inscripcion?query=Id:" + this.inscripcion_id)
                  .subscribe(
                    // (resp: any[]) => {
                    (resp: any = []) => {
                      if (!this.contextoVigente(revision)) return;
                      this.inscripcionInfo = resp[0];
                      this.evaluacionInscripcionService
                        .get(
                          "tags_por_dependencia?query=Activo:true,PeriodoId:" +
                          this.periodoSeleccionadoId +
                          ",DependenciaId:" +
                          this.proyectos_selected +
                          ",TipoInscripcionId:" +
                          resp[0].TipoInscripcionId.Id
                        )
                        .subscribe(
                          (respSuite: any) => {
                            if (!this.contextoVigente(revision)) return;
                            if (
                              respSuite != null &&
                              respSuite.Status == "200"
                            ) {
                              if (Object.keys(respSuite.Data[0]).length > 0) {
                                this.tagsObject = JSON.parse(
                                  respSuite.Data[0].ListaTags
                                );

                                let TercerosAsociadoInscripcion = 0;
                                for (let i = 0; i < response.length; i++) {
                                  if (
                                    this.inscripcionInfo.PersonaId ==
                                    response[i].TerceroId.Id
                                  ) {
                                    TercerosAsociadoInscripcion =
                                      response[i].TerceroId.Id;
                                    break;
                                  }
                                }
                                if (TercerosAsociadoInscripcion == 0) {
                                  console.warn(
                                    "PersonaId not found: ",
                                    this.inscripcionInfo.PersonaId
                                  );
                                  this.popUpManager.showPopUpGeneric(
                                    this.translate.instant(
                                      "ERROR.titulo_generico"
                                    ),
                                    this.translate.instant(
                                      "ERROR.sin_informacion_en"
                                    ) +
                                    ': "inscripcion.PersonaId".<br><br>' +
                                    this.translate.instant(
                                      "ERROR.persiste_error_comunique_OAS"
                                    ),
                                    MODALS.ERROR,
                                    false
                                  );
                                }

                                this.info_persona_id =
                                  TercerosAsociadoInscripcion;
                                this.pivotDocument.updateInfo({
                                  TerceroId: TercerosAsociadoInscripcion,
                                  IdInscripcion: event.data["Credencial"],
                                  ProgramaAcademicoId:
                                    this.proyectos_selected.toString(),
                                  ProgramaAcademico: res.Nombre,
                                  IdPeriodo: this.periodoSeleccionadoId,
                                });
                                sessionStorage.setItem(
                                  "TerceroId",
                                  TercerosAsociadoInscripcion.toString()
                                );
                                sessionStorage.setItem(
                                  "IdInscripcion",
                                  event.data["Credencial"]
                                );
                                sessionStorage.setItem(
                                  "ProgramaAcademicoId",
                                  this.proyectos_selected.toString()
                                );
                                sessionStorage.setItem(
                                  "ProgramaAcademico",
                                  res.Nombre
                                );
                                sessionStorage.setItem(
                                  "IdPeriodo",
                                  String(this.periodo?.Id)
                                );
                                sessionStorage.setItem(
                                  "PeriodoNombre",
                                  this.periodoSeleccionadoNombre
                                );
                                sessionStorage.setItem(
                                  "IdTipoInscripcion",
                                  resp[0].TipoInscripcionId.Id
                                );
                                this.showProfile = false;
                              } else {
                                this.popUpManager.showAlert(
                                  this.translate.instant(
                                    "inscripcion.preinscripcion"
                                  ),
                                  this.translate.instant(
                                    "admision.no_tiene_suite"
                                  )
                                );
                              }
                            } else {
                              this.popUpManager.showAlert(
                                this.translate.instant(
                                  "inscripcion.preinscripcion"
                                ),
                                this.translate.instant(
                                  "admision.no_tiene_suite"
                                )
                              );
                            }
                          },
                          (error: HttpErrorResponse) => {
                            this.popUpManager.showErrorToast(
                              this.translate.instant("admision.error_cargar")
                            );
                          }
                        );
                    },
                    (error) => {
                      this.popUpManager.showErrorToast(
                        this.translate.instant("admision.error_cargar")
                      );
                    }
                  );
              },
              (error) => {
                this.popUpManager.showErrorToast(
                  this.translate.instant("admision.error_cargar")
                );
              }
            );
        },
        (error) => {
          this.popUpManager.showErrorToast(
            this.translate.instant("admision.error_cargar")
          );
        }
      );
  }

  createTable() {
    this.settings = {
      columns: {
        Credencial: {
          title: this.translate.instant("admision.credencial"),
          width: "20%",
          editable: false,
        },
        Identificacion: {
          title: this.translate.instant("admision.id"),
          width: "20%",
          editable: false,
        },
        Nombre: {
          title: this.translate.instant("admision.nombre"),
          width: "35%",
          editable: false,
        },
        Estado: {
          title: this.translate.instant("admision.estado"),
          width: "20%",
          editable: false,
        },
      },
      mode: "external",
      filter: false,
      actions: {
        add: false,
        edit: false,
        delete: false,
        position: "right",
        columnTitle: this.translate.instant("GLOBAL.acciones"),
        custom: [
          {
            name: "view",
            title:
              '<i class="nb-search" title="' +
              this.translate.instant("admision.tooltip_ver_registro") +
              '"></i>',
          },
        ],
      },
    };
  }

  revisarDocumento(doc: any) {
    if (!this.acceso.validar('ver_evaluacion_documentos_inscritos') || this.showProfile
      || !this.inscripcionInfo || this.guardandoRevision || this.notificando || this.dialogoRevision) return;
    const revision = this.revisionFiltros;
    this.folderTagtoReload = "";
    this.dialogoRevision = this.dialog.open(DialogoDocumentosComponent, {
      width: '1600px', height: '750px',
      data: { documento: doc, acceso: this.acceso },
    });
    this.dialogoRevision.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(data => {
      this.dialogoRevision = undefined;
      if (data && !doc.observando) void this.guardarRevisionDocumento(doc, data, revision);
    });
  }

  private async guardarRevisionDocumento(doc: any, data: any, revision: number) {
    if (!this.contextoVigente(revision) || this.guardandoRevision || this.notificando
      || !this.acceso.validar('guardar_revision_documentos_inscritos')) return;
    this.guardandoRevision = true;
    try {
      const documento: any = await firstValueFrom(this.documentoService.get('documento/' + doc.DocumentoId));
      if (!this.contextoVigente(revision) || !this.puedeGuardar) return;
      documento.Metadatos = JSON.stringify({ ...JSON.parse(documento.Metadatos), ...data.metadata });
      await firstValueFrom(this.documentoService.put('documento', documento));
      if (!this.contextoVigente(revision) || !this.puedeGuardar) return;
      this.folderTagtoReload = data.folderOrTag;
      if (!data.metadata.aprobado && data.metadata.observacion !== '') {
        this.inscripcionInfo.EstadoInscripcionId.Id = 6; // INSCRITO con Observación
        this.inscripcionInfo.TerceroId = this.info_persona_id;
        await firstValueFrom(this.inscripcionesMidService.post('inscripciones/actualizar-inscripcion', this.inscripcionInfo));
      }
      if (this.contextoVigente(revision)) this.popUpManager.showSuccessAlert(this.translate.instant('admision.registro_exito'));
    } catch {
      this.popUpManager.showErrorToast(this.translate.instant('admision.error_cargar'));
    } finally {
      this.guardandoRevision = false;
    }
  }

  async notificarObservaciones(archivos: any) {
    if (!this.acceso.validar('ver_evaluacion_documentos_inscritos')
      || !this.acceso.validar('notificar_observaciones_documentos_inscritos')
      || this.showProfile || this.notificando || this.guardandoRevision) return;
    const revision = this.revisionFiltros;
    this.notificando = true;
    try {
      this.getNombreRevisor();
      this.getTelefonoDependencia();
      this.observacionesDoc = archivos.filter((doc: any) => doc.aprobado === 'No aprobado')
        .map((doc: any, i: number) => ({ numero: String(i + 1), documento: doc.grupoDoc + ' - ' + doc.nombreDocumento, observacion: doc.observacion }));
      if (!this.observacionesDoc.length) {
        this.popUpManager.showAlert(this.translate.instant('admision.titulo_sin_observaciones'), this.translate.instant('admision.error_sin_observaciones'));
        return;
      }
      const hoy = new Date();
      const options: Intl.DateTimeFormatOptions = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
      const fecha_format = hoy.toLocaleDateString('es-ES', options).split(',')[1].replace(' ', '').split('de');
      const resp: any = await firstValueFrom(this.inscripcionesMidService.get('inscripciones/informacion-complementaria/tercero/' + this.info_persona_id));
      if (!this.contextoVigente(revision) || !this.puedeNotificar) return;
      if (Number(resp.Status) !== 200 || !resp.Data?.[0]) throw new Error('Información de contacto no disponible');
      const info = resp.Data[0];
      const correos = [info.Correo, info.CorreoAlterno].filter(Boolean);
      if (!correos.length) throw new Error('Correo no disponible');
      const body = {
        Source:
          "Notificacion test <notificaciones_sga_test@udistrital.edu.co>",
        Template: "TEST_SGA_inscripcion-observaciones",
        Destinations: [
          {
            Destination: {
              ToAddresses: correos,
            },
            ReplacementTemplateData: {
              periodo: this.periodo.Nombre,
              dia: fecha_format[0],
              mes: fecha_format[1],
              anio: fecha_format[2],
              nombre_estudiante: this.aspirante.Nombre,
              observaciones: this.observacionesDoc,
              nombre_revisor: this.nombreRevisor,
              cargo_revisor:
                "Asistente programa curricular - " +
                this.proyecto.Nombre,
              dependencia_revisor: this.proyecto.Nombre,
              telefono_revisor: this.telefonoDep,
            },
          },
        ],
        DefaultTemplateData: {
          periodo: "escogido",
          dia: fecha_format[0],
          mes: fecha_format[1],
          anio: fecha_format[2],
          nombre_estudiante: "Aspirante",
          observaciones: [],
          nombre_revisor: "",
          cargo_revisor: "",
          dependencia_revisor: "",
          telefono_revisor: "",
        },
      };


      if (!this.contextoVigente(revision) || !this.puedeNotificar) return;
      await firstValueFrom(this.notificacionesMidService.post('email/enviar_templated_email', body));
      if (this.contextoVigente(revision)) {
        this.popUpManager.showAlert(this.translate.instant('admision.titulo_notificacion_success'), this.translate.instant('admision.desc_notificacion_success'));
      }
    } catch {
      this.popUpManager.showErrorAlert(this.translate.instant('admision.desc_notificacion_error'));
    } finally {
      this.notificando = false;
    }
  }

  getNombreRevisor() {
    this.tercerosService
      .get("tercero?query=Id:" + this.userService.getPersonaId())
      .subscribe(
        (res: any) => {
          // if (res !== null) {
          if (Object.keys(res[0]).length > 0) {
            const data = <Tercero>res[0];
            this.nombreRevisor = data.NombreCompleto;
          }
        },
        (error: HttpErrorResponse) => { }
      );
  }

  getTelefonoDependencia() {
    var telefono = "";
    this.oikosService
      .get("dependencia?query=id:" + this.proyecto.DependenciaId)
      .subscribe(
        (res: any) => {
          // if (res !== null) {
          if (res.length != 0) {
            if (Object.keys(res[0]).length > 0) {
              this.telefonoDep = res[0].TelefonoDependencia;
            }
          }
        },
        (error: HttpErrorResponse) => { }
      );
  }
}
