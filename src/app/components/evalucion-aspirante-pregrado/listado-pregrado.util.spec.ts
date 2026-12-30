import { criteriosCalificables } from './listado-pregrado.util';

const requisito = (id: number, nombre: string, peso: number, examen = false) =>
  ({ Id: 400 + id, PorcentajeGeneral: peso, RequisitoId: { Id: id, Nombre: nombre, ExamenEstado: examen } });

describe('listado de la evaluación de pregrado', () => {
  const criterios = [requisito(1, 'ICFES', 100)];
  it('el criterio del examen de Estado al 0 % no se califica', () => {
    expect(criteriosCalificables([...criterios, requisito(71, 'Prueba icfes', 0, true)])).toEqual(criterios);
  });
  it('sin criterios configurados no hay nada que calificar', () => {
    expect(criteriosCalificables([{}])).toEqual([]);
    expect(criteriosCalificables(null)).toEqual([]);
  });
});
