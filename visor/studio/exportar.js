function revisarEscenario(proyecto) {
  const errores = [];
  const parcial = proyecto.vistasParciales === true;
  const nodos = {};
  const ids = new Map();
  for (const posicion of proyecto.nodes) {
    const {id, name, x, y, images} = posicion;
    const clave = "p" + id;
    ids.set(id, clave);
    const vistas = {};
    for (let d = 0; d < 4; d++) {
      if (images[d]) vistas[d * 90] = images[d];
      else if (!parcial) errores.push({id, d, motivo: "Falta " + ["norte","este","sur","oeste"][d]});
    }
    if (parcial && !Object.keys(vistas).length) {
      errores.push({id, d:0, motivo:"Añade al menos una vista"});
    } else if (parcial && id === proyecto.start.id && !images[proyecto.start.d]) {
      errores.push({id, d:proyecto.start.d, motivo:"Falta la vista inicial"});
    }
    nodos[clave] = {nombre: name.trim() || clave, xy: [x,y], vistas, salidas: {}};
  }
  for (const [a,b] of proyecto.links) {
    const desde = nodos[ids.get(a)];
    const hasta = nodos[ids.get(b)];
    if (!desde || !hasta) throw Error("Enlace a una posición inexistente");
    const dx = hasta.xy[0] - desde.xy[0];
    const dy = hasta.xy[1] - desde.xy[1];
    if (Math.abs(dx) + Math.abs(dy) !== 1) throw Error("Enlace fuera de la cuadrícula");
    const rumbo = dx ? (dx > 0 ? 90 : 270) : (dy > 0 ? 0 : 180);
    if (desde.salidas[rumbo]) throw Error("Enlace duplicado");
    if (parcial && !Object.keys(desde.vistas).some(r => hasta.vistas[r])) {
      const comun = Number(Object.keys(desde.vistas)[0] ?? 0) / 90;
      errores.push({id:b, d:comun, motivo:"Falta una orientación común con " + desde.nombre});
    }
    desde.salidas[rumbo] = ids.get(b);
    hasta.salidas[(rumbo + 180) % 360] = ids.get(a);
  }
  const inicio = {nodo: ids.get(proyecto.start.id), rumbo: proyecto.start.d * 90};
  const alcanzables = new Set([inicio.nodo]);
  for (const clave of alcanzables) {
    for (const destino of Object.values(nodos[clave].salidas)) alcanzables.add(destino);
  }
  for (const [id,clave] of ids) {
    if (!alcanzables.has(clave)) errores.push({id, d:0, motivo:"Sin camino desde el inicio"});
  }
  if (errores.length) return {errores};
  return {errores, escenario: {version:1, ...(parcial ? {vistasParciales:true} : {}), titulo:proyecto.title.trim() || "Visita", inicio, nodos}};
}
