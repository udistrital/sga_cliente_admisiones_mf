import { inject } from '@angular/core';
import { AccesoConfiguracionAdmisionService, PERMISOS_CONFIGURACION } from 'src/app/services/acceso-configuracion-admision.service';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LangChangeEvent, TranslateService } from '@ngx-translate/core';
import { InscripcionService } from 'src/app/services/inscripcion.service';
import { ParametrosService } from 'src/app/services/parametros.service';
import { ProyectoAcademicoService } from 'src/app/services/proyecto_academico.service';
import { PopUpManager } from '../../../managers/popUpManager';
import { TAGS_INSCRIPCION_PROGRAMA } from './def_tags_por_programa';
import { UserService } from 'src/app/services/users.service';
import { ImplicitAutenticationService } from 'src/app/services/implicit_autentication.service';
import { OikosService } from 'src/app/services/oikos.service';
import { SgaAdmisionesMid } from 'src/app/services/sga_admisiones_mid.service';
import { FormControl, Validators } from '@angular/forms';
import { DependenciasVinculacionTercero } from 'src/app/models/admision/dependencia_vinculacion_tercero';
import { RespFormat } from 'src/app/models/respuesta/response-format';
import { clasificarSuite, esSuiteNoEncontrada } from 'src/app/utils/suite-inscripcion.util';

import { SeleccionPrograma } from 'src/app/models/proyecto_academico/filtros-programa.models';

@Component({
    selector: 'def-suite-inscrip-programa',
    templateUrl: './def-suite-inscrip-programa.component.html',
    styleUrls: ['./def-suite-inscrip-programa.component.scss'],
    standalone: false
})
export class DefSuiteInscripProgramaComponent implements OnInit {
  readonly acceso = inject(AccesoConfiguracionAdmisionService).crear(PERMISOS_CONFIGURACION.suite);

  loading: boolean = false;

  periodo!: any;
  periodos!: any[];
  nivel: any;
  facultad: any;
  niveles!: any[];
  proyecto!: any;
  proyectos!: any[];
  proyectosFilteredNivel!: any[];
  proyectosFilteredFacultad!: any[];
  tipoInscrip: any;
  tiposInscrip!: any[];
  tiposInscripFiltered!: any[];
  facultades: any[] = [];

  periodoControl = new FormControl(null, [Validators.required]);
  nivelControl = new FormControl({ value: null, disabled: true }, [Validators.required]);
  facultadControl = new FormControl({ value: null, disabled: true }, [Validators.required]);
  proyectoControl = new FormControl({ value: null, disabled: true }, [Validators.required]);
  tipoInscripControl = new FormControl<number | null>({ value: null, disabled: true }, [Validators.required]);

  tagsObject:any = undefined;
  nuevaSuite: boolean = false;
  respuestaTagsOriginal: any;

  // Precarga desde la alerta de suite pendiente:
  // /admisiones/suite-programa?periodo=&programa=&tipoInscripcion=
  programaInicial: number | null = null;
  private tipoInscripcionInicial: number | null = null;
  private periodoInicialQuery: number | null = null;

  constructor(
    private translate: TranslateService,
    private popUpManager: PopUpManager,
    private parametrosService: ParametrosService,
    private projectService: ProyectoAcademicoService,
    private inscripcionService: InscripcionService,
    private userService: UserService,
    private sgaMidAdmisiones: SgaAdmisionesMid,
    private autenticationService: ImplicitAutenticationService,
    private oikosService: OikosService,
    private route: ActivatedRoute,
  ) {
    this.translate.onLangChange.subscribe((event: LangChangeEvent) => {

    });
  }

  async ngOnInit() {
    this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
    this.leerParametrosUrl();
    try {
      this.loading = true;
      await this.cargarPeriodo();
      await this.cargarNivel();
      await this.cargarTipoInscripcion();
      this.periodoControl.setValue(this.periodo, { emitEvent: false });
      this.updateNextSelectAvailability();
      this.loading = false;
    } catch (error) {
      this.popUpManager.showErrorToast(this.translate.instant('Error.general'));
      this.loading = false;
    }
  }

  

  private revisionFiltros = 0;

  seleccionarPrograma(seleccion: SeleccionPrograma) {
    this.revisionFiltros++;
    this.loading = false;
    this.cambioPeriodo(seleccion.periodo?.Id ?? null);
    this.nivel = seleccion.nivel?.Id;
    this.facultad = seleccion.facultad?.Id;
    this.proyecto = seleccion.programa?.Id;
    this.proyectos = seleccion.programa ? [seleccion.programa] : [];
    this.tiposInscripFiltered = (this.tiposInscrip || []).filter(t => t.NivelId === this.nivel);
    this.proyectoControl.setValue(this.proyecto, { emitEvent: false });
    this.updateNextSelectAvailability();
    if (seleccion.programa) {
      this.onProyectoChange();
      this.aplicarTipoInscripcionInicial();
    }
  }

  /**
   * Aplica una única vez el tipo de inscripción recibido por URL (desde la
   * alerta de suite pendiente). Un cambio manual posterior no lo reimpone.
   */
  private aplicarTipoInscripcionInicial() {
    const tipo = this.tipoInscripcionInicial;
    this.tipoInscripcionInicial = null;
    if (!tipo) { return; }
    const existe = (this.tiposInscripFiltered || []).some(t => Number(t.Id) === tipo);
    if (!existe) {
      console.warn('[DefSuite] El tipo de inscripción de la URL no aplica para el programa seleccionado', tipo);
      return;
    }
    this.tipoInscripControl.setValue(tipo, { emitEvent: false });
    this.onTipoInscripChange();
  }

  private leerParametrosUrl() {
    const params = this.route.snapshot.queryParamMap;
    this.periodoInicialQuery = this.numeroOPermitido(params.get('periodo'));
    this.programaInicial = this.numeroOPermitido(params.get('programa'));
    this.tipoInscripcionInicial = this.numeroOPermitido(params.get('tipoInscripcion'));
  }

  private numeroOPermitido(valor: string | null): number | null {
    const numero = Number(valor);
    return valor !== null && Number.isFinite(numero) && numero > 0 ? numero : null;
  }

  /** Periodo vigente como objeto (con Nombre) para la alerta de suite pendiente. */
  get periodoSeleccionado(): any {
    return (this.periodos || []).find(p => Number(p.Id) === Number(this.periodo)) ?? null;
  }

  cargarPeriodo(){
    return new Promise((resolve, reject) => {
      this.parametrosService.get('periodo?query=CodigoAbreviacion:PA&sortby=InicioVigencia,Id&order=desc,desc&limit=0')
        .subscribe((response: any) => {
          if (response != null && response.Status == '200') {
            this.periodos = response.Data;
            // Periodo final en una sola asignación: el de la URL si es válido,
            // si no el activo. Evita que el filtro restaure el programa con el
            // periodo activo y quede marcado como restaurado antes de tiempo.
            const solicitado = this.periodoInicialQuery
              ? this.periodos.find((p:any) => Number(p.Id) === this.periodoInicialQuery)
              : undefined;
            this.periodo = solicitado ? solicitado.Id : response.Data.find((p:any) => p.Activo).Id;
            resolve(this.periodos);
          } else {
            reject({Periodo: "Bad answer"});
          }
        },
        (error: HttpErrorResponse) => {
          reject({Periodo: error});
        });
    });
  }

  cargarNivel(){
    return new Promise((resolve, reject) => {
      this.projectService.get('nivel_formacion?query=Activo:true,codigoAbreviacion:POS&limit=0')
        .subscribe((response: any) => {
          if (response != null && response.Status != '404' 
              && Object.keys(response[0]).length > 0) {
                this.niveles = response;
                resolve(this.niveles);
          } else {
            reject({Nivel: "Bad answer"});
          }
        },
        (error: HttpErrorResponse) => {
          reject({Nivel: error});
        });
    });
  }

  cargarFacultad(){
    return new Promise((resolve, reject) => {
      this.oikosService.get('dependencia_tipo_dependencia?query=Activo:true&limit=0')
        .subscribe((response: any) => {
          if (response != null && response.Status != '404' 
              && Object.keys(response[0]).length > 0) {
                for (let obj of response) {
                  if (obj.TipoDependenciaId.Id == 2) {
                    this.facultades.push(obj.DependenciaId);
                  }
                }
                resolve(this.facultades);
          } else {
            reject({Facultad: "Bad answer"});
          }
        },
        (error: HttpErrorResponse) => {
          reject({Facultad: error});
        });
    });

  }

  cargarProyectos(){
    return new Promise((resolve, reject) => {
      this.projectService.get('proyecto_academico_institucion?query=Activo:true&limit=0&fields=Id,Nombre,NivelFormacionId,FacultadId,DependenciaId')
        .subscribe((response: any) => {
          if (response != null && response.Status != '404' 
              && Object.keys(response[0]).length > 0) {
                this.autenticationService.getRole().then(
                  (rol: any) => {
                    let r = rol.find((role:any) => (role == "ADMIN_SGA" || role == "VICERRECTOR" || role == "ASESOR_VICE")); // rol admin o vice
                    if (r) {
                      this.proyectos = response;
                    } else {
                      const id_tercero = this.userService.getPersonaId();
                      this.sgaMidAdmisiones.get<RespFormat<DependenciasVinculacionTercero>>('admision/dependencia_vinculacion_tercero/'+id_tercero).subscribe(
                        (respDependencia) => {
                          const dependencias = respDependencia.Data.DependenciaId;
                          this.proyectos = <any[]>response.filter(
                            (proyecto:any) => dependencias.includes(proyecto.DependenciaId)
                          );
                          if (dependencias.length > 1) {
                            this.popUpManager.showAlert(this.translate.instant('GLOBAL.info'),this.translate.instant('admision.multiple_vinculacion'));//+". "+this.translate.instant('GLOBAL.comunicar_OAS_error'));
                            //this.proyectos.forEach(p => { p.Id = undefined })
                          }
                        },
                        (error: any) => {
                          this.popUpManager.showErrorAlert(this.translate.instant('admision.no_vinculacion_no_rol')+". "+this.translate.instant('GLOBAL.comunicar_OAS_error'));
                        }
                      );
                    }
                  }
                );
                resolve(this.proyectos);
          } else {
            reject({Proyecto: "Bad answer"});
          }
        },
        (error: HttpErrorResponse) => {
          reject({Proyecto: error});
        });
    });
  }

  cargarTipoInscripcion(){
    return new Promise((resolve, reject) => {
      this.inscripcionService.get('tipo_inscripcion?query=Activo:true,CodigoAbreviacion:NUEPOS&limit=0')
        .subscribe((response: any) => {
          if (response != null && response.Status != '404' 
              && Object.keys(response[0]).length > 0) {
                this.tiposInscrip = response;
                resolve(this.tiposInscrip);
          } else {
            reject({TipoInscrip: "Bad answer"});
          }
        },
        (error: HttpErrorResponse) => {
          reject({TipoInscrip: error});
        });
    });
  }

  cambioPeriodo(selPeriodo:any) {
    this.periodo = selPeriodo;
    this.nivel = null;
    this.facultad = null;
    this.proyecto = null;
    this.tipoInscrip = null;
    this.proyectosFilteredNivel = [];
    this.proyectosFilteredFacultad = [];
    this.tiposInscripFiltered = [];
    this.nivelControl.reset(null, { emitEvent: false });
    this.facultadControl.reset(null, { emitEvent: false });
    this.proyectoControl.reset(null, { emitEvent: false });
    this.tipoInscripControl.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
    this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
  }

  private updateNextSelectAvailability() {
    if (this.periodo) {
      this.nivelControl.enable({ emitEvent: false });
    } else {
      this.nivelControl.disable({ emitEvent: false });
    }

    if (this.nivel) {
      this.facultadControl.enable({ emitEvent: false });
    } else {
      this.facultadControl.disable({ emitEvent: false });
    }

    if (this.facultad) {
      this.proyectoControl.enable({ emitEvent: false });
    } else {
      this.proyectoControl.disable({ emitEvent: false });
    }

    if (this.proyecto) {
      this.tipoInscripControl.enable({ emitEvent: false });
    } else {
      this.tipoInscripControl.disable({ emitEvent: false });
    }
  }

  onPeriodoChange() {
    this.cambioPeriodo(this.periodoControl.value);
  }
  
  filtrarPorNivel(selNivel:any) {
    this.nivel = selNivel;
    if (!selNivel) {
      this.facultad = null;
      this.proyecto = null;
      this.tipoInscrip = null;
      this.proyectosFilteredNivel = [];
      this.proyectosFilteredFacultad = [];
      this.tiposInscripFiltered = [];
      this.facultadControl.reset(null, { emitEvent: false });
      this.proyectoControl.reset(null, { emitEvent: false });
      this.tipoInscripControl.reset(null, { emitEvent: false });
      this.updateNextSelectAvailability();
      this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
      return;
    }

    this.proyectosFilteredNivel = this.proyectos.filter(
      (proyect) => {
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
      }      
    );
    this.tiposInscripFiltered = this.tiposInscrip.filter(
      (tipo) => {
        return (tipo.NivelId == selNivel);
      }
    );
    this.facultad = null;
    this.proyecto = null;
    this.tipoInscrip = null;
    this.proyectosFilteredFacultad = [];
    this.facultadControl.reset(null, { emitEvent: false });
    this.proyectoControl.reset(null, { emitEvent: false });
    this.tipoInscripControl.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
    this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
  }

  onNivelChange() {
    this.filtrarPorNivel(this.nivelControl.value);
  }

  filtrarPorFacultades(selProyecto:any) {
    this.facultad = selProyecto;
    if (!selProyecto) {
      this.proyectosFilteredFacultad = [];
      this.proyecto = null;
      this.tipoInscrip = null;
      this.proyectoControl.reset(null, { emitEvent: false });
      this.tipoInscripControl.reset(null, { emitEvent: false });
      this.updateNextSelectAvailability();
      this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
      return;
    }

    if (this.proyectosFilteredNivel != undefined && this.proyectosFilteredNivel.length > 0) {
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
    this.proyecto = null;
    this.tipoInscrip = null;
    this.proyectoControl.reset(null, { emitEvent: false });
    this.tipoInscripControl.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
    this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
  }

  onFacultadChange() {
    this.filtrarPorFacultades(this.facultadControl.value);
  }

  cambioProyecto(selProyecto:any) {
    this.proyecto = selProyecto;
    this.tipoInscrip = null;
    this.tipoInscripControl.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
    this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
  }

  onProyectoChange() {
    this.cambioProyecto(this.proyectoControl.value);
  }

  onTipoInscripChange() {
    this.cambioTipoInscrip(this.tipoInscripControl.value);
  }

  cambioTipoInscrip(selTipoInscrip:any) {
    const revision = ++this.revisionFiltros;
    this.tipoInscrip = selTipoInscrip;
    this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
    if (this.periodo && this.nivel && this.facultad && this.proyecto && this.tipoInscrip) {
      this.loading = true;
      this.sgaMidAdmisiones.get('admision/suite?periodo_id='+this.periodo+'&dependencia_id='+this.proyecto+'&tipo_inscripcion_id='+this.tipoInscrip)
        .subscribe((response: any) => {
          if (revision !== this.revisionFiltros) { return; }
          const estado = clasificarSuite(response);
          if (estado === 'configurada') {
            const suite = (Array.isArray(response) ? response : response.Data)[0];
            this.nuevaSuite = false;
            this.tagsObject = JSON.parse(suite.ListaTags);
            const tagsCompletos: any = {...TAGS_INSCRIPCION_PROGRAMA};

            for (const key in tagsCompletos) {
              if (!this.tagsObject.hasOwnProperty(key)) {
                  this.tagsObject[key] = tagsCompletos[key];
              }
            }
            this.configurarTagsFijos();

            this.respuestaTagsOriginal = suite;
            this.loading = false;
          } else if (estado === 'faltante') {
            this.loading = false;
            this.popUpManager.showAlert(this.translate.instant('admision.definicion_suite_inscripcion_programa'), this.translate.instant('admision.no_tiene_suite'));
            this.nuevaSuite = true;
            this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
          } else {
            this.loading = false;
            console.error('[DefSuite] Respuesta no reconocida al consultar la suite', response);
            this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
          }
        },
        (error: HttpErrorResponse) => {
          if (revision !== this.revisionFiltros) { return; }
          this.loading = false;
          // El MID responde 404 cuando el CRUD no devuelve filas: es el mismo
          // caso de "suite no configurada", no un error.
          if (esSuiteNoEncontrada(error)) {
            this.popUpManager.showAlert(this.translate.instant('admision.definicion_suite_inscripcion_programa'), this.translate.instant('admision.no_tiene_suite'));
            this.nuevaSuite = true;
            this.tagsObject = {...TAGS_INSCRIPCION_PROGRAMA};
            return;
          }
          console.error('[DefSuite] Error al consultar la suite', error);
          this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
        });
    }
  }

  get puedeModificarSuite(): boolean {
    return this.acceso.permite(this.nuevaSuite ? 'crear_suite_admision' : 'editar_suite_admision');
  }

  clickTag(tag:any) {
    if (!this.puedeModificarSuite) return;
    switch (tag) {
      case 'info_persona':
        this.tagsObject.info_persona.selected = !this.tagsObject.info_persona.selected;
        this.tagsObject.info_persona.required = this.tagsObject.info_persona.selected;
        break;
      case 'formacion_academica':
        this.tagsObject.formacion_academica.selected = !this.tagsObject.formacion_academica.selected;
        this.tagsObject.formacion_academica.required = this.tagsObject.formacion_academica.selected;
        break;
      case 'idiomas':
        this.tagsObject.idiomas.selected = !this.tagsObject.idiomas.selected;
        this.tagsObject.idiomas.required = this.tagsObject.idiomas.selected;
        break;
      case 'experiencia_laboral':
        this.tagsObject.experiencia_laboral.selected = !this.tagsObject.experiencia_laboral.selected;
        this.tagsObject.experiencia_laboral.required = this.tagsObject.experiencia_laboral.selected;
        break;
      case 'produccion_academica':
        this.tagsObject.produccion_academica.selected = !this.tagsObject.produccion_academica.selected;
        this.tagsObject.produccion_academica.required = this.tagsObject.produccion_academica.selected;
        break;
      case 'documento_programa':
        this.tagsObject.documento_programa.selected = !this.tagsObject.documento_programa.selected;
        this.tagsObject.documento_programa.required = this.tagsObject.documento_programa.selected;
        break;
      case 'descuento_matricula':
        this.configurarTagsFijos();
        break;
      case 'propuesta_grado':
        this.tagsObject.propuesta_grado.selected = !this.tagsObject.propuesta_grado.selected;
        this.tagsObject.propuesta_grado.required = this.tagsObject.propuesta_grado.selected;
        break;
      case 'perfil':
        this.tagsObject.perfil.selected = !this.tagsObject.perfil.selected;
        this.tagsObject.perfil.required = this.tagsObject.perfil.selected;
        break;
      case 'examen_estado':
        this.tagsObject.examen_estado.selected = !this.tagsObject.examen_estado.selected;
        this.tagsObject.examen_estado.required = this.tagsObject.examen_estado.selected;
        break;
      case 'informacion_academica':
        this.tagsObject.informacion_academica.selected = !this.tagsObject.informacion_academica.selected;
        this.tagsObject.informacion_academica.required = this.tagsObject.informacion_academica.selected;
        break;
      case 'datos_acudiente':
        this.tagsObject.datos_acudiente.selected = !this.tagsObject.datos_acudiente.selected;
        this.tagsObject.datos_acudiente.required = this.tagsObject.datos_acudiente.selected;
        break;
    
      default:
        break;
    }
  }

  async guardar() {
    if (!this.acceso.validar(this.nuevaSuite ? 'crear_suite_admision' : 'editar_suite_admision')) return;
    if (this.periodo && this.nivel && this.facultad && this.proyecto && this.tipoInscrip) {
      const tagsPayload = this.prepararTagsParaGuardar();
      if (this.nuevaSuite) {
        let postData = {
          Activo: true,
          DependenciaId: this.proyecto,
          ListaTags: JSON.stringify(tagsPayload),
          PeriodoId: this.periodo,
          TipoInscripcionId: this.tipoInscrip,
        };
        await this.postTags(postData);
      } else {
        let putData = {...this.respuestaTagsOriginal};
        putData.ListaTags = JSON.stringify(tagsPayload);
        await this.putTags(putData);
      }
    }
  }

  private prepararTagsParaGuardar(): any {
    const tags = JSON.parse(JSON.stringify(this.tagsObject));
    this.configurarTagsFijos(tags);
    for (const key in tags) {
      const tag = tags[key];
      tag.selected = tag.selected === true;
      tag.required = tag.selected && tag.required === true;
    }
    return tags;
  }

  private configurarTagsFijos(tags: any = this.tagsObject): void {
    const required = tags.descuento_matricula?.required === true;
    tags.info_persona = {
      selected: true,
      required: true,
    };
    tags.perfil = {
      selected: true,
      required: true,
    };
    tags.descuento_matricula = {
      selected: true,
      required,
    };
  }

  async postTags(dataJson:any) {
    if (!this.acceso.validar('crear_suite_admision')) return;
    this.popUpManager.showConfirmAlert(this.translate.instant('admision.guardar_suite_inscripción'), this.translate.instant('admision.definicion_suite_inscripcion_programa'))
      .then(async (Accion) => {
        if (Accion.value) {
          this.loading = true;
          await this.crearTags(dataJson); 
        }
      })
  }

  crearTags(dataJson: any) {
    if (!this.acceso.validar('crear_suite_admision')) return;
    return new Promise((resolve, reject) => {
      this.sgaMidAdmisiones.post('admision/suite', dataJson)
        .subscribe({
          next: (response: any) => {
            if (response != null && response.Success && response.Status == 201 && response.Data) {
              this.loading = false;
              this.nuevaSuite = false;
              this.respuestaTagsOriginal = response.Data;
              this.tagsObject = JSON.parse(response.Data.ListaTags);
              this.configurarTagsFijos();
              this.popUpManager.showSuccessAlert(this.translate.instant('admision.guardado_existoso_suite'));
              resolve(response);
            } else {
              this.loading = false;
              this.popUpManager.showErrorAlert(this.translate.instant('admision.fallo_guardado_suite'));
              reject(false);
            }
          },
          error: (error: HttpErrorResponse) => {
            this.loading = false;
            this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
            reject(error);
          }
      });
    });
  }

  putTags(dataJson:any) {
    if (!this.acceso.validar('editar_suite_admision')) return;
    this.popUpManager.showConfirmAlert(this.translate.instant('admision.cambios_suite_inscripción'), this.translate.instant('admision.definicion_suite_inscripcion_programa'))
      .then(async (Accion) => {
        if (Accion.value) {
          this.loading = true;
          await this.actualizarTags(dataJson);
        }
      })
  }

  actualizarTags(dataJson: any) {
    if (!this.acceso.validar('editar_suite_admision')) return;
    return new Promise((resolve, reject) => {
      const id = dataJson.Id;
      this.sgaMidAdmisiones.put('admision/suite/', dataJson)
        .subscribe({
          next: (response: any) => {
            if (response != null && response.Success && response.Status == 200 && response.Data) {
              this.loading = false;
              this.respuestaTagsOriginal = response.Data;
              this.tagsObject = JSON.parse(response.Data.ListaTags);
              this.configurarTagsFijos();
              this.popUpManager.showSuccessAlert(this.translate.instant('admision.guardado_existoso_suite'));
              resolve(response);
            } else {
              this.loading = false;
              this.popUpManager.showErrorAlert(this.translate.instant('admision.fallo_guardado_suite'));
              reject(false);
            }
          },
          error: (error: HttpErrorResponse) => {
            this.loading = false;
            this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
            reject(error);
          }
        });
    });
  }

}
