import { Component, OnInit, Input, Output, EventEmitter } from '@angular/core';

import { TranslateService, LangChangeEvent } from '@ngx-translate/core';
import { UserService } from 'src/app/services/users.service';

import { DocumentoService } from 'src/app/services/documento.service';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
// @ts-ignore
import Swal from 'sweetalert2/dist/sweetalert2';
import { ProduccionAcademicaPost } from 'src/app/models/produccion_academica/produccion_academica';
import { NewNuxeoService } from 'src/app/services/new_nuxeo.service';
import { UtilidadesService } from 'src/app/services/utilidades.service';
import { ZipManagerService } from 'src/utils/zip-manager.service';
import { PopUpManager } from '../../../managers/popUpManager';
import { InscripcionMidService } from 'src/app/services/sga_inscripcion_mid.service';
@Component({
    selector: 'ngx-view-produccion-academica',
    templateUrl: './view-produccion_academica.component.html',
    styleUrls: ['./view-produccion_academica.component.scss'],
    standalone: false
})
export class ViewProduccionAcademicaComponent implements OnInit {
  info_produccion_academica!: any;
  persona_id!: number;
  inscripcion_id!: number;
  gotoEdit: boolean = false;
  ViendoSoportes: boolean = false;

  @Input('persona_id')
  set info(info: any) {
    if (info && info !== null && info !== 0 && info.toString() !== '') {
      this.persona_id = info;
      this.loadData();
    }
  }

  @Input('inscripcion_id')
  set info2(info2: number) {
    this.inscripcion_id = info2;
  }

  // tslint:disable-next-line: no-output-rename
  @Output('url_editar') url_editar: EventEmitter<boolean> = new EventEmitter();

  @Output('revisar_doc') revisar_doc: EventEmitter<any> = new EventEmitter();

  @Output('estadoCarga') estadoCarga: EventEmitter<any> = new EventEmitter(true);
  infoCarga: any = {
    porcentaje: 0,
    nCargado: 0,
    nCargas: 0,
    status: ""
  }

  updateDocument: boolean = false;
  canUpdateDocument: boolean = false;

  @Output('docs_editados') docs_editados: EventEmitter<any> = new EventEmitter(true);

  constructor(private translate: TranslateService,
    private documentoService: DocumentoService,
    private inscripcionesMidService: InscripcionMidService,
    private sanitization: DomSanitizer,
    private users: UserService,
    private newNuxeoService: NewNuxeoService,
    private utilidades: UtilidadesService,
    private zipManagerService: ZipManagerService,
    private popUpManager: PopUpManager,) {
    this.translate.onLangChange.subscribe({
      next: (event: LangChangeEvent) => {},
    });
    this.gotoEdit = localStorage.getItem('goToEdit') === 'true';
    //    this.persona_id = parseInt(sessionStorage.getItem('TerceroId'));
//    this.loadData();
  }

  public cleanURL(oldURL: string): SafeResourceUrl {
    return this.sanitization.bypassSecurityTrustUrl(oldURL);
  }

  useLanguage(language: string) {
    this.translate.use(language);
  }

  public editar(): void {
    this.url_editar.emit(true);
  }

  loadData(): void {
    this.inscripcionesMidService.get('academico/produccion/tercero/' + this.persona_id)
      .subscribe({
        next: (res: any) => {
          try {
            if (res === null || res === undefined) {
              this.infoFalla();
              return;
            }
            if (res.Status !== 200 || res.Data === null) {
              this.infoFalla();
              return;
            }

            const producciones: any[] = Array.isArray(res.Data)
              ? res.Data.filter((produccion: any) => produccion && Object.keys(produccion).length > 0)
              : [];
            this.info_produccion_academica = producciones as Array<ProduccionAcademicaPost>;
            this.infoCarga.nCargas = producciones.length || 1;

            if (producciones.length === 0) {
              // El aspirante no tiene producciones registradas: la sección se considera cargada.
              this.addCargado(1);
              return;
            }

            let pendientes = producciones.length;
            let huboError = false;

            const finalizarSeccion = () => {
              pendientes--;
              if (pendientes > 0) {
                return;
              }
              this.infoCarga.nCargado = this.infoCarga.nCargas;
              this.infoCarga.porcentaje = 1;
              this.infoCarga.status = huboError ? 'failed' : 'completed';
              this.estadoCarga.emit(this.infoCarga);
            };

            producciones.forEach((produccion: any) => {
              let produccionFinalizada = false;
              const finalizarProduccion = () => {
                if (produccionFinalizada) {
                  return;
                }
                produccionFinalizada = true;
                finalizarSeccion();
              };

              try {
                produccion['VerSoportes'] = false;
                produccion['Soportes'] = [];
                const metadatos: any[] = Array.isArray(produccion.Metadatos) ? produccion.Metadatos : [];
                const metaFiles = metadatos.filter((metadato: any) => this.esMetadatoArchivo(metadato));

                if (metaFiles.length === 0) {
                  // Producción sin soportes tipo archivo: se cuenta como cargada.
                  finalizarProduccion();
                  return;
                }

                let archivosPendientes = metaFiles.length;
                const finalizarArchivo = () => {
                  archivosPendientes--;
                  if (archivosPendientes === 0) {
                    finalizarProduccion();
                  }
                };

                metaFiles.forEach((metadato: any) => {
                  const itemForm = this.obtenerFormDefinition(metadato);
                  this.documentoService.get('documento/' + metadato.Valor)
                    .subscribe({
                      next: (resp: any) => {
                        try {
                          if (resp && resp.Status && (resp.Status == '400' || resp.Status == '404')) {
                            huboError = true;
                            console.error('[produccion_academica] Documento no encontrado:', metadato.Valor);
                          } else {
                            const estadoDoc = this.utilidades.getEvaluacionDocumento(resp.Metadatos);
                            if (estadoDoc.aprobado === false) {
                              this.updateDocument = true;
                            }
                            this.docs_editados.emit(this.updateDocument);
                            const nombreSubtipo = produccion.SubtipoProduccionId && produccion.SubtipoProduccionId.Nombre
                              ? String(produccion.SubtipoProduccionId.Nombre).toUpperCase()
                              : 'PRODUCCIÓN ACADÉMICA';
                            const prepareNombre: string = nombreSubtipo + ' (' + (produccion.Titulo || '') + ')';
                            const prepareDoc = {
                              DocumentoId: resp.Id,
                              aprobado: estadoDoc.aprobado,
                              estadoObservacion: estadoDoc.estadoObservacion,
                              observacion: estadoDoc.observacion,
                              nombreDocumento: this.translate.instant('produccion_academica.' + (itemForm && itemForm.label_i18n ? itemForm.label_i18n : 'documento')),
                              tabName: prepareNombre,
                              carpeta: 'Producción Académica/' + prepareNombre.replace(/[\<\>\:\"\|\?\*\/\.]/g, '')
                            };
                            produccion['Soportes'].push(prepareDoc);
                            this.zipManagerService.adjuntarArchivos([prepareDoc]);
                          }
                        } catch (e) {
                          huboError = true;
                          console.error('[produccion_academica] Error procesando documento:', e);
                        } finally {
                          finalizarArchivo();
                        }
                      },
                      error: (error: HttpErrorResponse) => {
                        huboError = true;
                        console.error('[produccion_academica] Error consultando documento:', metadato.Valor, error);
                        finalizarArchivo();
                      }
                    });
                });
              } catch (e) {
                huboError = true;
                console.error('[produccion_academica] Error procesando producción:', e);
                finalizarProduccion();
              }
            });
          } catch (e) {
            console.error('[produccion_academica] Error procesando la respuesta:', e);
            this.infoFalla();
          }
        },
        error: (error: HttpErrorResponse) => {
          this.infoFalla();
          Swal.fire({
            icon: 'error',
            title: error.status + '',
            text: this.translate.instant('ERROR.' + error.status),
            confirmButtonText: this.translate.instant('GLOBAL.aceptar'),
          });
        }
      });
  }

  private esMetadatoArchivo(metadato: any): boolean {
    const formDefinition = this.obtenerFormDefinition(metadato);
    return !!formDefinition && formDefinition.etiqueta === 'file';
  }

  private obtenerFormDefinition(metadato: any): any {
    try {
      const raw = metadato &&
        metadato.MetadatoSubtipoProduccionId &&
        metadato.MetadatoSubtipoProduccionId.TipoMetadatoId &&
        metadato.MetadatoSubtipoProduccionId.TipoMetadatoId.FormDefinition;
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.error('[produccion_academica] FormDefinition inválido:', e);
      return null;
    }
  }

  ngOnInit() {
    this.infoCarga.status = "start";
    this.estadoCarga.emit(this.infoCarga);
    this.canUpdateDocument = <string>(sessionStorage.getItem('IdEstadoInscripcion') || "").toUpperCase() === "INSCRITO CON OBSERVACIÓN";
  }

  verListaDocumentos(produccionClicked:any) {
    this.info_produccion_academica.forEach((produccion:any) => {
      if(produccionClicked.Id == produccion.Id) {
        produccion["VerSoportes"] = !produccion["VerSoportes"];
      } else {
        produccion["VerSoportes"] = false;
      }
    });
    this.ViendoSoportes = this.info_produccion_academica.some((produccion:any) => produccion["VerSoportes"] == true);    
  }

  verDocumento(documento:any) {
    this.newNuxeoService.getByIdLocal(documento.DocumentoId)
      .subscribe({
        next: (file) => {
          documento.Documento = file;
          this.revisar_doc.emit(documento);
        },
        error: (error) => {
          this.popUpManager.showErrorAlert(this.translate.instant('inscripcion.sin_documento'));
        }
      })
  }

  addCargado(carga: number) {
    this.infoCarga.nCargado += carga;
    this.infoCarga.porcentaje = this.infoCarga.nCargado/this.infoCarga.nCargas;
    if (this.infoCarga.porcentaje >= 1) {
      this.infoCarga.status = "completed";
    }
    this.estadoCarga.emit(this.infoCarga);
  }

  infoFalla() {
    this.infoCarga.status = "failed";
    this.estadoCarga.emit(this.infoCarga);
  }
}
