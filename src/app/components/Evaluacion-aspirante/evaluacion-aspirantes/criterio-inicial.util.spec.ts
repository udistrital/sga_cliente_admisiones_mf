import { criteriosIniciales } from './criterio-inicial.util';

const requisitos = [{ RequisitoId: { Id: 1 } }, { RequisitoId: { Id: 63 } }];

describe('criterio con el que abre la evaluación', () => {
  it('marca solo el pedido', () => {
    expect(criteriosIniciales(requisitos, 63)).toEqual([{ Id: 63 }]);
  });
  it('sin pedido, o si el pedido no es de este programa, marca todos', () => {
    expect(criteriosIniciales(requisitos, null).length).toBe(2);
    expect(criteriosIniciales(requisitos, 99).length).toBe(2);
  });
});
