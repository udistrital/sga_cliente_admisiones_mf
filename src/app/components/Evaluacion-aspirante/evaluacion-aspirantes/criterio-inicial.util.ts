/** Criterios marcados al abrir la pantalla: el que se pidió desde el listado de pregrado, o todos. */
export function criteriosIniciales(requisitos: any[], pedido: number | null): any[] {
  const todos = requisitos.map(r => r.RequisitoId);
  const elegido = todos.filter(c => Number(c.Id) === pedido);
  return elegido.length ? elegido : todos;
}
