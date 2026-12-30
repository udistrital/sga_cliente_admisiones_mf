/** Filtro de puntaje mínimo de pregrado: peticiones al MID y lectura de su respuesta. */

export interface AspirantePuntaje {
  InscripcionId: number;
  Nombre: string;
  Documento: string;
  Global: number | string | null;
  Detalle?: string;
}

export interface ResultadoPuntajeMinimo {
  Aplicado: boolean;
  Motivo?: string;
  Criterios?: string[];
  Minimo: number;
  Revisados: number;
  Conservan: number;
  NoAdmitidos: AspirantePuntaje[];
  Pendientes: AspirantePuntaje[];
  Errores: AspirantePuntaje[];
  Omitidos: AspirantePuntaje[];
}

export function cuerpoVistaPrevia(proyecto: number, periodo: number) {
  return { proyecto: String(proyecto), periodo: String(periodo) };
}

/** Al aplicar se manda lo que se mostró, para que el MID no cambie a nadie que no estuviera en la vista previa. */
export function cuerpoAplicar(proyecto: number, periodo: number, vista: ResultadoPuntajeMinimo) {
  return {
    ...cuerpoVistaPrevia(proyecto, periodo),
    aplicar: true,
    minimo: vista.Minimo,
    inscripciones: vista.NoAdmitidos.map(a => a.InscripcionId),
  };
}

export function puedeAplicar(vista: ResultadoPuntajeMinimo | null): boolean {
  return !!vista && !vista.Aplicado && !vista.Motivo && vista.NoAdmitidos.length > 0;
}

/** El resultado de la respuesta del MID; null si no tiene la forma esperada. */
export function leerResultado(respuesta: any): ResultadoPuntajeMinimo | null {
  const data = respuesta?.Data;
  const listas = ['NoAdmitidos', 'Pendientes', 'Errores', 'Omitidos'];
  return respuesta?.Success === true && data && listas.every(l => Array.isArray(data[l])) ? data : null;
}
