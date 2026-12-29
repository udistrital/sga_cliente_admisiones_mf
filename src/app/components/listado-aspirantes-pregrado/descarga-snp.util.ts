import { celdaCsv, ESTADOS_TRANSITORIOS } from '../cargue-snp/cargue-snp.util';

/**
 * Descarga del archivo de SNP de pregrado (issue #389): lógica sin Angular, para poder probarla aparte.
 *
 *  1. recorrerPeriodo      pide al MID los bloques del periodo (toda la universidad) y reintenta una vez los "Sin verificar".
 *  2. consolidar           deja una línea por SNP, solo con quienes salen "Pago", y clasifica a los demás.
 *  3. formatoLineaSnp      ÚNICO lugar donde se define el formato de cada línea del archivo.
 */

// ---------------------------------------------------------------------------------------------------------------
// Tipos

export interface FilaDescarga {
  Orden: number;
  FichaId: number;
  InscripcionId: number;
  PersonaId: number;
  ProgramaId: number;
  Snp: string;
  DocumentoExamen: string;
  Documento: string;
  Nombre: string;
  Recibo: string;
  EstadoRecibo: string;
  /** AAAA-MM-DD; solo en recibos pendientes o vencidos que el JBPM conoce. */
  FechaLimite?: string;
  /** Por qué quedó "Sin verificar" cuando el JBPM sí respondió (varios recibos con estados distintos). */
  MotivoRecibo?: string;
}

export interface BloqueDescarga {
  Total: number;
  Desplazamiento: number;
  Siguiente: number;
  SinProcesar: number;
  Terminado: boolean;
  Filas: FilaDescarga[];
}

export interface ErrorBloque {
  estado: number;
  mensaje: string;
}

export interface ProgresoDescarga {
  fase: 'descarga' | 'reintento';
  hechas: number;
  total: number;
}

export interface ResultadoRecorrido {
  estado: 'completo' | 'cancelado' | 'detenido';
  motivo?: string;
  filas: FilaDescarga[];
  total: number;
  /** "Sin verificar" que había al terminar la primera pasada y se reintentaron. */
  reintentadas: number;
}

export interface OpcionesRecorrido {
  cancelado: () => boolean;
  alAvanzar?: (p: ProgresoDescarga) => void;
  esperar?: (ms: number) => Promise<void>;
  /** Reenvíos permitidos tras un fallo transitorio (502, 503, 504, sin respuesta). */
  reintentosTransitorios?: number;
  pausaMs?: number;
  limite?: number;
}

export const ESTADO_PAGO = 'Pago';
export const ESTADO_SIN_VERIFICAR = 'Sin verificar';
export const LIMITE_BLOQUE = 100;

// ---------------------------------------------------------------------------------------------------------------
// 1. Recorrido por bloques

/**
 * Pide los bloques en secuencia hasta terminar el periodo. Cada respuesta indica desde dónde pedir el siguiente
 * (`Siguiente`): las filas que el MID no alcanzó a verificar dentro de su presupuesto no vienen y se piden de nuevo.
 * Si una respuesta no avanza nada se detiene (sin_avance). Un fallo transitorio se reenvía una vez; cualquier otro
 * error detiene la descarga. Al terminar, los "Sin verificar" se reintentan una sola vez.
 */
export async function recorrerPeriodo(
  pedir: (desplazamiento: number, limite: number) => Promise<BloqueDescarga>,
  opciones: OpcionesRecorrido,
): Promise<ResultadoRecorrido> {
  const esperar = opciones.esperar ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
  const reintentosTransitorios = opciones.reintentosTransitorios ?? 1;
  const pausaMs = opciones.pausaMs ?? 500;
  const limite = opciones.limite ?? LIMITE_BLOQUE;
  const res: ResultadoRecorrido = { estado: 'completo', filas: [], total: 0, reintentadas: 0 };

  /** Una petición con su reintento transitorio. Devuelve el bloque o null si hay que detener (res ya quedó marcado). */
  const pedirConReintento = async (desplazamiento: number): Promise<BloqueDescarga | null> => {
    let fallos = 0;
    for (;;) {
      try {
        return await pedir(desplazamiento, limite);
      } catch (e) {
        const err = e as ErrorBloque;
        if (ESTADOS_TRANSITORIOS.includes(err?.estado) && fallos < reintentosTransitorios && !opciones.cancelado()) {
          fallos++;
          await esperar(pausaMs);
          continue;
        }
        res.estado = 'detenido';
        res.motivo = err?.mensaje || 'error al comunicarse con el servidor';
        return null;
      }
    }
  };

  // Primera pasada
  let desplazamiento = 0;
  for (;;) {
    if (opciones.cancelado()) { res.estado = 'cancelado'; return res; }
    const bloque = await pedirConReintento(desplazamiento);
    if (!bloque) return res;
    res.total = Math.max(res.total, bloque.Total);
    res.filas.push(...bloque.Filas);
    if (bloque.Terminado) {
      opciones.alAvanzar?.({ fase: 'descarga', hechas: res.total, total: res.total });
      break;
    }
    if (bloque.Siguiente <= desplazamiento) {
      res.estado = 'detenido';
      res.motivo = 'sin_avance';
      return res;
    }
    desplazamiento = bloque.Siguiente;
    opciones.alAvanzar?.({ fase: 'descarga', hechas: desplazamiento, total: res.total });
  }

  // Una pasada más para los "Sin verificar": se vuelven a pedir los bloques donde quedaron
  // Las que traen motivo no se reintentan: el JBPM respondió y volvería a decir lo mismo.
  const pendientes = res.filas.filter(f => f.EstadoRecibo === ESTADO_SIN_VERIFICAR && !f.MotivoRecibo);
  res.reintentadas = pendientes.length;
  if (pendientes.length === 0) return res;
  const porFicha = new Map<number, FilaDescarga>(res.filas.map(f => [f.FichaId, f]));
  const posiciones = pendientes.map(f => f.Orden - 1).sort((a, b) => a - b);
  let i = 0;
  let revisadas = 0;
  while (i < posiciones.length) {
    if (opciones.cancelado()) { res.estado = 'cancelado'; break; }
    const desde = posiciones[i];
    const bloque = await pedirConReintento(desde);
    if (!bloque) break;
    for (const f of bloque.Filas) {
      if (porFicha.has(f.FichaId)) porFicha.set(f.FichaId, f); // el estado nuevo reemplaza al anterior
    }
    // salta las posiciones que este bloque ya cubrió; si no cubrió ni la primera, se sigue con la siguiente (no se insiste)
    const hasta = Math.max(bloque.Siguiente, desde + 1);
    while (i < posiciones.length && posiciones[i] < hasta) { i++; revisadas++; }
    opciones.alAvanzar?.({ fase: 'reintento', hechas: revisadas, total: posiciones.length });
  }
  res.filas = res.filas.map(f => porFicha.get(f.FichaId) ?? f);
  return res;
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Consolidación: una línea por SNP, solo los pagados

export type CategoriaDescarga =
  | 'pendiente_pago' | 'vencido' | 'sin_recibo' | 'recibo_no_encontrado' | 'sin_verificar' | 'conflicto' | 'sin_snp';

/** Orden en que se muestran los conteos del reporte (los incluidos van primero). */
export const CATEGORIAS_REPORTE: CategoriaDescarga[] =
  ['pendiente_pago', 'vencido', 'sin_recibo', 'recibo_no_encontrado', 'sin_verificar', 'conflicto', 'sin_snp'];

const CATEGORIA_DE_ESTADO: Record<string, CategoriaDescarga> = {
  'Pendiente pago': 'pendiente_pago',
  'Vencido': 'vencido',
  'Sin recibo': 'sin_recibo',
  'Recibo no encontrado': 'recibo_no_encontrado',
  'Sin verificar': 'sin_verificar',
};

/** Si un SNP no tiene ninguna fila pagada se cuenta en la categoría más "recuperable" de sus filas. */
const PRECEDENCIA: CategoriaDescarga[] = ['sin_verificar', 'pendiente_pago', 'vencido', 'recibo_no_encontrado', 'sin_recibo'];

export interface LineaArchivo {
  snp: string;
  documento: string;
}

export interface Excluido {
  Categoria: CategoriaDescarga;
  Snp: string;
  DocumentoExamen: string;
  EstadoRecibo: string;
  Recibo: string;
  FechaLimite?: string;
  MotivoRecibo?: string;
  Nombre: string;
  Documento: string;
  ProgramaId: number;
  InscripcionId: number;
  PersonaId: number;
  /** Solo en conflicto: los documentos distintos con que aparece el mismo SNP. */
  DocumentosEnConflicto?: string[];
}

export interface Consolidado {
  lineas: LineaArchivo[];
  /** SNP distintos por categoría; "incluidos" es la cantidad de líneas del archivo. */
  conteos: Record<CategoriaDescarga, number> & { incluidos: number };
  excluidos: Excluido[];
  inscripcionesRevisadas: number;
  snpDistintos: number;
}

export function normalizarSnp(snp: unknown): string {
  return String(snp ?? '').trim().toUpperCase();
}

/** Documento del examen para comparar: sin ceros a la izquierda; vacío, 0 y 1 (valores de relleno) cuentan como "sin documento". */
export function normalizarDocumentoExamen(doc: unknown): string {
  const t = String(doc ?? '').trim().replace(/^0+(?=\d)/, '');
  return t === '' || t === '0' || t === '1' ? '' : t;
}

export function consolidar(filas: FilaDescarga[]): Consolidado {
  const conteos = { incluidos: 0, pendiente_pago: 0, vencido: 0, sin_recibo: 0, recibo_no_encontrado: 0, sin_verificar: 0, conflicto: 0, sin_snp: 0 };
  const lineas: LineaArchivo[] = [];
  const excluidos: Excluido[] = [];
  const grupos = new Map<string, FilaDescarga[]>();

  const aExcluido = (f: FilaDescarga, categoria: CategoriaDescarga, extra: Partial<Excluido> = {}): Excluido => ({
    Categoria: categoria, Snp: normalizarSnp(f.Snp), DocumentoExamen: String(f.DocumentoExamen ?? ''),
    EstadoRecibo: f.EstadoRecibo, Recibo: f.Recibo, FechaLimite: f.FechaLimite, MotivoRecibo: f.MotivoRecibo, Nombre: f.Nombre, Documento: f.Documento,
    ProgramaId: f.ProgramaId, InscripcionId: f.InscripcionId, PersonaId: f.PersonaId, ...extra,
  });

  for (const f of filas) {
    const snp = normalizarSnp(f.Snp);
    if (!snp) {
      conteos.sin_snp++;
      excluidos.push(aExcluido(f, 'sin_snp'));
      continue;
    }
    if (!grupos.has(snp)) grupos.set(snp, []);
    grupos.get(snp)!.push(f);
  }

  for (const [snp, grupo] of grupos) {
    const pagadas = grupo.filter(f => f.EstadoRecibo === ESTADO_PAGO);
    if (pagadas.length > 0) {
      const documentos = [...new Set(grupo.map(f => normalizarDocumentoExamen(f.DocumentoExamen)).filter(d => d !== ''))];
      if (documentos.length > 1) {
        conteos.conflicto++;
        for (const f of grupo) excluidos.push(aExcluido(f, 'conflicto', { DocumentosEnConflicto: documentos }));
        continue;
      }
      conteos.incluidos++;
      lineas.push({ snp, documento: documentos[0] ?? '' });
      continue;
    }
    const categorias = grupo.map(f => CATEGORIA_DE_ESTADO[f.EstadoRecibo] ?? 'sin_verificar');
    const categoria = PRECEDENCIA.find(c => categorias.includes(c)) ?? 'sin_verificar';
    conteos[categoria]++;
    for (const f of grupo) excluidos.push(aExcluido(f, categoria));
  }

  return { lineas, conteos, excluidos, inscripcionesRevisadas: filas.length, snpDistintos: grupos.size };
}

// ---------------------------------------------------------------------------------------------------------------
// Motivo de cada excluido

/** Traduce una clave con parámetros; el componente le pasa TranslateService.instant. */
export type Traductor = (clave: string, parametros?: Record<string, unknown>) => string;

/** Frase que explica por qué el SNP no entró al archivo (la misma en pantalla y en el CSV). */
export function motivoDeExcluido(e: Excluido, t: Traductor): string {
  const recibo = e.Recibo || '';
  switch (e.Categoria) {
    case 'pendiente_pago':
      return e.FechaLimite
        ? t('listado_pregrado.motivo.pendiente_pago_fecha', { recibo, fecha: e.FechaLimite })
        : t('listado_pregrado.motivo.pendiente_pago', { recibo });
    case 'vencido':
      return e.FechaLimite
        ? t('listado_pregrado.motivo.vencido_fecha', { recibo, fecha: e.FechaLimite })
        : t('listado_pregrado.motivo.vencido', { recibo });
    case 'sin_recibo':
      return t('listado_pregrado.motivo.sin_recibo');
    case 'recibo_no_encontrado':
      return t('listado_pregrado.motivo.recibo_no_encontrado', { recibo });
    case 'sin_verificar':
      return t(e.MotivoRecibo ? 'listado_pregrado.motivo.varios_recibos' : 'listado_pregrado.motivo.sin_verificar', { recibo });
    case 'conflicto':
      return t('listado_pregrado.motivo.conflicto', { documentos: (e.DocumentosEnConflicto ?? []).join(' ' + t('listado_pregrado.motivo.y') + ' ') });
    case 'sin_snp':
      return t('listado_pregrado.motivo.sin_snp');
  }
  return '';
}

/** Texto en el que busca el filtro de la tabla de excluidos. */
export function textoDeExcluido(e: Excluido, motivo: string, categoria: string): string {
  return [e.Snp, e.DocumentoExamen, e.Nombre, e.Documento, e.Recibo, e.EstadoRecibo, categoria, motivo].join(' ').toLowerCase();
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Formato del archivo (único punto a cambiar si se confirma otro formato para PRISMA)

/** Una línea del archivo: `snp, documento` (separador coma y espacio), igual que la descarga anterior. */
export function formatoLineaSnp(linea: LineaArchivo): string {
  return `${linea.snp}, ${linea.documento}`;
}

/** Contenido del archivo: una línea por SNP, separadas por salto de línea y sin encabezado. */
export function contenidoArchivo(lineas: LineaArchivo[]): string {
  return lineas.map(formatoLineaSnp).join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// Reporte de excluidos en CSV

export function excluidosACsv(
  excluidos: Excluido[],
  etiquetaCategoria: (c: string) => string,
  nombrePrograma: (id: number) => string,
  motivo: (e: Excluido) => string,
  encabezados: string[],
): string {
  const filas = excluidos.map(e => [
    e.Snp, e.DocumentoExamen, etiquetaCategoria(e.Categoria), e.EstadoRecibo, e.Recibo, e.Nombre, e.Documento,
    nombrePrograma(e.ProgramaId), e.InscripcionId, e.PersonaId, motivo(e),
  ].map(celdaCsv).join(','));
  return '﻿' + [encabezados.map(celdaCsv).join(','), ...filas].join('\r\n');
}
