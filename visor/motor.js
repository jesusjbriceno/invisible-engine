                                       
                                                  
                                                                                                
                                       
             
                 
                       
                                          
                                         
                                                    
  
                            
             
                            
                 
               
                              
                                                                                                      
 
const cardinales = [0, 90, 180, 270]         ;
const offsets = { avanzar: 0, pasoDer: 90, retroceder: 180, pasoIzq: 270 };

                                                                                     

export function resolver(e           , desde      , accion        )            {
  if (accion === "girarIzq" || accion === "girarDer") {
    const delta = accion === "girarDer" ? 90 : 270;
    const vistas = e.nodos[desde.nodo].vistas;
    for (let paso = 1; paso < 4; paso++) {
      const rumbo = (desde.rumbo + paso * delta) % 360         ;
      if (vistas[rumbo]) return { tipo: "permitido", destino: { nodo: desde.nodo, rumbo } };
    }
    return { tipo: "bloqueado" };
  }
  const direccion = (desde.rumbo + offsets[accion]) % 360         ;
  const nodo = e.nodos[desde.nodo].salidas[direccion];
  if (nodo === undefined || !e.nodos[nodo].vistas[desde.rumbo]) return { tipo: "bloqueado" };
  return { tipo: "permitido", destino: { nodo, rumbo: desde.rumbo } };
}

export function imagenDe(e           , pose      )         {
  const imagen = e.nodos[pose.nodo].vistas[pose.rumbo];
  if (!imagen) throw Error("Falta la vista " + pose.nodo + "/" + pose.rumbo);
  return imagen;
}

export function seleccionar(e           , desde      , hasta      ) {
  const origen = e.nodos[desde.nodo];
  const giro = (hasta.rumbo - desde.rumbo + 360) % 360;
  const medio = (desde.rumbo + (giro === 90 ? 45 : 315)) % 360              ;
  return {
    origen: imagenDe(e, desde),
    destino: imagenDe(e, hasta),
    intermedia: giro === 90 || giro === 270 ? origen.intermedias?.[medio] : undefined
  };
}

export function preparar(e           , base        )            {
  function exigir(ok         , mensaje        )             {
    if (!ok) throw new Error(mensaje);
  }
  const poseValida = (p      ) => p && Object.hasOwn(e.nodos, p.nodo) && cardinales.includes(p.rumbo) && Boolean(e.nodos[p.nodo]?.vistas?.[p.rumbo]);
  exigir(e.version === 1 && e.titulo && e.nodos && poseValida(e.inicio), "Cabecera o inicio inválidos");
  for (const [id, n] of Object.entries(e.nodos)) {
    exigir(id && n.nombre && n.xy?.length === 2 && n.xy.every(Number.isFinite), "Nodo inválido: " + id);
    exigir(n.vistas && !Array.isArray(n.vistas) && Object.keys(n.vistas).length, "Sin vistas: " + id);
    if (e.vistasParciales !== true) {
      for (const h of cardinales) exigir(n.vistas[h], "Falta la vista " + id + "/" + h);
    }
    for (const [tabla, grados] of [[n.vistas, [0,90,180,270]], [n.intermedias ?? {}, [45,135,225,315]]]         ) {
      for (const [k, ruta] of Object.entries(tabla)) {
        exigir(grados.some(h => String(h) === k) && typeof ruta === "string" && ruta.trim(), "Vista inválida: " + id);
        (tabla                         )[k] = new URL(ruta, base).href;
      }
    }
    for (const [h, destino] of Object.entries(n.salidas)) {
      exigir(Object.hasOwn(e.nodos, destino), "Salida desconocida: " + destino);
      if (e.vistasParciales) {
        exigir(cardinales.some(r => n.vistas[r] && e.nodos[destino].vistas?.[r]),
          "Sin vista común: " + id + " → " + destino);
      }
      const [x,y] = e.nodos[destino].xy;
      const dx = x - n.xy[0], dy = y - n.xy[1];
      const rumbo = dx === 0 && dy !== 0 ? (dy > 0 ? 0 : 180)
        : dy === 0 && dx !== 0 ? (dx > 0 ? 90 : 270) : undefined;
      exigir(rumbo !== undefined && String(rumbo) === h, "Dirección inválida: " + id + "/" + h);
    }
  }
  for (const c of e.cartelas ?? []) {
    const [x,y,w,h] = c.rect;
    exigir(poseValida(c.vista) && c.titulo && typeof c.texto === "string" && c.rect.length === 4 &&
      [x,y,w,h].every(Number.isFinite) && x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= 1 && y+h <= 1, "Cartela inválida");
  }
  return e;
}
