/** Listado de aspirantes y criterios de la evaluación de pregrado. */

/** Solo se califican los criterios con peso: el del examen de Estado al 0 % solo guarda el mínimo y la vigencia. */
export function criteriosCalificables(requisitos: any): any[] {
  return (Array.isArray(requisitos) ? requisitos : [])
    .filter(r => r?.RequisitoId?.Id && Number(r.PorcentajeGeneral) > 0);
}
