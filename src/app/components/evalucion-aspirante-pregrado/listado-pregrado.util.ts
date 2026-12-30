/** Listado de aspirantes y criterios de la evaluación de pregrado. */

export const ESTADO_INSCRITO = 5;

/** Solo se califican los criterios con peso: el del examen de Estado al 0 % solo guarda el mínimo y la vigencia. */
export function criteriosCalificables(requisitos: any): any[] {
  return (Array.isArray(requisitos) ? requisitos : [])
    .filter(r => r?.RequisitoId?.Id && Number(r.PorcentajeGeneral) > 0);
}

/** Una fila por inscripción, con la credencial y el estado guardados y las columnas de criterios vacías. */
export function filaDeInscripcion(inscripcion: any, nombre: string, criterios: any[]): { [columna: string]: any } {
  const fila: { [columna: string]: any } = {
    Credencial: inscripcion.Credencial ?? '',
    Nombre: nombre,
    Estado: inscripcion.EstadoInscripcionId?.Nombre ?? '',
    InscripcionId: inscripcion.Id,
    Inscrito: Number(inscripcion.EstadoInscripcionId?.Id) === ESTADO_INSCRITO,
  };
  criterios.forEach(c => fila[c.RequisitoId.Nombre] = '');
  return fila;
}

/** "Evaluar criterio" solo sale en una celda de criterio sin nota de alguien en Inscrito. */
export function muestraEvaluar(fila: any, columna: string, criterios: any[]): boolean {
  return fila.Inscrito === true && fila[columna] === '' && criterios.some(c => c.RequisitoId.Nombre === columna);
}
