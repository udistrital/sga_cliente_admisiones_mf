import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { SuitePendienteService } from './suite-pendiente.service';
import { FiltrosProgramaService } from './filtros-programa.service';
import { InscripcionService } from './inscripcion.service';
import { SgaAdmisionesMid } from './sga_admisiones_mid.service';
import { ImplicitAutenticationService } from './implicit_autentication.service';

describe('SuitePendienteService', () => {
  let service: SuitePendienteService;
  let admisiones: jasmine.SpyObj<SgaAdmisionesMid>;
  let filtros: jasmine.SpyObj<FiltrosProgramaService>;
  let inscripcion: jasmine.SpyObj<InscripcionService>;

  const tipo = { Id: 15, Nombre: 'Nueva', CodigoAbreviacion: 'NUEPOS', Activo: true, NivelId: 2 };
  const programa = { Id: 29, Nombre: 'Maestría en Ingeniería Civil', DependenciaId: 55 };

  beforeEach(() => {
    admisiones = jasmine.createSpyObj<SgaAdmisionesMid>('SgaAdmisionesMid', ['get']);
    filtros = jasmine.createSpyObj<FiltrosProgramaService>('FiltrosProgramaService', ['cargar']);
    inscripcion = jasmine.createSpyObj<InscripcionService>('InscripcionService', ['get']);

    TestBed.configureTestingModule({
      providers: [
        { provide: SgaAdmisionesMid, useValue: admisiones },
        { provide: FiltrosProgramaService, useValue: filtros },
        { provide: InscripcionService, useValue: inscripcion },
        { provide: ImplicitAutenticationService, useValue: jasmine.createSpyObj('ImplicitAutenticationService', ['getRole']) },
      ],
    });
    service = TestBed.inject(SuitePendienteService);
  });

  describe('pendientes', () => {
    const suiteConfigurada = { Success: true, Status: 200, Data: [{ Id: 1, ListaTags: '{}', DependenciaId: 29 }] };

    it('reporta el programa cuando la respuesta es 200 con Data:[{}] (sin filas en el CRUD)', async () => {
      admisiones.get.and.returnValue(of({ Success: true, Status: 200, Data: [{}] }));
      const pendientes = await service.pendientes(40, [programa], tipo);
      expect(pendientes.length).toBe(1);
      expect(pendientes[0].programaId).toBe(29);
      expect(pendientes[0].programaNombre).toBe('Maestría en Ingeniería Civil');
      expect(pendientes[0].tipoInscripcionId).toBe(15);
      expect(pendientes[0].tipoInscripcionNombre).toBe('Nueva');
    });

    it('reporta el programa cuando el MID responde 404', async () => {
      admisiones.get.and.returnValue(throwError(() =>
        ({ Success: false, Status: 404, Message: 'No se encontró suite para los parámetros dados' })));
      const pendientes = await service.pendientes(40, [programa], tipo);
      expect(pendientes.length).toBe(1);
    });

    it('no reporta el programa cuando la suite está configurada', async () => {
      admisiones.get.and.returnValue(of(suiteConfigurada));
      const pendientes = await service.pendientes(40, [programa], tipo);
      expect(pendientes.length).toBe(0);
    });

    it('no reporta el programa ante un error 500 y lo registra en consola', async () => {
      spyOn(console, 'error');
      admisiones.get.and.returnValue(throwError(() => ({ Success: false, Status: 500 })));
      const pendientes = await service.pendientes(40, [programa], tipo);
      expect(pendientes.length).toBe(0);
      expect(console.error).toHaveBeenCalled();
    });

    it('un fallo individual no afecta los demás programas', async () => {
      const otroPrograma = { Id: 30, Nombre: 'Especialización en X', DependenciaId: 56 };
      admisiones.get.and.callFake((url: any) =>
        String(url).includes('dependencia_id=29')
          ? throwError(() => ({ Success: false, Status: 500 }))
          : of({ Success: true, Status: 200, Data: [{}] }));
      const pendientes = await service.pendientes(40, [programa, otroPrograma], tipo);
      expect(pendientes.length).toBe(1);
      expect(pendientes[0].programaId).toBe(30);
    });

    it('no reporta ante una respuesta desconocida (sin false positivos)', async () => {
      spyOn(console, 'error');
      admisiones.get.and.returnValue(of({ Success: true, Status: 200 }));
      const pendientes = await service.pendientes(40, [programa], tipo);
      expect(pendientes.length).toBe(0);
      expect(console.error).toHaveBeenCalled();
    });
  });

  describe('tipoNuepos', () => {
    it('resuelve el tipo desde una respuesta en arreglo', async () => {
      inscripcion.get.and.returnValue(of([tipo]));
      const resuelto = await service.tipoNuepos();
      expect(resuelto?.Id).toBe(15);
    });

    it('resuelve el tipo desde una respuesta con Data', async () => {
      inscripcion.get.and.returnValue(of({ Data: [tipo] }));
      const resuelto = await service.tipoNuepos();
      expect(resuelto?.CodigoAbreviacion).toBe('NUEPOS');
    });

    it('devuelve null si no hay tipo NUEPOS vigente', async () => {
      inscripcion.get.and.returnValue(of([]));
      expect(await service.tipoNuepos()).toBeNull();
    });
  });

  describe('programasPosACargo', () => {
    it('conserva solo los programas de posgrado', async () => {
      const posgrado = {
        Id: 29, Nombre: 'Maestría Y',
        NivelFormacionId: { Id: 8, CodigoAbreviacion: 'POS', NivelFormacionPadreId: { Id: 2, CodigoAbreviacion: 'POS' } },
      };
      const pregrado = {
        Id: 3, Nombre: 'Ingeniería Z',
        NivelFormacionId: { Id: 5, CodigoAbreviacion: 'PRE', NivelFormacionPadreId: { Id: 1, CodigoAbreviacion: 'PRE' } },
      };
      filtros.cargar.and.resolveTo({ programas: [posgrado, pregrado], facultades: [] });
      const programas = await service.programasPosACargo();
      expect(programas.length).toBe(1);
      expect(programas[0].Id).toBe(29);
    });
  });
});
