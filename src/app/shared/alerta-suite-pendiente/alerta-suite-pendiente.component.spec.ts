import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AlertaSuitePendienteComponent } from './alerta-suite-pendiente.component';
import { ProgramaSinSuite, SuitePendienteService } from 'src/app/services/suite-pendiente.service';

describe('AlertaSuitePendienteComponent', () => {
  let component: AlertaSuitePendienteComponent;
  let fixture: ComponentFixture<AlertaSuitePendienteComponent>;
  let servicio: jasmine.SpyObj<SuitePendienteService>;

  const tipo = { Id: 15, Nombre: 'Nueva', CodigoAbreviacion: 'NUEPOS', Activo: true };
  const pendiente: ProgramaSinSuite = {
    programaId: 29,
    programaNombre: 'Maestría en Ingeniería Civil',
    periodoId: 40,
    tipoInscripcionId: 15,
    tipoInscripcionNombre: 'Nueva',
  };

  beforeEach(async () => {
    servicio = jasmine.createSpyObj<SuitePendienteService>([
      'esUsuarioGlobal', 'programasPosACargo', 'tipoNuepos', 'pendientes',
    ]);
    await TestBed.configureTestingModule({
      imports: [AlertaSuitePendienteComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: SuitePendienteService, useValue: servicio },
      ],
    }).compileComponents();
  });

  function crear(periodo: any, programaId: number | null = null) {
    fixture = TestBed.createComponent(AlertaSuitePendienteComponent);
    component = fixture.componentInstance;
    component.periodo = periodo;
    component.programaId = programaId;
    fixture.detectChanges(); // dispara ngOnInit -> cargar()
    return fixture.whenStable();
  }

  it('se crea sin pendientes visibles', async () => {
    servicio.esUsuarioGlobal.and.resolveTo(false);
    servicio.programasPosACargo.and.resolveTo([]);
    servicio.tipoNuepos.and.resolveTo(tipo);
    await crear({ Id: 40, Nombre: '2026-1' });
    expect(component.visible).toBeFalse();
  });

  it('muestra una fila por programa faltante', async () => {
    servicio.esUsuarioGlobal.and.resolveTo(false);
    servicio.programasPosACargo.and.resolveTo([{ Id: 29, Nombre: 'Maestría en Ingeniería Civil' }]);
    servicio.tipoNuepos.and.resolveTo(tipo);
    servicio.pendientes.and.resolveTo([pendiente]);
    await crear({ Id: 40, Nombre: '2026-1' });
    expect(component.visible).toBeTrue();
    expect(component.pendientes.length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Maestría en Ingeniería Civil');
  });

  it('no consulta suites para roles globales sin programa seleccionado', async () => {
    servicio.esUsuarioGlobal.and.resolveTo(true);
    await crear({ Id: 40, Nombre: '2026-1' });
    expect(servicio.programasPosACargo).not.toHaveBeenCalled();
    expect(servicio.pendientes).not.toHaveBeenCalled();
    expect(component.visible).toBeFalse();
  });

  it('oculta la alerta cuando la validación falla', async () => {
    servicio.esUsuarioGlobal.and.rejectWith(new Error('fallo de red'));
    await crear({ Id: 40, Nombre: '2026-1' });
    expect(component.visible).toBeFalse();
  });

  it('no consulta sin periodo', async () => {
    await crear(null);
    expect(servicio.esUsuarioGlobal).not.toHaveBeenCalled();
  });

  it('acota la validación al programa seleccionado', async () => {
    servicio.esUsuarioGlobal.and.resolveTo(false);
    const programas = [
      { Id: 29, Nombre: 'Maestría en Ingeniería Civil' },
      { Id: 30, Nombre: 'Especialización en X' },
    ];
    servicio.programasPosACargo.and.resolveTo(programas);
    servicio.tipoNuepos.and.resolveTo(tipo);
    servicio.pendientes.and.resolveTo([]);
    await crear({ Id: 40, Nombre: '2026-1' }, 29);
    expect(servicio.pendientes).toHaveBeenCalledWith(40, [programas[0]], tipo);
  });
});
