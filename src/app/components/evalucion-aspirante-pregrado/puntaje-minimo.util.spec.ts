import { cuerpoAplicar, cuerpoVistaPrevia, leerResultado, puedeAplicar, ResultadoPuntajeMinimo } from './puntaje-minimo.util';

const persona = (id: number) => ({ InscripcionId: id, Nombre: 'PRUEBA', Documento: '1', Global: 200 });
const vista = (cambios: Partial<ResultadoPuntajeMinimo> = {}): ResultadoPuntajeMinimo => ({
  Aplicado: false, Minimo: 300, Revisados: 3, Conservan: 1,
  NoAdmitidos: [persona(1), persona(2)], Pendientes: [], Errores: [], Omitidos: [], ...cambios,
});

describe('puntaje-minimo.util', () => {
  it('la vista previa no pide aplicar', () => {
    expect(cuerpoVistaPrevia(84, 79)).toEqual({ proyecto: '84', periodo: '79' });
  });
  it('al confirmar manda el mínimo y las inscripciones que se mostraron', () => {
    expect(cuerpoAplicar(84, 79, vista())).toEqual({ proyecto: '84', periodo: '79', aplicar: true, minimo: 300, inscripciones: [1, 2] });
  });
  it('solo deja aplicar una vista previa con alguien que cambie', () => {
    expect(puedeAplicar(vista())).toBe(true);
    expect(puedeAplicar(null)).toBe(false);
    expect(puedeAplicar(vista({ NoAdmitidos: [] }))).toBe(false);
    expect(puedeAplicar(vista({ Motivo: 'sin_minimo' }))).toBe(false);
    expect(puedeAplicar(vista({ Aplicado: true }))).toBe(false);
  });
  it('no toma como resultado una respuesta con otra forma', () => {
    expect(leerResultado({ Success: true, Data: vista() })).toEqual(vista());
    for (const r of [null, [], { Success: false, Data: vista() }, { Success: true, Data: 'ok' }, { message: 'x' }]) {
      expect(leerResultado(r)).toBeNull();
    }
  });
});
