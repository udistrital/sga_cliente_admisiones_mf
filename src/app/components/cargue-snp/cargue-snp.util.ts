// Lógica del cargue de SNP que no depende de Angular: lectura del archivo de PRISMA, partición en bloques y envío
// secuencial con reintentos por avance. El cruce con inscripciones y el cálculo de la nota los hace el MID.
// Nada de lo que pasa por aquí (documentos, SNP) se escribe en la consola.

export interface FilaArchivo {
  Linea: number;      // número de línea original del archivo (1 = primera línea, contando encabezado y líneas vacías)
  Columnas: string[];
}

export interface ArchivoLeido {
  encabezado: string[] | null;
  filas: FilaArchivo[];
  delimitador: string;
}

export interface DetalleFila {
  Linea: number;
  Snp?: string;
  Documento?: string;
  Categoria: string;
  ProgramaId?: number;
  InscripcionId?: number;
  Motivo?: string;
  DocumentosInscripcion?: string[];
  Nota?: string;
}

export interface RespuestaBloque {
  Conteos: Record<string, number>;
  Detalle: DetalleFila[];
  Omitidas: number;
  RepetidasIguales: number;
  SinProcesar: number[];
}

export interface ErrorEnvio {
  estado: number;     // estado HTTP (0 = sin respuesta)
  mensaje: string;
}

export type EstadoCargue = 'completo' | 'cancelado' | 'detenido';

export interface ResultadoCargue {
  estado: EstadoCargue;
  motivo?: string;               // por qué se detuvo (estado 'detenido')
  conteos: Record<string, number>;
  detalle: DetalleFila[];        // ordenado por número de línea del archivo
  omitidas: number;
  repetidasIguales: number;
  filasTotales: number;          // filas con datos que se intentaron cargar
  filasProcesadas: number;       // filas que el MID resolvió (cualquier categoría)
  lineasSinEnviar: number[];     // nunca llegaron al MID (cancelado o detenido antes de su bloque)
  lineasSinProcesar: number[];   // llegaron al MID pero este no alcanzó a procesarlas
}

export interface Progreso {
  bloque: number;
  totalBloques: number;
  filasProcesadas: number;
  filasTotales: number;
}

export const DELIMITADORES = [',', ';', '\t', '|'];
export const COLUMNA_SNP = 'CODREGSNP';
export const COLUMNA_DOCUMENTO = 'NODOCIDENT';
const POSICION_SNP = 0;
const POSICION_DOCUMENTO = 3;
// Estados HTTP que no traen datos del servidor y que el MID garantiza (502) o permite (el resto) reenviar.
export const ESTADOS_TRANSITORIOS = [0, 502, 503, 504];

// ---------------------------------------------------------------------------------------------------------------
// Lectura

/** Parte una línea respetando campos entre comillas dobles. */
export function partirLinea(linea: string, delimitador: string): string[] {
  const campos: string[] = [];
  let actual = '';
  let entreComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (entreComillas) {
      if (c === '"' && linea[i + 1] === '"') { actual += '"'; i++; }
      else if (c === '"') { entreComillas = false; }
      else { actual += c; }
    } else if (c === '"') {
      entreComillas = true;
    } else if (c === delimitador) {
      campos.push(actual);
      actual = '';
    } else {
      actual += c;
    }
  }
  campos.push(actual);
  return campos.map(x => x.trim());
}

/**
 * Lee el contenido del archivo. Solo descarta el encabezado (se devuelve aparte, para que el MID ubique las columnas
 * por nombre) y las líneas vacías; el resto va tal cual, con su número de línea original.
 */
export function leerArchivo(contenido: string): ArchivoLeido {
  const lineas = contenido.replace(/^﻿/, '').split(/\r?\n/);
  const primera = lineas.find(l => l.trim().length > 0) ?? '';
  const esEncabezado = (l: string) => l.toUpperCase().includes(COLUMNA_SNP);
  let delimitador = ',';
  if (esEncabezado(primera)) {
    let mejor = 0;
    for (const d of DELIMITADORES) {
      const n = primera.split(d).length - 1;
      if (n > mejor) { mejor = n; delimitador = d; }
    }
  }
  let encabezado: string[] | null = null;
  const filas: FilaArchivo[] = [];
  lineas.forEach((texto, i) => {
    if (texto.trim().length === 0) return;
    const columnas = partirLinea(texto, delimitador);
    // El encabezado es la primera línea con datos si alguna de sus columnas se llama CODREGSNP (en cualquier posición).
    if (encabezado === null && filas.length === 0 && columnas.some(c => c.toUpperCase() === COLUMNA_SNP)) {
      encabezado = columnas;
      return;
    }
    filas.push({ Linea: i + 1, Columnas: columnas });
  });
  return { encabezado, filas, delimitador };
}

// ---------------------------------------------------------------------------------------------------------------
// Bloques

function claveDocumento(valor: string): string {
  return valor.trim().toUpperCase().replace(/^0+(?=.)/, '');
}

/**
 * Agrupa las filas que se relacionan (mismo documento o mismo SNP) y las reparte en bloques de a lo sumo `tamano`
 * filas sin partir nunca un grupo: el MID resuelve repetidas y conflictos dentro de un mismo bloque. Un grupo mayor
 * que `tamano` va solo en su bloque. Los grupos se ordenan por su primera línea y las filas de cada grupo por línea.
 */
export function agruparEnBloques(filas: FilaArchivo[], encabezado: string[] | null, tamano: number): FilaArchivo[][] {
  const posicion = (nombre: string, defecto: number) => {
    const i = encabezado ? encabezado.findIndex(c => c.trim().toUpperCase() === nombre) : -1;
    return i >= 0 ? i : defecto;
  };
  const iSnp = posicion(COLUMNA_SNP, POSICION_SNP);
  const iDoc = posicion(COLUMNA_DOCUMENTO, POSICION_DOCUMENTO);

  const padre = filas.map((_, i) => i);
  const raiz = (i: number): number => {
    while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i]; }
    return i;
  };
  const unir = (a: number, b: number) => { padre[raiz(a)] = raiz(b); };
  const primeraConClave = new Map<string, number>();
  filas.forEach((f, i) => {
    const claves: string[] = [];
    const doc = claveDocumento(f.Columnas[iDoc] ?? '');
    const snp = (f.Columnas[iSnp] ?? '').trim().toUpperCase();
    if (doc) claves.push('d:' + doc);
    if (snp) claves.push('s:' + snp);
    for (const k of claves) {
      const previa = primeraConClave.get(k);
      if (previa === undefined) primeraConClave.set(k, i); else unir(i, previa);
    }
  });

  const grupos = new Map<number, FilaArchivo[]>();
  filas.forEach((f, i) => {
    const r = raiz(i);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r)!.push(f);
  });
  const ordenados = [...grupos.values()]
    .map(g => g.sort((a, b) => a.Linea - b.Linea))
    .sort((a, b) => a[0].Linea - b[0].Linea);

  const bloques: FilaArchivo[][] = [];
  let actual: FilaArchivo[] = [];
  for (const g of ordenados) {
    if (actual.length > 0 && actual.length + g.length > tamano) {
      bloques.push(actual);
      actual = [];
    }
    actual.push(...g);
    if (actual.length >= tamano) {
      bloques.push(actual);
      actual = [];
    }
  }
  if (actual.length > 0) bloques.push(actual);
  return bloques;
}

// ---------------------------------------------------------------------------------------------------------------
// Envío

export interface OpcionesEnvio {
  /** Se consulta al terminar cada respuesta: si es verdadero se detiene el envío (el bloque en curso ya terminó). */
  cancelado: () => boolean;
  alAvanzar?: (p: Progreso) => void;
  esperar?: (ms: number) => Promise<void>;
  /** Reenvíos permitidos tras un fallo transitorio (502, 503, 504, sin respuesta) que no avanzó nada. */
  reintentosTransitorios?: number;
  pausaMs?: number;
}

/**
 * Envía los bloques en secuencia. Dentro de un bloque, lo que el MID devuelve como `SinProcesar` se reenvía mientras
 * cada respuesta deje menos filas pendientes que la anterior; si una respuesta no avanza nada, se detiene y se reporta.
 * Un fallo transitorio sin respuesta (el MID garantiza que en el 502 no escribió nada) se reenvía una vez; si el
 * reenvío tampoco avanza, se detiene. Cualquier otro error detiene el cargue. `error_escritura` no se reintenta:
 * viene en el detalle como cualquier otra categoría.
 */
export async function ejecutarCargue(
  bloques: FilaArchivo[][],
  encabezado: string[] | null,
  enviar: (filas: FilaArchivo[], encabezado: string[] | null) => Promise<RespuestaBloque>,
  opciones: OpcionesEnvio,
): Promise<ResultadoCargue> {
  const esperar = opciones.esperar ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
  const reintentosTransitorios = opciones.reintentosTransitorios ?? 1;
  const pausaMs = opciones.pausaMs ?? 500;
  const filasTotales = bloques.reduce((n, b) => n + b.length, 0);
  const res: ResultadoCargue = {
    estado: 'completo', conteos: {}, detalle: [], omitidas: 0, repetidasIguales: 0,
    filasTotales, filasProcesadas: 0, lineasSinEnviar: [], lineasSinProcesar: [],
  };
  const sinEnviarDesde = (desde: number) => {
    res.lineasSinEnviar = bloques.slice(desde).flat().map(f => f.Linea);
  };
  const terminar = (): ResultadoCargue => {
    res.detalle.sort((a, b) => a.Linea - b.Linea || (a.ProgramaId ?? 0) - (b.ProgramaId ?? 0));
    res.lineasSinEnviar.sort((a, b) => a - b);
    res.lineasSinProcesar.sort((a, b) => a - b);
    return res;
  };

  for (let b = 0; b < bloques.length; b++) {
    if (opciones.cancelado()) {
      res.estado = 'cancelado';
      sinEnviarDesde(b);
      return terminar();
    }
    let pendientes = bloques[b];
    let fallosTransitorios = 0;
    while (pendientes.length > 0) {
      let respuesta: RespuestaBloque;
      try {
        respuesta = await enviar(pendientes, encabezado);
      } catch (e) {
        const err = e as ErrorEnvio;
        const transitorio = ESTADOS_TRANSITORIOS.includes(err?.estado);
        if (transitorio && fallosTransitorios < reintentosTransitorios && !opciones.cancelado()) {
          fallosTransitorios++;
          await esperar(pausaMs);
          continue;
        }
        res.estado = 'detenido';
        res.motivo = err?.mensaje || 'error al comunicarse con el servidor';
        res.lineasSinProcesar.push(...pendientes.map(f => f.Linea));
        sinEnviarDesde(b + 1);
        return terminar();
      }
      fallosTransitorios = 0;

      for (const [k, v] of Object.entries(respuesta.Conteos ?? {})) {
        res.conteos[k] = (res.conteos[k] ?? 0) + (v as number);
      }
      res.detalle.push(...(respuesta.Detalle ?? []));
      res.omitidas += respuesta.Omitidas ?? 0;
      res.repetidasIguales += respuesta.RepetidasIguales ?? 0;

      const sin = new Set<number>(respuesta.SinProcesar ?? []);
      const siguientes = pendientes.filter(f => sin.has(f.Linea));
      res.filasProcesadas += pendientes.length - siguientes.length;
      opciones.alAvanzar?.({ bloque: b + 1, totalBloques: bloques.length, filasProcesadas: res.filasProcesadas, filasTotales });

      if (siguientes.length > 0 && siguientes.length >= pendientes.length) {
        res.estado = 'detenido';
        res.motivo = 'sin_avance';
        res.lineasSinProcesar.push(...siguientes.map(f => f.Linea));
        sinEnviarDesde(b + 1);
        return terminar();
      }
      pendientes = siguientes;
      if (pendientes.length > 0) await esperar(pausaMs);
    }
  }
  if (opciones.cancelado()) res.estado = 'cancelado';
  return terminar();
}

// ---------------------------------------------------------------------------------------------------------------
// Reporte

/** Celda de CSV: entre comillas y con una comilla simple delante si pudiera leerse como fórmula en una hoja de cálculo. */
export function celdaCsv(valor: unknown): string {
  let t = valor === undefined || valor === null ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}

export function detalleACsv(detalle: DetalleFila[], categoriaEtiqueta: (c: string) => string, encabezados: string[]): string {
  const filas = detalle.map(d => [
    d.Linea, d.Snp, d.Documento, categoriaEtiqueta(d.Categoria), d.ProgramaId, d.InscripcionId,
    d.Motivo, (d.DocumentosInscripcion ?? []).join(' / '), d.Nota,
  ].map(celdaCsv).join(','));
  return '﻿' + [encabezados.map(celdaCsv).join(','), ...filas].join('\r\n');
}
