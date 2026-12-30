import { aplicarPuntajeMinimo, asignacionesADesactivar, leerExamenEstado, puntajeMinimoValido } from './criterio-admision.util';

describe('puntaje mínimo del examen de Estado', () => {
  it('acepta enteros de 0 a 500 y vacío', () => {
    for (const v of ['', null, undefined, 0, '0', '300', 500, ' 250 ']) { expect(puntajeMinimoValido(v)).toBe(true); }
  });
  it('rechaza lo demás', () => {
    for (const v of [501, '-1', '3.5', '3,5', 'abc', '1e2']) { expect(puntajeMinimoValido(v)).toBe(false); }
  });
  it('lo envía solo en el examen de Estado y solo con Guardar', () => {
    const casos: [any, boolean, boolean, any][] = [
      ['300', true, true, 300], ['', true, true, 0], ['300', true, false, 250], ['300', false, true, 250], ['900', true, true, 250],
    ];
    for (const [valor, examen, conGuardar, esperado] of casos) {
      const requisito = { PuntajeMinimoExamenEstado: 250 };
      aplicarPuntajeMinimo(requisito, valor, examen, conGuardar);
      expect(requisito.PuntajeMinimoExamenEstado).toBe(esperado);
    }
  });
  it('no lo añade a una asignación nueva creada por el guardado automático', () => {
    const nueva: any = {};
    aplicarPuntajeMinimo(nueva, '300', true, false);
    expect(nueva).toEqual({});
  });
  it('lee el mínimo y la vigencia del registro', () => {
    expect(leerExamenEstado({ PuntajeMinimoExamenEstado: 280, PorcentajeEspecifico: '{"vigencia":5}' }))
      .toEqual({ valorMinimo: 280, vigencia: 5 });
    expect(leerExamenEstado({ PorcentajeEspecifico: '{}' })).toEqual({ valorMinimo: 0, vigencia: 0 });
  });
});

describe('asignaciones de criterios desactivados', () => {
  const registro = (id: number, criterio: number, activo = true) => ({ Id: id, Activo: activo, RequisitoId: { Id: criterio } });
  it('desactiva solo las quitadas de criterios vigentes: ignora las de 56 y 93', () => {
    const registros = [registro(1, 1), registro(2, 71), registro(3, 56), registro(4, 93), registro(5, 2, false)];
    const resultado = asignacionesADesactivar(registros, [{ Id: 1 }], [{ Id: 1 }, { Id: 71 }, { Id: 2 }]);
    expect(resultado.map(r => r.Id)).toEqual([2]);
    expect(registros[2].Activo).toBe(true);
    expect(registros[3].Activo).toBe(true);
  });
});
