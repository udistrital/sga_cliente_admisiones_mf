/** Reglas de la pantalla de criterios sobre el criterio del examen de Estado y las asignaciones guardadas. */

export const PUNTAJE_MAXIMO = 500;

/** Entero de 0 a 500; 0 o vacío es "sin mínimo". */
export function puntajeMinimoValido(valor: unknown): boolean {
  const texto = String(valor ?? '').trim();
  return /^[0-9]*$/.test(texto) && Number(texto) <= PUNTAJE_MAXIMO;
}

/**
 * Pone el mínimo en la asignación que se va a guardar: solo la del criterio del examen de Estado y solo con "Guardar".
 * En cualquier otro caso la asignación conserva lo que traía.
 */
export function aplicarPuntajeMinimo(requisito: any, valor: unknown, esExamenEstado: boolean, conGuardar: boolean): void {
  if (!conGuardar || !esExamenEstado || !puntajeMinimoValido(valor)) { return; }
  requisito.PuntajeMinimoExamenEstado = Number(String(valor ?? '').trim());
}

export function leerPorcentajeEspecifico(valor: any): any {
  try {
    const obj = typeof valor === 'string' ? JSON.parse(valor || '{}') : valor;
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

/** Lo que el formulario muestra del registro del criterio del examen de Estado. */
export function leerExamenEstado(requisito: any): { valorMinimo: any, vigencia: any } {
  return {
    valorMinimo: requisito.PuntajeMinimoExamenEstado ?? 0,
    vigencia: leerPorcentajeEspecifico(requisito.PorcentajeEspecifico).vigencia ?? 0,
  };
}

/**
 * Asignaciones que "Guardar" debe desactivar: las activas cuyo criterio ya no está seleccionado. Las de criterios
 * desactivados del catálogo no se ofrecen en pantalla, así que no se tocan.
 */
export function asignacionesADesactivar(registros: any[], seleccionados: any[], criteriosVigentes: any[]): any[] {
  return registros.filter(r => r.Activo !== false
    && criteriosVigentes.some(c => c.Id === r.RequisitoId.Id)
    && !seleccionados.some(s => s.Id === r.RequisitoId.Id));
}
