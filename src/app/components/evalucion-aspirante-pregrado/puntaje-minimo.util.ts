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
  /** Por qué no se cambia a nadie; puede haber varios. */
  Motivos?: string[];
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
  return !!vista && !vista.Aplicado && !vista.Motivos?.length && vista.NoAdmitidos.length > 0;
}

/** Los conteos que se muestran en recuadros; errores y omitidos solo si los hay. */
export function cifrasDe(vista: ResultadoPuntajeMinimo): { etiqueta: string, valor: number }[] {
  const cifra = (clave: string, valor: number) => ({ etiqueta: 'puntajeMinimo.' + clave, valor });
  return [
    cifra('revisados', vista.Revisados),
    cifra('conservan', vista.Conservan),
    cifra(vista.Aplicado ? 'pasaron' : 'pasaran', vista.NoAdmitidos.length),
    cifra('pendientes', vista.Pendientes.length),
    ...(vista.Errores.length ? [cifra('errores', vista.Errores.length)] : []),
    ...(vista.Omitidos.length ? [cifra('omitidos', vista.Omitidos.length)] : []),
  ];
}

/** Una tabla por grupo con filas; la columna de observación solo aparece si alguna fila la tiene. */
export function gruposDe(vista: ResultadoPuntajeMinimo) {
  return [
    { titulo: vista.Aplicado ? 'puntajeMinimo.pasaron' : 'puntajeMinimo.pasaran', filas: vista.NoAdmitidos },
    { titulo: 'puntajeMinimo.pendientes', filas: vista.Pendientes },
    { titulo: 'puntajeMinimo.errores', filas: vista.Errores },
    { titulo: 'puntajeMinimo.omitidos', filas: vista.Omitidos },
  ].filter(g => g.filas.length).map(g => ({
    ...g,
    columnas: ['nombre', 'documento', 'global', ...(g.filas.some(f => f.Detalle) ? ['detalle'] : [])],
  }));
}

/** El resultado de la respuesta del MID; null si no tiene la forma esperada. */
export function leerResultado(respuesta: any): ResultadoPuntajeMinimo | null {
  const data = respuesta?.Data;
  const listas = ['NoAdmitidos', 'Pendientes', 'Errores', 'Omitidos'];
  if (respuesta?.Success !== true || !data || !listas.every(l => Array.isArray(data[l]))) return null;
  // un MID anterior envía un solo motivo en "Motivo"
  return data.Motivo && !data.Motivos ? { ...data, Motivos: [data.Motivo] } : data;
}
