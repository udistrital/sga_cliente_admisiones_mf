import { Component, Input, ViewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatTableDataSource } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { PopUpManager } from 'src/app/managers/popUpManager';
import { EvaluacionInscripcionService } from 'src/app/services/evaluacion_inscripcion.service';
import { InscripcionService } from 'src/app/services/inscripcion.service';
import { TercerosService } from 'src/app/services/terceros.service';

// límite de ids por consulta, para no exceder el largo de la URL
const PERSONAS_POR_CONSULTA = 100;

@Component({
    selector: 'app-tabla-listado-aspirantes',
    templateUrl: './tabla-listado-aspirantes.component.html',
    styleUrls: ['./tabla-listado-aspirantes.component.scss'],
    standalone: false
})
export class TablaListadoAspirantesComponent {

  @Input() aspirantes: any[] = [];
  columnsInscritos = ['n', 'credencial', 'nombre', 'apellido', 'documento', 'snp', "icfes", "ponderado", "inscripcion", "estado"];
  datasourceInscritos !: MatTableDataSource<any>;
  @ViewChild('paginator1') paginator1!: MatPaginator;
  
  loading!: boolean;

  constructor(
    private popUpManager: PopUpManager,
    private translate: TranslateService,
    private terceroService: TercerosService,
    private EvalaucionInscripcionServices: EvaluacionInscripcionService,
    private inscripcionService: InscripcionService,
  ) { }

  async ngOnChanges() {
    this.loading = true;
    await this.consultarDatos();
    this.loading = false;
  }

  async consultarDatos() {
    const conIcfes: { aspirante: any, detalle: any, pregrado: any }[] = [];
    for (const aspirante of this.aspirantes) {
      const detallesEvaluacion: any = await this.consultarDetalleEvaluacion(aspirante.Id);
      // una inscripción sin evaluaciones puede llegar como null o sin lista
      if (!Array.isArray(detallesEvaluacion)) {
        continue;
      }
      // Vienen de mayor a menor Id: la primera del ICFES es la vigente. Sin evaluaciones el CRUD devuelve [{}]
      const detalle = detallesEvaluacion.find((item: any) => item.RequisitoProgramaAcademicoId?.RequisitoId?.CodigoAbreviacion === "ICFES");
      if (!detalle) {
        continue;
      }
      const pregrado: any = await this.consultarInscripcionPregrado(aspirante.Id);
      conIcfes.push({ aspirante, detalle, pregrado });
    }

    const personas = await this.consultarPersonas(conIcfes.map(fila => Number(fila.aspirante.PersonaId)));
    const data = conIcfes.map(({ aspirante, detalle, pregrado }, i) => {
      const persona = Number(aspirante.PersonaId);
      const tercero = personas.terceros.get(persona);
      const calificacion = JSON.parse(detalle.DetalleCalificacion);
      const sinTercero = !tercero && !personas.fallo;
      let nombre = [tercero?.PrimerNombre, tercero?.SegundoNombre].filter(Boolean).join(' ');
      const apellido = [tercero?.PrimerApellido, tercero?.SegundoApellido].filter(Boolean).join(' ');
      if (!nombre && !apellido) {
        nombre = tercero?.NombreCompleto ?? '';
      }
      return {
        n: i + 1,
        credencial: "No disponible",
        nombre: sinTercero ? this.translate.instant('evaluacion-admitidos.sin_datos_tercero') : nombre,
        apellido,
        documento: (personas.documentos.get(persona) ?? []).join(' / '),
        sinTercero,
        snp: pregrado?.[0]?.CodigoIcfes,
        icfes: calificacion.global ?? calificacion.GLOBAL,
        ponderado: aspirante.NotaFinal,
        inscripcion: aspirante.TipoInscripcionId.Nombre,
        estado: aspirante.EstadoInscripcionId.Nombre
      };
    });
    this.datasourceInscritos = new MatTableDataSource(data);
    this.datasourceInscritos.paginator = this.paginator1;
  }

  /** Nombres y documentos en bloque: dos consultas por cada grupo de personas, no una por fila. */
  private async consultarPersonas(ids: number[]) {
    const terceros = new Map<number, any>();
    const documentos = new Map<number, string[]>();
    const personas = [...new Set(ids.filter(id => !!id))];
    let fallo = false;
    try {
      for (let desde = 0; desde < personas.length; desde += PERSONAS_POR_CONSULTA) {
        const grupo = personas.slice(desde, desde + PERSONAS_POR_CONSULTA).join('|');
        const [listaTerceros, listaDocumentos] = await Promise.all([
          firstValueFrom(this.terceroService.get('tercero?limit=0&query=Activo:true,Id__in:' + grupo)),
          firstValueFrom(this.terceroService.get('datos_identificacion?limit=0&query=Activo:true,TerceroId.Id__in:' + grupo)),
        ]) as [any[], any[]];
        // sin resultados el CRUD devuelve [{}]
        for (const t of listaTerceros) {
          if (t.Id) terceros.set(Number(t.Id), t);
        }
        for (const d of listaDocumentos) {
          if (!d.Id) continue;
          const persona = Number(d.TerceroId?.Id ?? d.TerceroId);
          documentos.set(persona, [...(documentos.get(persona) ?? []), String(d.Numero)]);
        }
      }
    } catch (error) {
      fallo = true; // la lista se muestra sin nombres
      console.error(error);
      this.popUpManager.showErrorAlert(this.translate.instant('admision.tercero_error'));
    }
    return { terceros, documentos, fallo };
  }

  consultarDetalleEvaluacion(inscripcionId: any) {
    return new Promise((resolve, reject) => {
      this.EvalaucionInscripcionServices.get(`detalle_evaluacion?query=InscripcionId:${inscripcionId},Activo:true&sortby=Id&order=desc&limit=0`).subscribe((res: any) => {
        resolve(res);
      },
        (error: any) => {
          if (error === undefined) {
            resolve("No existe data")
          }
          // this.loading = false;
          // console.error(error);
          // this.popUpManager.showErrorAlert(this.translate.instant('admision.detalle_evaluacion_error'));
          // reject(false);
        }
      );
    });
  }

  consultarInscripcionPregrado(inscripcionId: any) {
    return new Promise((resolve, reject) => {
      this.inscripcionService.get(`inscripcion_pregrado?query=Activo:true,InscripcionId.Id:${inscripcionId}&sortby=Id&order=asc&limit=0`).subscribe((res: any) => {
        resolve(res);
      },
        (error: any) => {
          this.loading = false;
          console.error(error);
          this.popUpManager.showErrorAlert(this.translate.instant('admision.inscripcion_pregrado_error'));
          reject(false);
        }
      );
    });
  }

}