import {
  agruparEnBloques, celdaCsv, ejecutarCargue, ErrorEnvio, FilaArchivo, leerArchivo, partirLinea, RespuestaBloque,
} from './cargue-snp.util';

const ENCABEZADO = 'CODREGSNP,NOMBRE,TIPODOCIDE,NODOCIDENT';

function fila(linea: number, snp: string, doc: string): FilaArchivo {
  return { Linea: linea, Columnas: [snp, 'X', 'TI', doc] };
}

function respuesta(procesadas: FilaArchivo[], sinProcesar: number[] = []): RespuestaBloque {
  const hechas = procesadas.filter(f => !sinProcesar.includes(f.Linea));
  return {
    Conteos: { guardadas: hechas.length }, Omitidas: 0, RepetidasIguales: 0, SinProcesar: sinProcesar,
    Detalle: hechas.map(f => ({ Linea: f.Linea, Categoria: 'guardadas', Nota: 'n' })),
  };
}

describe('cargue-snp.util: lectura', () => {
  it('separa el encabezado, descarta líneas vacías y conserva el número de línea original', () => {
    const a = leerArchivo(`${ENCABEZADO}\r\n\r\nAC1,A,TI,10\n\nAC2,B,TI,20\n`);
    expect(a.encabezado).toEqual(['CODREGSNP', 'NOMBRE', 'TIPODOCIDE', 'NODOCIDENT']);
    expect(a.filas.map(f => f.Linea)).toEqual([3, 5]);
  });

  it('reconoce el encabezado aunque CODREGSNP no sea la primera columna', () => {
    const a = leerArchivo('OBSERVACIONES,CODREGSNP,NODOCIDENT\n,AC1,10');
    expect(a.encabezado).toEqual(['OBSERVACIONES', 'CODREGSNP', 'NODOCIDENT']);
    expect(a.filas.map(f => f.Linea)).toEqual([2]);
  });

  it('sin encabezado todas las líneas con datos son filas', () => {
    const a = leerArchivo('AC1,A,TI,10\nAC2,B,TI,20');
    expect(a.encabezado).toBeNull();
    expect(a.filas.length).toBe(2);
  });

  it('detecta el delimitador por el encabezado y respeta campos entre comillas', () => {
    expect(leerArchivo('CODREGSNP;NOMBRE;NODOCIDENT\nAC1;A;10').delimitador).toBe(';');
    expect(partirLinea('AC1,"PEREZ, ANA",10', ',')).toEqual(['AC1', 'PEREZ, ANA', '10']);
  });

  it('ignora la marca de orden de bytes', () => {
    expect(leerArchivo('﻿' + ENCABEZADO + '\nAC1,A,TI,10').encabezado).not.toBeNull();
  });

  it('las celdas que parecen fórmula llevan una comilla delante en el CSV', () => {
    expect(celdaCsv('=1+1')).toBe('"\'=1+1"');
    expect(celdaCsv('a"b')).toBe('"a""b"');
  });
});

describe('cargue-snp.util: bloques', () => {
  it('nunca parte un grupo con el mismo documento ni el mismo SNP', () => {
    const filas = [
      fila(2, 'AC1', '10'), fila(3, 'AC2', '20'), fila(4, 'AC3', '10'), // 10 aparece en 2 y 4
      fila(5, 'AC4', '30'), fila(6, 'AC4', '40'),                       // mismo SNP, documentos distintos
      fila(7, 'AC5', '50'),
    ];
    const bloques = agruparEnBloques(filas, null, 2);
    for (const par of [[2, 4], [5, 6]]) {
      expect(bloques.filter(b => par.every(l => b.some(f => f.Linea === l))).length).toBe(1);
    }
    expect(bloques.flat().length).toBe(filas.length);
  });

  it('un grupo mayor que el bloque va solo; el resto se reparte sin pasarse del tamaño', () => {
    const filas = [fila(2, 'A1', '1'), fila(3, 'A2', '1'), fila(4, 'A3', '1'), fila(5, 'B', '2'), fila(6, 'C', '3'), fila(7, 'D', '4')];
    const bloques = agruparEnBloques(filas, null, 2);
    expect(bloques.map(b => b.map(f => f.Linea))).toEqual([[2, 3, 4], [5, 6], [7]]);
  });

  it('ubica documento y SNP por nombre cuando hay encabezado', () => {
    const enc = ['NODOCIDENT', 'CODREGSNP'];
    const filas: FilaArchivo[] = [{ Linea: 2, Columnas: ['10', 'AC1'] }, { Linea: 3, Columnas: ['20', 'AC2'] }, { Linea: 4, Columnas: ['10', 'AC3'] }];
    const bloques = agruparEnBloques(filas, enc, 2);
    expect(bloques[0].map(f => f.Linea)).toEqual([2, 4]);
  });

  it('los ceros a la izquierda no separan un mismo documento', () => {
    const bloques = agruparEnBloques([fila(2, 'A1', '0010'), fila(3, 'A2', '20'), fila(4, 'A3', '10')], null, 2);
    expect(bloques[0].map(f => f.Linea)).toEqual([2, 4]);
  });
});

describe('cargue-snp.util: envío', () => {
  const sinEspera = { esperar: () => Promise.resolve(), cancelado: () => false };

  it('envía los bloques en orden y el reporte sale ordenado por línea', async () => {
    const bloques = [[fila(5, 'A', '1'), fila(6, 'B', '2')], [fila(2, 'C', '3')]];
    const enviados: number[][] = [];
    const r = await ejecutarCargue(bloques, null, async f => { enviados.push(f.map(x => x.Linea)); return respuesta(f); }, sinEspera);
    expect(enviados).toEqual([[5, 6], [2]]);
    expect(r.estado).toBe('completo');
    expect(r.conteos['guardadas']).toBe(3);
    expect(r.detalle.map(d => d.Linea)).toEqual([2, 5, 6]);
  });

  it('manda el encabezado en cada bloque', async () => {
    const vistos: (string[] | null)[] = [];
    await ejecutarCargue([[fila(2, 'A', '1')], [fila(3, 'B', '2')]], ['CODREGSNP'], async (f, e) => { vistos.push(e); return respuesta(f); }, sinEspera);
    expect(vistos).toEqual([['CODREGSNP'], ['CODREGSNP']]);
  });

  it('reenvía lo sin procesar mientras cada respuesta avance, sin tope fijo', async () => {
    const filas = [1, 2, 3, 4, 5].map(i => fila(i + 1, 'S' + i, String(i)));
    let llamadas = 0;
    const r = await ejecutarCargue([filas], null, async f => {
      llamadas++;
      // cada vuelta procesa solo una fila
      return respuesta(f, f.slice(1).map(x => x.Linea));
    }, sinEspera);
    expect(llamadas).toBe(5);
    expect(r.estado).toBe('completo');
    expect(r.filasProcesadas).toBe(5);
    expect(r.conteos['guardadas']).toBe(5);
  });

  it('se detiene y reporta si una respuesta no avanza nada', async () => {
    const filas = [fila(2, 'A', '1'), fila(3, 'B', '2')];
    let llamadas = 0;
    const r = await ejecutarCargue([filas, [fila(4, 'C', '3')]], null, async f => {
      llamadas++;
      return llamadas === 1 ? respuesta(f, [3]) : respuesta(f, f.map(x => x.Linea));
    }, sinEspera);
    expect(llamadas).toBe(2);
    expect(r.estado).toBe('detenido');
    expect(r.motivo).toBe('sin_avance');
    expect(r.lineasSinProcesar).toEqual([3]);
    expect(r.lineasSinEnviar).toEqual([4]);
  });

  it('un 502 se reenvía una vez; si el reenvío sale bien el cargue sigue', async () => {
    let llamadas = 0;
    const r = await ejecutarCargue([[fila(2, 'A', '1')]], null, async f => {
      llamadas++;
      if (llamadas === 1) throw { estado: 502, mensaje: 'tiempo agotado' } as ErrorEnvio;
      return respuesta(f);
    }, sinEspera);
    expect(llamadas).toBe(2);
    expect(r.estado).toBe('completo');
  });

  it('dos fallos transitorios seguidos detienen el cargue', async () => {
    const r = await ejecutarCargue([[fila(2, 'A', '1')], [fila(3, 'B', '2')]], null, async () => {
      throw { estado: 502, mensaje: 'tiempo agotado' } as ErrorEnvio;
    }, sinEspera);
    expect(r.estado).toBe('detenido');
    expect(r.motivo).toBe('tiempo agotado');
    expect(r.lineasSinProcesar).toEqual([2]);
    expect(r.lineasSinEnviar).toEqual([3]);
  });

  it('un error que no es transitorio detiene sin reenviar', async () => {
    let llamadas = 0;
    const r = await ejecutarCargue([[fila(2, 'A', '1')]], null, async () => {
      llamadas++;
      throw { estado: 400, mensaje: 'solicitud inválida' } as ErrorEnvio;
    }, sinEspera);
    expect(llamadas).toBe(1);
    expect(r.estado).toBe('detenido');
  });

  it('cancelar termina el bloque en curso, no envía los demás y devuelve lo alcanzado', async () => {
    let cancelar = false;
    const bloques = [[fila(2, 'A', '1')], [fila(3, 'B', '2')], [fila(4, 'C', '3')]];
    const r = await ejecutarCargue(bloques, null, async f => { cancelar = true; return respuesta(f); },
      { esperar: () => Promise.resolve(), cancelado: () => cancelar });
    expect(r.estado).toBe('cancelado');
    expect(r.filasProcesadas).toBe(1);
    expect(r.lineasSinEnviar).toEqual([3, 4]);
    expect(r.conteos['guardadas']).toBe(1);
  });

  it('error_escritura no se reintenta: la fila queda reportada y el cargue sigue', async () => {
    let llamadas = 0;
    const r = await ejecutarCargue([[fila(2, 'A', '1')], [fila(3, 'B', '2')]], null, async f => {
      llamadas++;
      return {
        Conteos: { error_escritura: 1 }, Omitidas: 0, RepetidasIguales: 0, SinProcesar: [],
        Detalle: [{ Linea: f[0].Linea, Categoria: 'error_escritura', Motivo: 'tiempo agotado' }],
      };
    }, sinEspera);
    expect(llamadas).toBe(2);
    expect(r.estado).toBe('completo');
    expect(r.conteos['error_escritura']).toBe(2);
  });
});
