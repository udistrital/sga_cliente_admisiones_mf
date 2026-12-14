import { TestBed } from '@angular/core/testing';
import { clasificarSuite, esSuiteNoEncontrada } from './suite-inscripcion.util';

describe('suite-inscripcion.util', () => {
  describe('clasificarSuite', () => {
    it('clasifica como configurada una respuesta 200 con suite con campos', () => {
      const respuesta = {
        Success: true,
        Status: 200,
        Data: [{ Id: 1, ListaTags: '{}', PeriodoId: 40, DependenciaId: 29, TipoInscripcionId: 15 }],
      };
      expect(clasificarSuite(respuesta)).toBe('configurada');
    });

    it('clasifica como faltante la respuesta 200 con Data:[{}] del CRUD sin filas', () => {
      const respuesta = { Success: true, Status: 200, Data: [{}] };
      expect(clasificarSuite(respuesta)).toBe('faltante');
    });

    it('clasifica como faltante la respuesta 200 con Data vacío', () => {
      const respuesta = { Success: true, Status: 200, Data: [] };
      expect(clasificarSuite(respuesta)).toBe('faltante');
    });

    it('clasifica como desconocida una respuesta nula o sin Data', () => {
      expect(clasificarSuite(null)).toBe('desconocida');
      expect(clasificarSuite(undefined)).toBe('desconocida');
      expect(clasificarSuite({ Success: true, Status: 200 })).toBe('desconocida');
      expect(clasificarSuite({ Success: true, Status: 200, Data: 'invalido' })).toBe('desconocida');
    });

    it('clasifica como desconocida una respuesta con Success false', () => {
      expect(clasificarSuite({ Success: false, Status: 500, Data: [] })).toBe('desconocida');
    });

    it('clasifica como desconocida un Data con elemento no objeto', () => {
      expect(clasificarSuite({ Success: true, Status: 200, Data: ['texto'] })).toBe('desconocida');
      expect(clasificarSuite({ Success: true, Status: 200, Data: [null] })).toBe('desconocida');
    });
  });

  describe('esSuiteNoEncontrada', () => {
    it('reconoce el 404 del MID por Status del cuerpo relanzado por RequestManager', () => {
      expect(esSuiteNoEncontrada({ Success: false, Status: 404, Message: 'No se encontró suite para los parámetros dados' }))
        .toBeTrue();
    });

    it('reconoce un HttpErrorResponse con status 404', () => {
      expect(esSuiteNoEncontrada({ status: 404, error: { Status: 404 } })).toBeTrue();
    });

    it('no confunde un 500 ni un error de red con suite no encontrada', () => {
      expect(esSuiteNoEncontrada({ Success: false, Status: 500, Message: 'Error al consultar suite' })).toBeFalse();
      expect(esSuiteNoEncontrada({ status: 0 })).toBeFalse();
      expect(esSuiteNoEncontrada(new Error('network'))).toBeFalse();
    });

    it('reconoce por mensaje cuando el status no viene en el cuerpo', () => {
      expect(esSuiteNoEncontrada({ Message: 'No se encontro suite para los parámetros dados' })).toBeTrue();
    });
  });
});
