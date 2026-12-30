import { criteriosCalificables, filaDeInscripcion, muestraEvaluar } from './listado-pregrado.util';

const requisito = (id: number, nombre: string, peso: number, examen = false) =>
  ({ Id: 400 + id, PorcentajeGeneral: peso, RequisitoId: { Id: id, Nombre: nombre, ExamenEstado: examen } });
const inscripcion = (estado: number, credencial: any = 7) =>
  ({ Id: 1, Credencial: credencial, EstadoInscripcionId: { Id: estado, Nombre: 'ESTADO ' + estado } });

describe('listado de la evaluación de pregrado', () => {
  const criterios = [requisito(1, 'ICFES', 100)];
  it('el criterio del examen de Estado al 0 % no se califica', () => {
    expect(criteriosCalificables([...criterios, requisito(71, 'Prueba icfes', 0, true)])).toEqual(criterios);
  });
  it('sin criterios configurados no hay nada que calificar', () => {
    expect(criteriosCalificables([{}])).toEqual([]);
    expect(criteriosCalificables(null)).toEqual([]);
  });
  it('la fila trae la credencial y el estado de la inscripción', () => {
    expect(filaDeInscripcion(inscripcion(5), 'PRUEBA', criterios))
      .toEqual({ Credencial: 7, Nombre: 'PRUEBA', Estado: 'ESTADO 5', InscripcionId: 1, Inscrito: true, ICFES: '' });
    expect(filaDeInscripcion(inscripcion(4, 0), 'PRUEBA', criterios).Credencial).toBe(0);
  });
  it('solo quien está en Inscrito y no tiene nota puede evaluarse', () => {
    const inscrito = filaDeInscripcion(inscripcion(5), 'PRUEBA', criterios);
    expect(muestraEvaluar(inscrito, 'ICFES', criterios)).toBe(true);
    expect(muestraEvaluar({ ...inscrito, ICFES: '30' }, 'ICFES', criterios)).toBe(false);
    expect(muestraEvaluar(filaDeInscripcion(inscripcion(4), 'PRUEBA', criterios), 'ICFES', criterios)).toBe(false);
  });
  it('las columnas de datos no llevan botón aunque estén vacías', () => {
    expect(muestraEvaluar(filaDeInscripcion(inscripcion(5, ''), '', criterios), 'Credencial', criterios)).toBe(false);
  });
});
