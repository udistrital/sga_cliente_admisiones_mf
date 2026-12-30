/** Lee la respuesta de admision/calcular_nota: cuántos quedaron calculados y quién faltó. */

export interface Faltante {
  nombre: string;
  motivo: string;
  criterios: string;
}

export interface ResumenCalculo {
  calculados: number;
  faltantes: Faltante[];
}

export function resumirCalculo(respuesta: any, aspirantes: any[]): ResumenCalculo {
  const filas: any[] = Array.isArray(respuesta?.Data) ? respuesta.Data : [];
  const nombre = (id: any) => (aspirantes || []).find(a => String(a.Id) === String(id))?.Aspirantes || String(id);
  return {
    calculados: filas.filter(f => typeof f.NotaFinal === 'number').length,
    faltantes: filas.filter(f => typeof f.NotaFinal !== 'number').map(f => ({
      nombre: nombre(f.IdPersona),
      motivo: f.Motivo || 'no_se_pudo_guardar',
      criterios: (f.Faltan || []).join(', '),
    })),
  };
}
