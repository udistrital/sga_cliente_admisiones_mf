import { resumirCalculo } from './resumen-calculo.util';

describe('resumen del cálculo de la nota final', () => {
  const aspirantes = [{ Id: 1, Aspirantes: 'PRUEBA UNO' }, { Id: 2, Aspirantes: 'PRUEBA DOS' }, { Id: 3, Aspirantes: '' }];
  it('cuenta los calculados y nombra a quien faltó, con el motivo', () => {
    const respuesta = { Data: [
      { IdPersona: '1', NotaFinal: 0 },
      { IdPersona: '2', Motivo: 'faltan_criterios', Faltan: ['Entrevista', 'Examen'] },
      { IdPersona: '3', Motivo: 'sin_evaluacion' },
    ] };
    expect(resumirCalculo(respuesta, aspirantes)).toEqual({ calculados: 1, faltantes: [
      { nombre: 'PRUEBA DOS', motivo: 'faltan_criterios', criterios: 'Entrevista, Examen' },
      { nombre: '3', motivo: 'sin_evaluacion', criterios: '' },
    ] });
  });
  it('sin datos no cuenta a nadie', () => {
    expect(resumirCalculo({ Data: null }, aspirantes)).toEqual({ calculados: 0, faltantes: [] });
  });
});
