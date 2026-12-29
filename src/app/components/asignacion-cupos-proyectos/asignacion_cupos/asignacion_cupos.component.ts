import { Component, OnInit, OnChanges } from '@angular/core';
import { Output, EventEmitter } from '@angular/core';
import { TranslateService, LangChangeEvent } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Inscripcion } from 'src/app/models/inscripcion/inscripcion';
import { FormControl, Validators } from '@angular/forms';
import { NivelFormacion } from 'src/app/models/proyecto_academico/nivel_formacion';
import { ProyectoAcademicoService } from 'src/app/services/proyecto_academico.service';
import { PopUpManager } from '../../../managers/popUpManager';
import { ParametrosService } from 'src/app/services/parametros.service';
import { UserService } from 'src/app/services/users.service';
import { ImplicitAutenticationService } from 'src/app/services/implicit_autentication.service';
import { InscripcionService } from 'src/app/services/inscripcion.service';
import { TipoInscripcion } from 'src/app/models/inscripcion/tipo_inscripcion';
import { SgaAdmisionesMid } from 'src/app/services/sga_admisiones_mid.service';
import { firstValueFrom } from 'rxjs';
import { DependenciasVinculacionTercero } from 'src/app/models/admision/dependencia_vinculacion_tercero';
import { RespFormat } from 'src/app/models/respuesta/response-format';


import { SeleccionPrograma } from 'src/app/models/proyecto_academico/filtros-programa.models';

@Component({
    // tslint:disable-next-line: component-selector
    selector: 'ngx-asignacion-cupos',
    templateUrl: './asignacion_cupos.component.html',
    styleUrls: ['./asignacion_cupos.component.scss'],
    standalone: false
})
export class AsignacionCuposComponent implements OnInit, OnChanges {

  periodo: any;
  selectednivel: any;
  show_cupos = false;
  periodos: any[] = [];
  proyectos: any[] = [];
  inscripcion!: Inscripcion;
  niveles!: NivelFormacion[];
  esPosgrado: boolean = false;
  nivelSelect!: NivelFormacion[];
  selectprograma: boolean = true;
  tipoinscripcion!: TipoInscripcion[];
  tipins_selected!:any;
  proyectos_selected!: any[] | undefined;
 tipo_inscirpcion: any;
  CampoControl = new FormControl({ value: null, disabled: true }, [Validators.required]);
  Campo1Control = new FormControl({ value: null, disabled: true }, [Validators.required]);
  Campo2Control = new FormControl('', [Validators.required]);


  constructor(
    private userService: UserService,
    private popUpManager: PopUpManager,
    private translate: TranslateService,
    private sgaAdmisiones: SgaAdmisionesMid,
    private parametrosService: ParametrosService,
    private inscripcionService: InscripcionService,
    private projectService: ProyectoAcademicoService,
    private autenticationService: ImplicitAutenticationService,
  ) {

    this.cargarPeriodo();
    this.nivel_load();
    this.inscripcion_load();
    this.updateNextSelectAvailability();

  }

  private revisionFiltros = 0;

  seleccionarPrograma(seleccion: SeleccionPrograma) {
    this.revisionFiltros++;
    this.periodo = seleccion.periodo;
    this.selectPeriodo();
    this.selectednivel = seleccion.nivel?.Id;
    this.proyectos_selected = seleccion.programa;
    this.proyectos = seleccion.programa ? [seleccion.programa] : [];
    this.updateNextSelectAvailability();
    if (seleccion.programa) { this.onProyectoChange(); }
  }

  selectPeriodo() {
    if(this.show_cupos){
      this.show_cupos = false;
    }
    this.selectednivel = undefined;
    this.proyectos_selected = undefined;
    this.tipins_selected = undefined;
    this.proyectos = [];
    this.CampoControl.reset(null, { emitEvent: false });
    this.Campo1Control.reset(null, { emitEvent: false });
    this.updateNextSelectAvailability();
  }

  onNivelChange() {
    if (this.show_cupos) { this.show_cupos = false; }
    this.proyectos_selected = undefined;
    this.tipins_selected = undefined;
    this.Campo1Control.reset(null, { emitEvent: false });
    this.loadProyectos();
    this.updateNextSelectAvailability();
  }

  async onProyectoChange() {
    await this.perfil_editar('info_cupos');
    this.updateNextSelectAvailability();
  }

  cargarPeriodo() {
    return new Promise((resolve, reject) => {
      this.parametrosService.get('periodo?query=CodigoAbreviacion:PA&sortby=InicioVigencia,Id&order=desc,desc&limit=0')
        .subscribe((res: any) => {
          const r = <any>res;
          if (res !== null && r.Status === '200') {
            this.periodo = res.Data.find((p: any) => p.Activo);
            this.updateNextSelectAvailability();
            window.localStorage.setItem('IdPeriodo', String(this.periodo['Id']));
            resolve(this.periodo);
            const periodos = <any[]>res['Data'];
            periodos.forEach(element => {
              this.periodos.push(element);
            });
          }
        },
          (error: HttpErrorResponse) => {
            reject(error);
          });
    });
  }

  nivel_load() {
    this.projectService.get('nivel_formacion?limit=0').subscribe({
      next: (response: any) => {
        this.niveles = response.filter((nivel: any) => nivel.NivelFormacionPadreId === null && nivel.CodigoAbreviacion === 'POS');
      },
      error: () => {
        this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
      },
    });
  }

  inscripcion_load() {
    if (this.show_cupos) { this.show_cupos = false; }
    this.inscripcionService.get('tipo_inscripcion?query=Activo:true&limit=0').subscribe(
      (response: any) => {
        this.tipoinscripcion = response.filter((tipoInscripcion: any) => tipoInscripcion.Nombre != null)
        if (!this.tipins_selected && this.tipoinscripcion.length > 0) {
          this.tipins_selected = this.tipoinscripcion[0];
        }
      },
      error => {
        this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
      },
    );
  }

  filtrarProyecto(proyecto: any) {
    if (this.selectednivel === proyecto['NivelFormacionId']['Id']) {
      return true
    }
    if (proyecto['NivelFormacionId']['NivelFormacionPadreId'] !== null) {
      if (proyecto['NivelFormacionId']['NivelFormacionPadreId']['Id'] === this.selectednivel) {
        return true
      } else {
        return false
      }
    } else {
      return false
    }
  }


  loadProyectos() {
    if (this.show_cupos) { this.show_cupos = false; }
    this.proyectos_selected = undefined;
    this.tipins_selected = undefined;
    this.proyectos = [];
    this.updateNextSelectAvailability();
    if (!Number.isNaN(this.selectednivel)) {
      this.projectService.get('proyecto_academico_institucion?limit=0').subscribe(
        (response: any) => {
          this.autenticationService.getRole().then(
            // (rol: Array <String>) => {
            (rol: any) => {
              let r = rol.find((role: any) => (role == "ADMIN_SGA" || role == "VICERRECTOR" || role == "ASESOR_VICE")); // rol admin o vice
              if (r) {
                this.proyectos = <any[]>response.filter(
                  (proyecto: any) => this.filtrarProyecto(proyecto),
                );
                this.updateNextSelectAvailability();

              } else {
                const id_tercero = this.userService.getPersonaId();
                this.sgaAdmisiones.get<RespFormat<DependenciasVinculacionTercero>>('admision/dependencia_vinculacion_tercero/' + id_tercero).subscribe(
                  (respDependencia) => {
                    const dependencias = respDependencia.Data.DependenciaId;
                    this.proyectos = <any[]>response.filter(
                      (proyecto: any) => dependencias.includes(proyecto.DependenciaId)
                    );
                    this.updateNextSelectAvailability();
                    if (dependencias.length > 1) {
                      this.popUpManager.showAlert(this.translate.instant('GLOBAL.info'), this.translate.instant('admision.multiple_vinculacion'));//+". "+this.translate.instant('GLOBAL.comunicar_OAS_error'));
                      //this.proyectos.forEach(p => { p.Id = undefined })
                    }
                  },
                  (error: any) => {
                    this.popUpManager.showErrorAlert(this.translate.instant('admision.no_vinculacion_no_rol') + ". " + this.translate.instant('GLOBAL.comunicar_OAS_error'));
                  }
                );
              }
            }
          );
        },
        error => {
          this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
        },
      );
    }
  }



  async perfil_editar(event: any) {
    const revision = this.revisionFiltros;
    this.show_cupos = false;
    switch (event) {
      case 'info_cupos': {
        const nivelValido = await this.validarNvel();
        if (revision !== this.revisionFiltros) { return; }
        this.show_cupos = nivelValido;
        break;
      }
      default:
        this.show_cupos = false;
        break;
    }
  }

  async validarNvel(): Promise<boolean> {
    this.esPosgrado = false;
    try {
      const response: any = await firstValueFrom(this.projectService.get('nivel_formacion?query=Id:' + Number(this.selectednivel)));
      this.nivelSelect = response.filter((nivel: any) => nivel.NivelFormacionPadreId === null);
      if (this.nivelSelect[0].Nombre === 'Posgrado') {
        this.esPosgrado = true;
      }
      return true;
    } catch (error) {
      this.popUpManager.showErrorToast(this.translate.instant('ERROR.general'));
      return false;
    }
  }

  ngOnInit() {

  }

  ngOnChanges() {

  }

  private updateNextSelectAvailability() {
    if (this.periodo) {
      this.CampoControl.enable({ emitEvent: false });
    } else {
      this.CampoControl.disable({ emitEvent: false });
    }

    if (this.selectednivel) {
      this.Campo1Control.enable({ emitEvent: false });
      this.selectprograma = false;
    } else {
      this.Campo1Control.disable({ emitEvent: false });
      this.selectprograma = true;
    }
  }

}
