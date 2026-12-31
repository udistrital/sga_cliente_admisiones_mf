import { inject } from '@angular/core';
import { AccesoConfiguracionAdmisionService, PERMISOS_CONFIGURACION } from 'src/app/services/acceso-configuracion-admision.service';
import { Component, OnInit } from "@angular/core";
import { TranslateService, LangChangeEvent } from "@ngx-translate/core";
import { ProyectoAcademicoService } from "src/app/services/proyecto_academico.service";
import { ParametrosService } from "src/app/services/parametros.service";
import { HttpErrorResponse } from "@angular/common/http";
// @ts-ignore
import Swal from "sweetalert2/dist/sweetalert2";
import { FormControl, Validators } from "@angular/forms";
import { PopUpManager } from "src/app/managers/popUpManager";
import { SelectDocumentoProyectoComponent } from "../select-documento-proyecto/select-documento-proyecto.component";
import { SelectDescuentoProyectoComponent } from "../select-descuento-proyecto/select-descuento-proyecto.component";
import { MatDialog } from "@angular/material/dialog";
import { InscripcionService } from "src/app/services/inscripcion.service";
import { UserService } from "src/app/services/users.service";

import { SgaAdmisionesMid } from "src/app/services/sga_admisiones_mid.service";
import { ImplicitAutenticationService } from "src/app/services/implicit_autentication.service";
import { OikosService } from "src/app/services/oikos.service";
import { DependenciasVinculacionTercero } from "src/app/models/admision/dependencia_vinculacion_tercero";
import { RespFormat } from "src/app/models/respuesta/response-format";

import { SeleccionPrograma } from 'src/app/models/proyecto_academico/filtros-programa.models';

const TIPO_CUPO_NORMAL = 'TC_N';

@Component({
    selector: "ngx-asignar_documentos_descuentos",
    templateUrl: "./asignar_documentos_descuentos.component.html",
    styleUrls: ["./asignar_documentos_descuentos.component.scss"],
    standalone: false
})
export class AsignarDocumentosDescuentosComponent implements OnInit {
  readonly acceso = inject(AccesoConfiguracionAdmisionService).crear(PERMISOS_CONFIGURACION.documentosDescuentos);
  toasterService: any;
  info_inscripcion: any;

  proyectos: any = [];
  periodos: any = [];

  loading: boolean = false;
  proyectos_selected: any;
  periodo: any;
  nivel_load: any;
  selectednivel: any;

  tipos_inscripcion: any = [];
  tipo_inscripcion_selected: any;
  proyectosFilteredNivel!: any[];
  proyectosFilteredFacultad!: any[];

  facultad: any;
  facultades: any[] = [];

  tipo_cupo: any = null;
  tipos_cupo: any[] = [];
  esPregrado: boolean = false;

  CampoControl = new FormControl({ value: null, disabled: true }, [Validators.required]);
  Campo1Control = new FormControl({ value: null, disabled: true }, [Validators.required]);
  Campo2Control = new FormControl({ value: null, disabled: true }, [Validators.required]);
  Campo3Control = new FormControl({ value: null, disabled: true }, [Validators.required]);

  loadingGlobal: boolean = false;
  get puedeVerDocumentos(): boolean { return this.acceso.permite('ver_documentos_admision'); }
  get puedeVerDescuentos(): boolean { return this.acceso.permite('ver_descuentos_admision'); }

  constructor(
    private translate: TranslateService,
    private parametrosService: ParametrosService,
    private dialogService: MatDialog,
    private projectService: ProyectoAcademicoService,
    private popUpManager: PopUpManager,
    private inscripcionService: InscripcionService,
    private userService: UserService,
    private oikosService: OikosService,
    private sgaMidAdmisiones: SgaAdmisionesMid,
    private autenticationService: ImplicitAutenticationService
  ) {
    this.translate = translate;
    this.translate.onLangChange.subscribe((event: LangChangeEvent) => {});
  }


  async ngOnInit() {
    try {
      this.loadingGlobal = true;
      this.cargarTiposCupo();
      await this.cargarPeriodo();
      await this.loadLevel();
      this.updateNextSelectAvailability();
      this.loadingGlobal = false;
    } catch (error: any) {
      Swal.fire({
        icon: "error",
        title: error.status + "",
        text: this.translate.instant("inscripcion.error_cargar_informacion"),
        confirmButtonText: this.translate.instant("GLOBAL.aceptar"),
      });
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
              this.periodo = res.Data.find((p: any) => p.Activo);
              window.localStorage.setItem(
                "IdPeriodo",
                String(this.periodo["Id"])
              );
              resolve(this.periodo);
              const periodos = <any[]>res["Data"];
              periodos.forEach((element) => {
                this.periodos.push(element);
              });
            }
          },
          (error: HttpErrorResponse) => {
            reject(error);
            this.loadingGlobal = false;
          }
        );
    });
  }

  cargarTiposCupo() {
    this.parametrosService
      .get('parametro?query=Activo:true,TipoParametroId.CodigoAbreviacion:TIP_CUP&limit=0')
      .subscribe({
        next: (res: any) => {
          this.tipos_cupo = (Array.isArray(res?.Data) ? res.Data : [])
            .filter((tipo: any) => tipo?.Id)
            .map((tipo: any) => ({ ...tipo, Nombre: String(tipo.Nombre).trim() }))
            .sort((a: any, b: any) => a.Nombre.localeCompare(b.Nombre));
          this.seleccionarCupoNormal();
        },
        error: () => {
          this.popUpManager.showErrorToast(this.translate.instant('documento_proyecto.error_tipos_cupo'));
        },
      });
  }

  private seleccionarCupoNormal() {
    this.tipo_cupo = this.tipos_cupo.find((tipo: any) => this.esCupoNormal(tipo)) ?? null;
  }

  private esCupoNormal(tipo: any): boolean {
    return String(tipo?.CodigoAbreviacion).trim() === TIPO_CUPO_NORMAL;
  }

  private revisionFiltros = 0;

  seleccionarPrograma(seleccion: SeleccionPrograma) {
    this.revisionFiltros++;
    this.loading = false;
    this.periodo = seleccion.periodo;
    this.selectPeriodo();
    this.selectednivel = seleccion.nivel?.Id;
    this.esPregrado = String(seleccion.nivel?.CodigoAbreviacion ?? '').trim().toUpperCase() === 'PRE';
    this.seleccionarCupoNormal();
    this.facultad = seleccion.facultad?.Id;
    this.proyectos_selected = seleccion.programa?.Id;
    this.proyectos = seleccion.programa ? [seleccion.programa] : [];
    sessionStorage.removeItem('ProgramaAcademicoId');
    sessionStorage.removeItem('TipoInscripcionId');
    this.updateNextSelectAvailability();
    if (seleccion.programa) { this.onProyectoChange(); }
  }

  selectPeriodo() {
    this.selectednivel = null;
    this.facultad = null;
    this.proyectos_selected = null;
    this.tipo_inscripcion_selected = null;
    this.proyectosFilteredNivel = [];
    this.proyectosFilteredFacultad = [];
    this.tipos_inscripcion = [];
    this.CampoControl.reset(null, { emitEvent: false });
    this.Campo1Control.reset(null, { emitEvent: false });
    this.Campo2Control.reset(null, { emitEvent: false });
    this.Campo3Control.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
  }

  private updateNextSelectAvailability() {
    if (this.periodo) {
      this.CampoControl.enable({ emitEvent: false });
    } else {
      this.CampoControl.disable({ emitEvent: false });
    }

    if (this.selectednivel) {
      this.Campo1Control.enable({ emitEvent: false });
    } else {
      this.Campo1Control.disable({ emitEvent: false });
    }

    if (this.facultad) {
      this.Campo2Control.enable({ emitEvent: false });
    } else {
      this.Campo2Control.disable({ emitEvent: false });
    }

    if (this.proyectos_selected) {
      this.Campo3Control.enable({ emitEvent: false });
    } else {
      this.Campo3Control.disable({ emitEvent: false });
    }
  }

  loadLevel() {
    this.loading = true;
    this.projectService
      .get(
        "nivel_formacion?query=Activo:true,CodigoAbreviacion:POS"
      )
      .subscribe(
        (response: any) => {
          if (response !== null || response !== undefined) {
            this.nivel_load = <any>response;
          }
          this.loading = false;
        },
        (error) => {
          this.popUpManager.showErrorToast(
            this.translate.instant("ERROR.general")
          );
          this.loading = false;
          this.loadingGlobal = false;
        }
      );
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

  filtrarPorNivel(selNivel: any) {
    this.proyectosFilteredNivel = this.proyectos.filter((proyect: any) => {
      if (proyect.NivelFormacionId.Id == selNivel) {
        return true;
      } else if (proyect.NivelFormacionId.NivelFormacionPadreId != null) {
        if (proyect.NivelFormacionId.NivelFormacionPadreId.Id == selNivel) {
          return true;
        } else {
          return false;
        }
      } else {
        return false;
      }
    });
    this.facultad = null;
    this.proyectos_selected = null;
    this.tipo_inscripcion_selected = null;
    this.proyectosFilteredFacultad = [];
    this.tipos_inscripcion = [];
    this.Campo1Control.reset(null, { emitEvent: false });
    this.Campo2Control.reset(null, { emitEvent: false });
    this.Campo3Control.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
  }

  onNivelChange() {
    this.filtrarPorNivel(this.selectednivel);
  }

  filtrarPorFacultades(selProyecto: any) {
    if (
      this.proyectosFilteredNivel != undefined &&
      this.proyectosFilteredNivel.length > 0
    ) {
      this.proyectosFilteredFacultad = this.proyectosFilteredNivel.filter(
        (proyect) => {
          if (proyect.FacultadId == selProyecto) {
            return true;
          } else {
            return false;
          }
        }
      );
    } else {
      this.proyectosFilteredFacultad = [];
    }
    this.proyectos_selected = null;
    this.tipo_inscripcion_selected = null;
    this.tipos_inscripcion = [];
    this.Campo2Control.reset(null, { emitEvent: false });
    this.Campo3Control.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
  }

  onFacultadChange() {
    this.filtrarPorFacultades(this.facultad);
  }

  loadProyectos() {
    this.proyectos_selected = undefined;
    sessionStorage.setItem("ProgramaAcademicoId", "");
    this.tipo_inscripcion_selected = undefined;
    sessionStorage.setItem("TipoInscripcionId", "");
    if (!Number.isNaN(this.selectednivel)) {
      this.loading = true;
      this.projectService
        .get("proyecto_academico_institucion?limit=0")
        .subscribe(
          (response: any) => {
            this.autenticationService.getRole().then(
              // (rol: Array <String>) => {
              (rol: any) => {
                let r = rol.find(
                  (role: any) =>
                    role == "ADMIN_SGA" ||
                    role == "VICERRECTOR" ||
                    role == "ASESOR_VICE"
                ); // rol admin, pendiente vice
                if (r) {
                  this.proyectos = response;
                } else {
                  const id_tercero = this.userService.getPersonaId();
                    this.sgaMidAdmisiones
                    .get<RespFormat<DependenciasVinculacionTercero>>(
                      "admision/dependencia_vinculacion_tercero/" + id_tercero
                    )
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
                          );
                        }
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
              }
            );
            this.loading = false;
          },
          (error) => {
            this.popUpManager.showErrorToast(
              this.translate.instant("ERROR.general")
            );
            this.loading = false;
            this.loadingGlobal = false;
          }
        );
    }
  }

  filterTipoInscripcion(tipoInscripcion: any) {
    return this.selectednivel === tipoInscripcion.NivelId;
  }

  loadTipoInscripcion() {
    const revision = this.revisionFiltros;
    if (!this.proyectos_selected) {
      this.tipos_inscripcion = [];
      this.tipo_inscripcion_selected = null;
      this.Campo3Control.reset(null, { emitEvent: false });
      this.updateNextSelectAvailability();
      return;
    }

    this.loading = true;
    this.tipo_inscripcion_selected = null;
    sessionStorage.setItem("TipoInscripcionId", "");
    if (!Number.isNaN(this.selectednivel)) {
      const filtroTipo = this.esPregrado ? `NivelId:${this.selectednivel}` : 'CodigoAbreviacion:NUEPOS';
      this.inscripcionService
        .get(`tipo_inscripcion?query=Activo:true,${filtroTipo}&limit=0`)
        .subscribe(
          (response: any) => {
            if (revision !== this.revisionFiltros) { return; }
            this.tipos_inscripcion = <any[]>(
              response.filter((tipoInscripcion: any) =>
                this.filterTipoInscripcion(tipoInscripcion)
              )
            );
            this.updateNextSelectAvailability();
            this.loading = false;
          },
          (error) => {
            this.popUpManager.showErrorToast(
              this.translate.instant("ERROR.general")
            );
            this.loading = false;
          }
        );
    }
  }

  onProyectoChange() {
    this.tipo_inscripcion_selected = null;
    this.Campo3Control.reset(null, { emitEvent: false });
    this.loadTipoInscripcion();
    this.updateNextSelectAvailability();
  }

  useLanguage(language: string) {
    this.translate.use(language);
  }

  ngOnChanges() {}

  savePrograma() {
    sessionStorage.setItem('ProgramaAcademicoId', this.proyectos_selected)
    sessionStorage.setItem('PeriodoId', this.periodo.Id)
    sessionStorage.setItem('TipoInscripcionId', this.tipo_inscripcion_selected)
  }

  openSelectDocumentoProyectoComponent() {
    if (!this.acceso.validar('ver_documentos_admision')) return;
    if (this.esPregrado && !this.tipo_cupo) return;
    this.dialogService.open(SelectDocumentoProyectoComponent, {
      data: {
        acceso: this.acceso,
        tipoCupo: this.esPregrado ? this.tipo_cupo.Id : null,
        incluirSinCupo: this.esPregrado && this.esCupoNormal(this.tipo_cupo),
      },
    });
  }

  openSelectDescuentoProyectoComponent() {
    if (!this.acceso.validar('ver_descuentos_admision')) return;
    this.dialogService.open(SelectDescuentoProyectoComponent, { data: { acceso: this.acceso } });
  }

  cambioPeriodo() {
    this.selectPeriodo();
  }
}
