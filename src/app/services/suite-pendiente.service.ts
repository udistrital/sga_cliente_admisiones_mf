import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ImplicitAutenticationService } from './implicit_autentication.service';
import {
  FiltrosProgramaService,
  esAdministradorProgramas,
  idAcademico,
  nivelPrograma,
} from './filtros-programa.service';
import { InscripcionService } from './inscripcion.service';
import { SgaAdmisionesMid } from './sga_admisiones_mid.service';
import { clasificarSuite, esSuiteNoEncontrada } from '../utils/suite-inscripcion.util';

export interface ProgramaSinSuite {
  /** `proyecto_academico_institucion.Id`: es el `dependencia_id` de `admision/suite`. */
  programaId: number;
  programaNombre: string;
  periodoId: number;
  tipoInscripcionId: number;
  tipoInscripcionNombre: string;
}

/**
 * Resuelve los programas de posgrado a cargo del usuario que no tienen suite
 * de inscripción configurada para el periodo y el tipo NUEPOS.
 *
 * Reutiliza `FiltrosProgramaService` como fuente de programas (misma regla del
 * filtro de programas) y `GET admision/suite` como única fuente de verdad.
 */
@Injectable({ providedIn: 'root' })
export class SuitePendienteService {
  constructor(
    private auth: ImplicitAutenticationService,
    private filtros: FiltrosProgramaService,
    private inscripcion: InscripcionService,
    private admisiones: SgaAdmisionesMid,
  ) {}

  /** Programas de posgrado (POS) a cargo del usuario, con la misma regla del filtro. */
  async programasPosACargo(): Promise<any[]> {
    const { programas } = await this.filtros.cargar();
    return programas.filter(programa =>
      String(nivelPrograma(programa)?.CodigoAbreviacion || '').trim().toUpperCase() === 'POS');
  }

  /** Roles con todos los programas activos (mismo criterio del filtro, no duplicar la lista). */
  async esUsuarioGlobal(): Promise<boolean> {
    const roles = await this.auth.getRole();
    return esAdministradorProgramas(roles);
  }

  /**
   * Tipo de inscripción vigente para posgrado nuevo, por código (no por Id fijo).
   * La respuesta puede ser arreglo o `{ Data: [...] }` según el servicio.
   */
  async tipoNuepos(): Promise<any | null> {
    const respuesta: any = await firstValueFrom(this.inscripcion
      .get('tipo_inscripcion?query=Activo:true,CodigoAbreviacion:NUEPOS&limit=0'));
    const tipos = Array.isArray(respuesta) ? respuesta : Array.isArray(respuesta?.Data) ? respuesta.Data : [];
    return tipos.find((tipo: any) =>
      tipo?.Activo !== false && String(tipo?.CodigoAbreviacion || '').trim().toUpperCase() === 'NUEPOS') || null;
  }

  /**
   * Consulta la suite de cada programa y devuelve los faltantes.
   * Un fallo individual (500, red) no rechaza el lote ni genera falsos positivos.
   */
  async pendientes(periodoId: number, programas: any[], tipo: any): Promise<ProgramaSinSuite[]> {
    const tipoId = idAcademico(tipo);
    const resultados = await Promise.all(programas.map(async (programa: any) => {
      const programaId = idAcademico(programa);
      const url = 'admision/suite?periodo_id=' + periodoId
        + '&dependencia_id=' + programaId
        + '&tipo_inscripcion_id=' + tipoId;
      try {
        const respuesta: any = await firstValueFrom(this.admisiones.get(url));
        const estado = clasificarSuite(respuesta);
        if (estado === 'configurada') {
          return null;
        }
        if (estado === 'desconocida') {
          console.error('[SuitePendiente] Respuesta no reconocida al consultar la suite',
            { programaId, periodoId, tipoInscripcionId: tipoId, respuesta });
          return null;
        }
        return this.fila(programa, periodoId, tipo);
      } catch (error) {
        if (esSuiteNoEncontrada(error)) {
          return this.fila(programa, periodoId, tipo);
        }
        console.error('[SuitePendiente] Error al consultar la suite',
          { programaId, periodoId, tipoInscripcionId: tipoId, error });
        return null;
      }
    }));
    return resultados.filter((fila): fila is ProgramaSinSuite => fila !== null);
  }

  private fila(programa: any, periodoId: number, tipo: any): ProgramaSinSuite {
    const programaId = idAcademico(programa);
    return {
      programaId,
      programaNombre: String(programa?.Nombre ?? programaId),
      periodoId,
      tipoInscripcionId: idAcademico(tipo),
      tipoInscripcionNombre: String(tipo?.Nombre ?? ''),
    };
  }
}
