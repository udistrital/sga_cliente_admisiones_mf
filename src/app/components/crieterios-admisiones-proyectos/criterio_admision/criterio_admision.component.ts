import { inject } from '@angular/core';
import { AccesoConfiguracionAdmisionService, PERMISOS_CONFIGURACION } from 'src/app/services/acceso-configuracion-admision.service';
import { Criterio } from "src/app/models/admision/criterio";
import { Component, OnChanges } from "@angular/core";
import { Input, Output, EventEmitter } from "@angular/core";
import { TranslateService, LangChangeEvent } from "@ngx-translate/core";
import { UtilidadesService } from "src/app/services/utilidades.service";
import { UserService } from "src/app/services/users.service";
import { ParametrosService } from "src/app/services/parametros.service";
import { HttpErrorResponse } from "@angular/common/http";
import { Inscripcion } from "../../../models/inscripcion/inscripcion";
// @ts-ignore
import Swal from "sweetalert2/dist/sweetalert2";
import {
  FormControl,
  Validators,
  FormGroup,
  FormBuilder,
} from "@angular/forms";
import { EvaluacionInscripcionService } from "src/app/services/evaluacion_inscripcion.service";
import { ProyectoAcademicoService } from "src/app/services/proyecto_academico.service";
import { PopUpManager } from "../../../managers/popUpManager";
import { ImplicitAutenticationService } from "src/app/services/implicit_autentication.service";
import { MatTableDataSource } from "@angular/material/table";
import { OikosService } from "src/app/services/oikos.service";
import { forEach } from "lodash";
import { SgaAdmisionesMid } from "src/app/services/sga_admisiones_mid.service";
import { MatDialog } from "@angular/material/dialog";
import { SubcriteriosDialogComponent } from "../subcriterios-dialog/subcriterios-dialog.component";
import { DependenciasVinculacionTercero } from "src/app/models/admision/dependencia_vinculacion_tercero";
import { RespFormat } from "src/app/models/respuesta/response-format";

import { aplicarPuntajeMinimo, asignacionesADesactivar, leerExamenEstado, leerPorcentajeEspecifico, puntajeMinimoValido } from './criterio-admision.util';
import { SeleccionPrograma } from 'src/app/models/proyecto_academico/filtros-programa.models';

@Component({
    selector: "criterio-admision",
    templateUrl: "./criterio_admision.component.html",
    styleUrls: ["./criterio_admision.component.scss"],
    standalone: false
})
export class CriterioAdmisionComponent implements OnChanges {
  readonly acceso = inject(AccesoConfiguracionAdmisionService).crear(PERMISOS_CONFIGURACION.criteriosProyecto);
  @Input("criterios_select")
  set name(inscripcion_id: number) {
    this.inscripcion_id = inscripcion_id;

    if (this.inscripcion_id === 0 || this.inscripcion_id.toString() === "0") {
      this.selectedValue = undefined;
      window.localStorage.setItem("programa", this.selectedValue);
    }
    if (
      this.inscripcion_id !== undefined &&
      this.inscripcion_id !== 0 &&
      this.inscripcion_id.toString() !== "" &&
      this.inscripcion_id.toString() !== "0"
    ) {
    }
  }

  @Output() eventChange = new EventEmitter();
  @Output("result") result: EventEmitter<any> = new EventEmitter();

  ofertarOpcion2!: FormGroup;
  ofertarOpcion3!: FormGroup;
  opciones: FormGroup[] = [];

  inscripcion_id!: number;
  info_persona_id!: string | null;
  info_ente_id!: number;
  estado_inscripcion!: number;
  info_info_persona: any;
  usuariowso2: any;
  datos_persona: any;
  inscripcion!: Inscripcion;
  preinscripcion!: boolean;
  step = 0;
  cambioTab = 0;
  nForms!: number;
  SelectedTipoBool: boolean = true;
  info_inscripcion: any;
  facultad: any;
  facultades: any[] = [];
  proyectosFilteredFacultad!: any[];
  criterioEsExamenEstado: boolean = false;
  valorMinimo: any = 0;
  vigencia: any = 0
  validarExistenciaExamenEstado: boolean = false;
  readonly minimoErrorMatcher = { isErrorState: () => !this.puntajeMinimoValido };

  percentage_info: number = 0;
  percentage_acad: number = 0;
  percentage_expe: number = 0;
  percentage_proy: number = 0;
  percentage_prod: number = 0;
  percentage_desc: number = 0;
  percentage_docu: number = 0;
  percentage_total: number = 0;

  total: boolean = false;

  percentage_tab_info: any;
  percentage_tab_expe = [];
  percentage_tab_acad: any;
  proyectos: any;
  criterios: any;
  periodos: any = [];

  show_icfes = false;
  show_profile = false;
  show_expe = false;
  show_acad = false;

  info_persona!: boolean;
  loading: boolean = false;
  ultimo_select!: number;
  button_politica: boolean = true;
  programa_seleccionado: any;
  viewtag: any;
  selectedValue: any;
  selectedTipo: any;
  proyectos_selected!: any;
  criterio_selected!: any;
  selectTipoIcfes: any;
  selectTipo: any;
  selectTipoEntrevista: any;
  selectTipoPrueba: any;
  selectTabView: any;
  tag_view_posg!: boolean;
  tag_view_pre!: boolean;
  selectprograma: boolean = true;
  selectcriterio: boolean = true;
  periodo: any;
  selectednivel: any;

  settings: any;
  settingsSubcriterio: any;
  dataSourceColumns = ["criterio", "porentaje", "acciones"];
  dataSource!: MatTableDataSource<any>;
  porcentajeCriterioTable: boolean = false;
  porcentajeSubcriterioTable: boolean = false;
  data: any[] = [];
  dataSubcriterios: any[] = [];
  porcentajeTotal: number = 0;
  porcentajeSubcriterioTotal: number = 0;
  requisitoId!: number | undefined;
  areas: any;
  criteriosAreas: any;

  numeroOpciones: any;

  CampoControl = new FormControl(null, [Validators.required]);
  Campo1Control = new FormControl(null, [Validators.required]);
  Campo2Control = new FormControl([], [Validators.required]);
  Campo3Control = new FormControl("", [Validators.required]);
  constructor(
    private popUpManager: PopUpManager,
    private projectService: ProyectoAcademicoService,
    private translate: TranslateService,
    private userService: UserService,
    private parametrosService: ParametrosService,
    private evaluacionService: EvaluacionInscripcionService,
    private sgaMidAdmisiones: SgaAdmisionesMid,
    private autenticationService: ImplicitAutenticationService,
    private oikosService: OikosService,
    private builder: FormBuilder,
    private dialog: MatDialog
  ) {
    this.translate = translate;
    this.translate.onLangChange.subscribe((event: LangChangeEvent) => { });
    // this.dataSource = new LocalDataSource();
    this.ofertarOpcion2 = this.builder.group({
      opcion: [false, Validators.required],
    });
    this.ofertarOpcion3 = this.builder.group({
      opcion: [false, Validators.required],
    });
    this.total = true;
    this.data = [];
    this.porcentajeTotal = 0;
    this.porcentajeSubcriterioTotal = 0;
    this.loadData();
    this.loadCriterios();
    this.updateNextSelectAvailability();
  }

  loadNumeroOpciones() {
    this.opciones = [];
    this.parametrosService
      .get("parametro?query=CodigoAbreviacion:OPREGRADO,Activo:true")
      .subscribe((response: any) => {
        this.parametrosService
          .get(
            "parametro_periodo?query=Activo:true,PeriodoId:" +
            this.periodo.Id
          )
          .subscribe(
            (response: any) => {
              if (
                response.Data[0].Valor !== undefined &&
                response.Data[0].Valor !== null
              ) {
                const valorObj = JSON.parse(response.Data[0].Valor);
                const valor = valorObj.Valor;
                this.numeroOpciones = parseInt(valor);
                this.generateCheckboxes(this.numeroOpciones - 1);
              }
            },
            (error) => {
              this.popUpManager.showErrorToast(
                this.translate.instant("ERROR.general")
              );
            }
          );
      });
  }

  generateCheckboxes(count: number): void {
    for (let i = 0; i < count; i++) {
      this.opciones.push(this.createCheckbox());
    }
  }

  createCheckbox(): FormGroup {
    return this.builder.group({
      opcion: [false, Validators.required],
    });
  }

  async loadData() {
    try {
      this.info_persona_id = this.userService.getId();

      await this.cargarPeriodo();
    } catch (error: any) {
      Swal.fire({
        icon: "error",
        title: error.status + "",
        text: this.translate.instant("inscripcion.error_cargar_informacion"),
        confirmButtonText: this.translate.instant("GLOBAL.aceptar"),
      });
    }
  }

  buttonedit(row: any): void {
    row.mostrarBotones = !row.mostrarBotones;
  }

  cargarPeriodo() {
    return new Promise((resolve, reject) => {
      this.parametrosService
        .get("periodo?query=CodigoAbreviacion:PA&sortby=InicioVigencia,Id&order=desc,desc&limit=0")
        .subscribe(
          (res: any) => {
            const r = <any>res;
            if (res !== null && r.Status === "200") {
              this.periodo = res.Data.find((p: any) => p.Activo);
              this.updateNextSelectAvailability();
              window.localStorage.setItem(
                "IdPeriodo",
                String(this.periodo["Id"])
              );
              resolve(this.periodo);
              const periodos = <any[]>res["Data"];
              periodos.forEach((element: any) => {
                this.periodos.push(element);
              });
              this.loadNumeroOpciones();
            }
          },
          (error: HttpErrorResponse) => {
            reject(error);
          }
        );
    });
  }

  private revisionFiltros = 0;
  seleccionFiltros: SeleccionPrograma | null = null;

  seleccionarPrograma(seleccion: SeleccionPrograma) {
    this.seleccionFiltros = seleccion;
    this.revisionFiltros++;
    const cambioPeriodo = this.periodo?.Id !== seleccion.periodo?.Id;
    this.periodo = seleccion.periodo;
    this.resetSelectsFrom(1);
    this.selectednivel = seleccion.nivel?.Id;
    this.facultad = seleccion.facultad?.Id;
    this.proyectos_selected = seleccion.programa?.Id;
    this.proyectos = seleccion.programa ? [seleccion.programa] : [];
    this.updateNextSelectAvailability();
    if (cambioPeriodo && this.periodo) { this.loadNumeroOpciones(); }
    if (seleccion.programa) { this.onProyectoChange(); }
  }

  selectPeriodo() {
    this.resetSelectsFrom(1);
    this.loadNumeroOpciones();
  }

  onNivelChange() {
    this.resetSelectsFrom(2);
    if (this.selectednivel) {
      this.loadProyectos();
    }
  }

  onFacultadChange() {
    this.resetSelectsFrom(3);
    if (this.facultad) {
      this.filtrarPorFacultades(this.facultad);
    }
  }

  onProyectoChange() {
    this.resetSelectsFrom(4);
    if (this.proyectos_selected) {
      this.activeCriterios();
    }
  }

  onCriteriosChange() {
    if (!this.acceso.validar('asignar_criterios_admision')) return;
    this.viewtab();
  }

  private resetSelectsFrom(changedSelect: number) {
    if (changedSelect < 2) {
      this.selectednivel = undefined;
      this.CampoControl.reset(null, { emitEvent: false });
      this.proyectos = [];
    }

    if (changedSelect < 3) {
      this.facultad = undefined;
    }

    if (changedSelect < 4) {
      this.proyectos_selected = undefined;
      this.proyectosFilteredFacultad = [];
      this.Campo1Control.reset(null, { emitEvent: false });
    }

    if (changedSelect < 5) {
      this.resetCriteriosState();
    }

    this.updateNextSelectAvailability();
  }

  private updateNextSelectAvailability() {
    if (this.periodo) {
      this.CampoControl.enable({ emitEvent: false });
    } else {
      this.CampoControl.disable({ emitEvent: false });
    }

    if (this.facultad) {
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

  private resetCriteriosState() {
    this.selectcriterio = true;
    this.selectTipo = false;
    this.criterio_selected = [];
    this.data = [];
    this.dataSubcriterios = [];
    this.porcentajeTotal = 0;
    this.porcentajeSubcriterioTotal = 0;
    this.criterioEsExamenEstado = false;
    this.validarExistenciaExamenEstado = false;
    this.valorMinimo = 0;
    this.vigencia = 0;
    this.ofertarOpcion2.controls["opcion"].setValue(false);
    this.ofertarOpcion3.controls["opcion"].setValue(false);
    this.Campo2Control.reset([], { emitEvent: false });

    if (this.dataSource) {
      this.dataSource.data = [];
    }
  }

  setPercentage_info(number: any, tab: string | number) {
    this.percentage_tab_info[tab] = (number * 100) / 2;
    this.percentage_info = Math.round(
      UtilidadesService.getSumArray(this.percentage_tab_info)
    );
    this.setPercentage_total();
  }

  setPercentage_acad(number: any, tab: any) {
    this.percentage_tab_acad[tab] = (number * 100) / 2;
    this.percentage_acad = Math.round(
      UtilidadesService.getSumArray(this.percentage_tab_acad)
    );
    this.setPercentage_total();
  }
  setPercentage_total() {
    this.percentage_total =
      Math.round(UtilidadesService.getSumArray(this.percentage_tab_info)) / 2;
    this.percentage_total +=
      Math.round(UtilidadesService.getSumArray(this.percentage_tab_acad)) / 4;
    if (this.info_inscripcion !== undefined) {
      if (this.info_inscripcion.EstadoInscripcionId.Id > 1) {
        this.percentage_total = 100;
      }
      if (this.percentage_total >= 100) {
        if (this.info_inscripcion.EstadoInscripcionId.Id === 1) {
          this.total = false;
        }
      }
    }
  }

  limpiarDatos() {
    this.criterios.forEach((criterio: any) => {
      criterio["Porcentaje"] = 0;
      criterio.Subcriterios.forEach((sub: any) => {
        sub["Porcentaje"] = 0;
      });
    });
  }

  activeCriterios() {
    const revision = this.revisionFiltros;
    if (!this.periodo || !this.selectednivel || !this.facultad || !this.proyectos_selected) {
      this.resetCriteriosState();
      return;
    }

    this.selectcriterio = false;
    this.criterio_selected = [];
    this.limpiarDatos();
    this.evaluacionService
      .get(
        "requisito_programa_academico?query=Activo:true,ProgramaAcademicoId:" +
        this.proyectos_selected +
        ",PeriodoId:" +
        this.periodo.Id
      )
      .subscribe(
        (response) => {
          if (revision !== this.revisionFiltros) { return; }
          const r = <any>response;
          if (r[0].Id !== undefined && r[0] !== "{}" && r.Type !== "error") {
            r.forEach((element: any) => {
              const criterio_aux: any = this.criterios.find(
                (e: any) => e.Id === element.RequisitoId.Id
              );
              // asignación de un criterio desactivado: no se muestra ni se modifica
              if (!criterio_aux) { return; }
              const subcriterios_aux = JSON.parse(
                element.PorcentajeEspecifico
              ).areas;
              criterio_aux["Porcentaje"] = element.PorcentajeGeneral;
              const ofertarOpcion_aux2 = element.OfertarOpcion2;
              const ofertarOpcion_aux3 = element.OfertarOpcion3;

              if (criterio_aux.ExamenEstado) {
                this.leerExamenEstado(element);
              }

              criterio_aux.Subcriterios.forEach((sub: any) => {
                if (subcriterios_aux != undefined) {
                  subcriterios_aux.forEach((sub_aux: any) => {
                    if (sub_aux.Id === sub.Id) {
                      sub["Porcentaje"] = parseInt(sub_aux["Porcentaje"], 10);
                    }
                  });
                }
              });
              this.criterio_selected.push(criterio_aux);
              this.ofertarOpcion2.controls["opcion"].setValue(
                ofertarOpcion_aux2
              );
              this.ofertarOpcion3.controls["opcion"].setValue(
                ofertarOpcion_aux3
              );
            });

            this.Campo2Control.setValue(this.criterio_selected, {
              emitEvent: false,
            });
            // cargar la pantalla no puede desactivar nada: sin criterios vigentes no se guarda
            if (this.criterio_selected.length > 0) {
              this.viewtab();
            } else {
              this.selectTipo = false;
            }
          } else {
            this.criterio_selected = [];
            this.ofertarOpcion2.controls["opcion"].setValue(false);
            this.ofertarOpcion3.controls["opcion"].setValue(false);
            this.valorMinimo = 0;
            this.Campo2Control.setValue(this.criterio_selected, {
              emitEvent: false,
            });
            // this.viewtab();
            this.selectTipo = false;
          }
        },
        (error) => {
          this.popUpManager.showErrorToast(
            this.translate.instant("admision.error_cargar")
          );
        }
      );

    if (this.criterio_selected.length === 0) {
      this.selectTipo = false;
    }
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

  cargarFacultad() {
    return new Promise((resolve, reject) => {
      this.oikosService
        .get("dependencia_tipo_dependencia?query=Activo:true&limit=0")
        .subscribe(
          (response: any) => {
            if (
              response != null &&
              response.Status != "404" &&
              Object.keys(response[0]).length > 0
            ) {
              for (let obj of response) {
                if (obj.TipoDependenciaId.Id == 2) {
                  this.facultades.push(obj.DependenciaId);
                }
              }
              resolve(this.facultades);
            } else {
              reject({ Facultad: "Bad answer" });
            }
          },
          (error: HttpErrorResponse) => {
            reject({ Facultad: error });
          }
        );
    });
  }

  filtrarPorFacultades(selProyecto: any) {
    if (this.proyectos && this.proyectos.length > 0) {
      this.proyectosFilteredFacultad = this.proyectos.filter((proyect: any) => {
        if (proyect.FacultadId == selProyecto) {
          return true;
        } else {
          return false;
        }
      });
    }

    // this.proyecto = undefined;
    // this.tipoInscrip = undefined;
  }

  loadProyectos() {
    this.selectprograma = false;
    this.projectService.get("proyecto_academico_institucion?limit=0").subscribe(
      (res: any) => {
        this.autenticationService.getRole().then(
          // (rol: Array <String>) => {
          (rol: any) => {
            let r = rol.find(
              (role: any) =>
                role == "ADMIN_SGA" ||
                role == "VICERRECTOR" ||
                role == "ASESOR_VICE"
            ); // rol admin o vice
            if (r) {
              this.proyectos = <any[]>(
                res.filter((proyecto: any) => this.filtrarProyecto(proyecto))
              );
            } else {
              const id_tercero = this.userService.getPersonaId();
              this.sgaMidAdmisiones
                .get<RespFormat<DependenciasVinculacionTercero>>("admision/dependencia_vinculacion_tercero/" + id_tercero)
                .subscribe(
                  (respDependencia) => {
                    const dependencias = respDependencia.Data.DependenciaId;
                    this.proyectos = <any[]>(
                      res.filter((proyecto: any) =>
                        dependencias.includes(proyecto.DependenciaId)
                      )
                    );
                    if (dependencias.length > 1) {
                      this.popUpManager.showAlert(
                        this.translate.instant("GLOBAL.info"),
                        this.translate.instant("admision.multiple_vinculacion")
                      ); //+". "+this.translate.instant('GLOBAL.comunicar_OAS_error'));
                      //this.proyectos.forEach(p => { p.Id = undefined })
                    }
                  },
                  (error: any) => {
                    this.popUpManager.showErrorAlert(
                      this.translate.instant("admision.no_vinculacion_no_rol") +
                      ". " +
                      this.translate.instant("GLOBAL.comunicar_OAS_error")
                    );
                  }
                );
            }
          }
        );
      },
      (error: HttpErrorResponse) => {
        Swal.fire({
          icon: "error",
          title: error.status + "",
          text: this.translate.instant("ERROR." + error.status),
          footer:
            this.translate.instant("GLOBAL.cargar") +
            "-" +
            this.translate.instant("GLOBAL.programa_academico"),
          confirmButtonText: this.translate.instant("GLOBAL.aceptar"),
        });
      }
    );
  }

  loadCriterios() {
    this.evaluacionService
      .get("requisito?query=Activo:true&limit=0")
      .subscribe(
        (res: any) => {
          const r = <any>res;
          if (res !== null && r.Type !== "error") {
            this.criterios = <Criterio[]>(
              res.filter((c: any) => c["RequisitoPadreId"] === null)
            );
            this.criterios.forEach((criterio: any) => {
              criterio["Porcentaje"] = 0;
              this.evaluacionService
                .get(
                  "requisito?limit=0&query=Activo:true,RequisitoPadreId.Id:" +
                  criterio.Id
                )
                .subscribe(
                  (response: any) => {
                    if (
                      response.length > 0 &&
                      Object.keys(response[0]).length > 0
                    ) {
                      criterio.Subcriterios = <Criterio[]>response;
                      criterio.Subcriterios.forEach((sub: any) => {
                        sub["Porcentaje"] = 0;
                      });
                    } else {
                      criterio.Subcriterios = [];
                    }
                  },
                  (error) => {
                    criterio.Subcriterios = [];
                    this.popUpManager.showErrorToast(
                      this.translate.instant("admision.error_cargar")
                    );
                  }
                );
            });
          }
        },
        (error: HttpErrorResponse) => {
          Swal.fire({
            icon: "error",
            title: error.status + "",
            text: this.translate.instant("ERROR." + error.status),
            footer:
              this.translate.instant("GLOBAL.cargar") +
              "-" +
              this.translate.instant("GLOBAL.programa_academico"),
            confirmButtonText: this.translate.instant("GLOBAL.aceptar"),
          });
        }
      );
  }

  useLanguage(language: string) {
    this.translate.use(language);
  }

  perfil_editar(event: any): void {
    switch (event) {
      case "info_icfes":
        this.show_icfes = true;
        break;
      case "info_entrevista":
        this.preinscripcion = true;
        break;
      default:
        this.show_icfes = false;
        break;
    }
  }

  ngOnChanges() { }

  viewtab() {
    if (this.criterio_selected.length === 0) {
      this.selectTipo = false;
      this.criterioEsExamenEstado = false;
      this.valorMinimo = 0;
      if (this.acceso.permite('asignar_criterios_admision')) this.guardar({ confirm: false });
    } else {
      this.criterio_selected.forEach((criterio: any) => {
        if (criterio.ExamenEstado) {
          this.validarExistenciaExamenEstado = true;
        }
        criterio["Criterio"] = criterio.Nombre;
        criterio["Porcentaje"] = criterio.Porcentaje;
        criterio.Subcriterios.forEach((subcriterio: any) => {
          subcriterio["Porcentaje"] = subcriterio.Porcentaje;
        });
      });

      if (this.validarExistenciaExamenEstado) {
        this.criterioEsExamenEstado = true;
      } else {
        this.criterioEsExamenEstado = false;
      }
      this.validarExistenciaExamenEstado = false;
      this.selectTipo = true;
      this.data = [];
      // this.dataSource = new LocalDataSource();
      for (let i = 0; i < this.criterio_selected.length; i++) {
        this.createTable(this.criterio_selected[i]);
        this.selectTipoIcfes = true;
      }
      if (this.acceso.permite('asignar_criterios_admision')) this.guardar({ confirm: false });
    }
  }

  createSubCriterios(subcriterios: any) {
    this.dataSubcriterios = [];
    for (let i = 0; i < subcriterios.length; i++) {
      this.dataSubcriterios.push({
        Id: subcriterios[i].Id,
        Criterio: subcriterios[i].Nombre,
        Porcentaje: subcriterios[i].Porcentaje,
        CodigoAbreviacion: subcriterios[i].CodigoAbreviacion,
      });
    }
  }

  createTable(criterio: any) {
    this.data.push({
      Id: criterio.Id,
      Criterio: criterio.Nombre,
      Porcentaje: criterio.Porcentaje,
      Subcriterios: criterio.Subcriterios,
    });

    // this.dataSource.load(this.data);
    this.dataSource = new MatTableDataSource(this.data);
    this.settings = {
      columns: {
        Criterio: {
          title: this.translate.instant("admision.criterio"),
          editable: false,
          filter: false,
          width: "55%",
          valuePrepareFunction: (value: any) => {
            return value;
          },
        },
        Porcentaje: {
          title: this.translate.instant("admision.porcentaje"),
          editable: true,
          filter: false,
          valuePrepareFunction: (value: any) => {
            this.calcularPorcentaje();
            return value;
          },
        },
      },
      actions: {
        edit: true,
        add: false,
        delete: false,
        position: "right",
        columnTitle: this.translate.instant("GLOBAL.acciones"),
        width: "5%",
      },
      edit: {
        editButtonContent:
          '<i class="nb-edit" title="' +
          this.translate.instant("admision.tooltip_editar") +
          '"></i>',
        saveButtonContent:
          '<i class="nb-checkmark" title="' +
          this.translate.instant("admision.tooltip_guargar") +
          '"></i>',
        cancelButtonContent:
          '<i class="nb-close" title="' +
          this.translate.instant("admision.tooltip_cancelar") +
          '"></i>',
      },
    };
  }

  devolverBotoneditarCriterio() {
    this.porcentajeCriterioTable = false;
    this.devolverBotoneditarSubciterio();
  }

  devolverBotoneditarSubciterio() {
    this.porcentajeSubcriterioTable = false;
  }

  calcularPorcentaje() {
    return this.dataSource.data.reduce(
      (acc, row) => Number(row.Porcentaje) + acc,
      0
    );
  }

  calcularPorcentajeTotalSubcriterio() {
    this.porcentajeSubcriterioTotal = this.dataSubcriterios.reduce(
      (acc, subcriterio) => acc + Number(subcriterio.Porcentaje),
      0
    );
  }

  async guardarSubcriterio(criterio: Criterio) {
    if (!this.acceso.validar('asignar_criterios_admision')) return;
    this.calcularPorcentajeTotalSubcriterio();
    if (this.porcentajeSubcriterioTotal != 100) {
      this.popUpManager.showErrorToast(
        this.translate.instant("admision.porcentajeIncompleto")
      );
    } else {
      this.evaluacionService
        .get(
          "requisito_programa_academico?query=ProgramaAcademicoId:" +
          this.proyectos_selected +
          ",PeriodoId:" +
          this.periodo.Id +
          "&limit=0"
        )
        .subscribe(
          (res: any) => {
            const r = <any>res;
            if (res !== null && r.Type !== "error") {
              if (res.length >= 1 && Object.keys(res[0]).length > 0) {
                for (let j = 0; j < this.dataSource.data.length; j++) {
                  for (let i = 0; i < res.length; i++) {
                    if (criterio.Id == r[i].RequisitoId.Id) {
                      const requisitoPut = r[i];

                      const objectConcat = [{}];
                      for (let i = 0; i < this.dataSubcriterios.length; i++) {
                        const object: any = {};
                        object["Id"] = this.dataSubcriterios[i].Id;
                        object["Nombre"] = this.dataSubcriterios[i].Criterio;
                        object["Porcentaje"] =
                          this.dataSubcriterios[i].Porcentaje;
                        object["Abreviación"] =
                          this.dataSubcriterios[i].CodigoAbreviacion;

                        objectConcat[i] = object;
                      }
                      this.areas = {};
                      this.areas.areas = objectConcat;
                      // la vigencia es de la fila del examen de Estado: se conserva la que ya tenga esta fila
                      const vigenciaFila = leerPorcentajeEspecifico(requisitoPut.PorcentajeEspecifico).vigencia;
                      if (vigenciaFila !== undefined) {
                        this.areas.vigencia = vigenciaFila;
                      }
                      requisitoPut.PorcentajeEspecifico = JSON.stringify(
                        this.areas,
                      );
                      this.requisitoPut(requisitoPut);
                      break;
                    }
                  }
                }
              }
            }
          },
          (error: HttpErrorResponse) => {
            Swal.fire({
              icon: "error",
              title: error.status + "",
              text: this.translate.instant("ERROR." + error.status),
              footer:
                this.translate.instant("GLOBAL.cargar") +
                "-" +
                this.translate.instant("GLOBAL.programa_academico"),
              confirmButtonText: this.translate.instant("GLOBAL.aceptar"),
            });
          }
        );
    }
  }

  async guardar(settings: { confirm: boolean } = { confirm: true }) {
    if (!this.acceso.validar('asignar_criterios_admision')) return;
    if (settings.confirm && this.criterioEsExamenEstado && !this.puntajeMinimoValido) {
      this.popUpManager.showErrorToast(
        this.translate.instant("admision.erro_puntaje_minimo")
      );
      return;
    }
    if (this.calcularPorcentaje() !== 100 && settings.confirm) {
      if (settings.confirm) {
        this.popUpManager.showErrorToast(
          this.translate.instant("admision.porcentajeIncompleto")
        );
      }
    } else {
      this.loading = true;
      if (this.proyectos_selected) {
        this.evaluacionService
          .get(
            "requisito_programa_academico?query=ProgramaAcademicoId:" +
            this.proyectos_selected +
            ",PeriodoId:" +
            this.periodo.Id +
            "&limit=0"
          )
          .subscribe(
            (res: any) => {
              try {
              const r = <any>res;
              if (res !== null && r.Type !== "error") {
                if (res.length >= 1 && Object.keys(res[0]).length > 0) {
                  asignacionesADesactivar(r, this.dataSource.data, this.criterios || []).forEach((registro: any) => {
                    registro.Activo = false;
                    this.requisitoPut(registro, settings.confirm);
                  });
                  for (let j = 0; j < this.dataSource.data.length; j++) {
                    let existe = false;

                    for (let i = 0; i < r.length; i++) {
                      if (this.dataSource.data[j].Id == r[i].RequisitoId.Id) {
                        // al reactivar el del examen de Estado se conserva lo que ya tenía guardado
                        if (r[i].Activo === false && this.esExamenEstado(r[i].RequisitoId.Id)) {
                          this.leerExamenEstado(r[i]);
                        }
                        r[i].Activo = true;
                        var requisitoPut = r[i];
                        requisitoPut.PorcentajeGeneral =
                          +this.dataSource.data[j].Porcentaje;
                        this.aplicarVigencia(requisitoPut, this.dataSource.data[j].Id);
                        this.aplicarPuntajeMinimo(requisitoPut, this.dataSource.data[j].Id, settings.confirm);
                        existe = true;
                        break;
                      }
                    }

                    if (!existe) {
                      // post
                      this.requisitoPost(j, settings.confirm);
                    } else {
                      // put
                      this.requisitoPut(requisitoPut, settings.confirm);
                    }
                  }
                } else {
                  for (let i = 0; i < this.dataSource.data.length; i++) {
                    this.requisitoPost(i, settings.confirm);
                  }
                }
              }
              } finally {
              this.loading = false;
              }
            },
            (error: HttpErrorResponse) => {
              console.error(error);
              if (settings.confirm) {
                this.popUpManager.showErrorAlert(
                  this.translate.instant("GLOBAL.cargar") +
                  "-" +
                  this.translate.instant("GLOBAL.programa_academico")
                );
              }
              this.loading = false;
            }
          );
      } else if (this.facultades && this.facultades.length > 0) {
        forEach(this.proyectosFilteredFacultad, (proyecto: any) => {
          this.evaluacionService
            .get(
              "requisito_programa_academico?query=ProgramaAcademicoId:" +
              proyecto.Id +
              ",PeriodoId:" +
              this.periodo.Id +
              "&limit=0"
            )
            .subscribe(
              (res: any) => {
                try {
                this.proyectos_selected = proyecto.Id;
                const r = <any>res;
                if (res !== null && r.Type !== "error") {
                  if (res.length >= 1 && Object.keys(res[0]).length > 0) {
                    for (let j = 0; j < this.dataSource.data.length; j++) {
                      let existe = false;

                      for (let i = 0; i < r.length; i++) {
                        if (this.dataSource.data[j].Id == r[i].RequisitoId.Id) {
                          var requisitoPut = r[i];
                          requisitoPut.PorcentajeGeneral =
                            +this.dataSource.data[j].Porcentaje;
                          this.aplicarVigencia(requisitoPut, this.dataSource.data[j].Id);
                          this.aplicarPuntajeMinimo(requisitoPut, this.dataSource.data[j].Id, settings.confirm);
                          existe = true;
                          break;
                        }
                      }

                      if (!existe) {
                        // post
                        this.requisitoPost(j, settings.confirm);
                      } else {
                        // put
                        this.requisitoPut(requisitoPut, settings.confirm);
                      }
                    }
                  } else {
                    for (let i = 0; i < this.dataSource.data.length; i++) {
                      this.requisitoPost(i, settings.confirm);
                    }
                  }
                }
                } finally {
                this.loading = false;
                }
              },
              (error: HttpErrorResponse) => {
                console.error(error);
                if (settings.confirm) {
                  this.popUpManager.showErrorAlert(
                    this.translate.instant("GLOBAL.cargar") +
                    "-" +
                    this.translate.instant("GLOBAL.programa_academico")
                  );
                }
                this.loading = false;
              }
            );
        });
      }
    }
  }

  // --- Vigencia del examen de Estado (años; 0 o vacío = sin límite) ---
  get vigenciaValida(): boolean {
    return /^[0-9]*$/.test(String(this.vigencia ?? "").trim());
  }

  // --- Puntaje global mínimo del examen de Estado (entero de 0 a 500; 0 o vacío = sin mínimo) ---
  get puntajeMinimoValido(): boolean {
    return puntajeMinimoValido(this.valorMinimo);
  }

  private esExamenEstado(criterioId: any): boolean {
    return !!(this.criterios || []).find((c: any) => c.Id == criterioId)?.ExamenEstado;
  }

  private leerExamenEstado(requisito: any): void {
    ({ valorMinimo: this.valorMinimo, vigencia: this.vigencia } = leerExamenEstado(requisito));
  }

  private aplicarPuntajeMinimo(requisito: any, criterioId: any, confirm: boolean): void {
    aplicarPuntajeMinimo(requisito, this.valorMinimo, this.esExamenEstado(criterioId), confirm);
  }

  // Escribe la vigencia en el PorcentajeEspecifico de la fila del criterio marcado como examen de Estado,
  // conservando lo que ya tenga (areas). Sin vigencia y sin valor previo no se añade nada ("{}" sigue igual).
  private aplicarVigencia(requisito: any, criterioId: any): void {
    const criterio = (this.criterios || []).find((c: any) => c.Id == criterioId);
    if (!criterio?.ExamenEstado || !this.vigenciaValida) return;
    const especifico = leerPorcentajeEspecifico(requisito.PorcentajeEspecifico);
    const vigencia = String(this.vigencia ?? "").trim() === "" ? 0 : Number(this.vigencia);
    if (vigencia === 0 && especifico.vigencia === undefined) return;
    especifico.vigencia = vigencia;
    requisito.PorcentajeEspecifico = JSON.stringify(especifico);
  }

  private requisitoPost(i: number, confirm: boolean = true) {
    if (!this.acceso.validar('asignar_criterios_admision')) return;
    const requisitoPost: any = {};
    requisitoPost.Id = 0;
    requisitoPost.ProgramaAcademicoId = this.proyectos_selected;
    requisitoPost.PeriodoId = this.periodo.Id;
    requisitoPost.PorcentajeGeneral = +this.dataSource.data[i].Porcentaje;
    requisitoPost.RequisitoId = { Id: this.dataSource.data[i].Id };
    requisitoPost.Activo = true;
    requisitoPost.PorcentajeEspecifico = "{}";
    this.aplicarVigencia(requisitoPost, this.dataSource.data[i].Id);
    requisitoPost.OfertarOpcion2 = this.ofertarOpcion2.value.opcion;
    requisitoPost.OfertarOpcion3 = this.ofertarOpcion3.value.opcion;
    this.aplicarPuntajeMinimo(requisitoPost, this.dataSource.data[i].Id, confirm);

    const objectConcat = [{}];
    for (let i = 0; i < this.opciones.length; i++) {
      const object: any = {};
      object["Id"] = i + 1;
      object["Opcion"] = this.opciones[i].value.opcion;
      objectConcat[i] = object;
    }

    requisitoPost.Opcion = JSON.stringify(objectConcat);

    this.evaluacionService
      .post("requisito_programa_academico", requisitoPost)
      .subscribe(
        (res) => {
          const r = <any>res;
          if (r !== null && r.Type !== "error") {
            if (confirm) {
              this.popUpManager.showSuccessAlert(
                this.translate.instant("admision.registro_exito")
              );
            }
          } else {
            if (confirm) {
              this.popUpManager.showErrorToast(
                this.translate.instant("GLOBAL.error")
              );
            }
          }
        },
        (error: HttpErrorResponse) => {
          console.error(error);
          if (confirm) {
            Swal.fire({
              icon: "error",
              title: error.status + "",
              text: this.translate.instant("ERROR." + error.status),
              footer:
                this.translate.instant("GLOBAL.actualizar") +
                "-" +
                this.translate.instant("GLOBAL.info_estado"),
              confirmButtonText: this.translate.instant("GLOBAL.aceptar"),
            });
          }

        }
      );
  }

  private requisitoPut(requisitoPut: any, confirm: boolean = true) {
    if (!this.acceso.validar('asignar_criterios_admision')) return;
    this.evaluacionService
      .put("requisito_programa_academico", requisitoPut)
      .subscribe(
        (res) => {
          const r = <any>res;
          if (r !== null && r.Type !== "error") {
            if (confirm) {
              this.popUpManager.showSuccessAlert(
                this.translate.instant("admision.registro_exito")
              );
            }
          } else {
            if (confirm) {
              this.popUpManager.showErrorToast(
                this.translate.instant("GLOBAL.error")
              );
            }
          }
        },
        (error: HttpErrorResponse) => {
          console.error(error);
          if (confirm) {
            Swal.fire({
              icon: "error",
              title: error.status + "",
              text: this.translate.instant("ERROR." + error.status),
              footer:
                this.translate.instant("GLOBAL.actualizar") +
                "-" +
                this.translate.instant("GLOBAL.info_estado"),
              confirmButtonText: this.translate.instant("GLOBAL.aceptar"),
            });
          }
        }
      );
  }

  cargarRequisito(Id: number) {
    return new Promise((resolve, reject) => {
      this.evaluacionService.get("requisito/" + Id).subscribe(
        (res) => {
          const r = <any>res;
          if (res !== null && r.Type !== "error") {
            // this.requisitoPost.RequisitoId = res;
            resolve(res);
          }
        },
        (error: HttpErrorResponse) => {
          reject(error);
        }
      );
    });
  }

  loadColumn() {
    return new Promise((resolve) => {
      const data: any = this.data;

      data[0].Criterio = {
        title: this.translate.instant("admision.criterio"),
        editable: false,
        filter: false,
        width: "55%",
        valuePrepareFunction: (value: any) => {
          return value;
        },
      };
      data[0].Porcentaje = {
        title: this.translate.instant("admision.porcentaje"),
        editable: true,
        filter: false,
        valuePrepareFunction: (value: any) => {
          return value;
        },
      };
      resolve(data);
    });
  }

  openSubcriteriosDialog(criterio: any): void {
    const dialogRef = this.dialog.open(SubcriteriosDialogComponent, {
      width: "600px",
      data: { subcriterios: criterio.Subcriterios, title: criterio.Criterio, acceso: this.acceso },
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result && this.acceso.validar('asignar_criterios_admision')) {
        criterio.Subcriterios = result;
        this.dataSubcriterios = result;
        this.guardarSubcriterio(criterio);
      }
    });
  }
}
