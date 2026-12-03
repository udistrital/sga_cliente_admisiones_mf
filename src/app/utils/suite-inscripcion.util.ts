/**
 * Clasificación de la respuesta de `GET admision/suite?periodo_id=&dependencia_id=&tipo_inscripcion_id=`.
 *
 * Criterio único para la alerta de suite pendiente y la pantalla de definición de suite:
 * - El CRUD responde `200` con `Data: [{}]` cuando no hay filas (no `Data: []`).
 * - El MID responde `404` con `{ Success: false, Status: 404 }` cuando el CRUD devuelve
 *   `Data: []` o falla.
 * Por eso se clasifica por el CONTENIDO de `Data[0]` y además se tolera el `404`.
 */
export type EstadoSuite = 'configurada' | 'faltante' | 'desconocida';

export function clasificarSuite(respuesta: any): EstadoSuite {
  if (respuesta === null || respuesta === undefined) {
    return 'desconocida';
  }
  if (respuesta.Success === false) {
    return 'desconocida';
  }
  const data = Array.isArray(respuesta) ? respuesta : respuesta.Data;
  if (!Array.isArray(data)) {
    return 'desconocida';
  }
  if (data.length === 0) {
    return 'faltante';
  }
  const primera: any = data[0];
  if (primera === null || typeof primera !== 'object') {
    return 'desconocida';
  }
  return Object.keys(primera).length > 0 ? 'configurada' : 'faltante';
}

/**
 * Determina si un error de la consulta de suite significa "no existe suite"
 * (404 del MID o cuerpo con Status 404 / mensaje de no encontrada).
 * `RequestManager` relanza el cuerpo del error, no el `HttpErrorResponse`.
 */
export function esSuiteNoEncontrada(error: any): boolean {
  const status = Number(error?.Status ?? error?.error?.Status ?? error?.status);
  if (status === 404) {
    return true;
  }
  const mensaje = String(error?.Message ?? error?.error?.Message ?? error?.message ?? '');
  return /no se encontr[oó] suite/i.test(mensaje);
}
