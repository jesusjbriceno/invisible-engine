                                       
                                                  
                                                                                                
                                       
             
                 
                       
                                          
                                         
                                                    
  
                            
             
                            
                 
               
                              
                                                                                                      
 
const cardinales = [0, 90, 180, 270]         ;
const intermediasValidas = [45, 135, 225, 315]         ;
const offsets = { avanzar: 0, pasoDer: 90, retroceder: 180, pasoIzq: 270 };
const idsReservados = new Set(["__proto__", "constructor", "prototype"]);
const dataImagen = /^data:image\/(?:jpeg|png|webp|avif|svg\+xml)(?:[;,]|$)/i;

export const LIMITE_NODOS = 2000;
export const LIMITE_CARTELAS = 1000;
export const LIMITE_URL_DATOS = 16_000_000;

function esObjeto(valor         )                                   {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function parFinito(valor         )                            {
  return Array.isArray(valor) && valor.length === 2 &&
    typeof valor[0] === "number" && Number.isFinite(valor[0]) &&
    typeof valor[1] === "number" && Number.isFinite(valor[1]);
}

function mismoOrigenUrl(url     , base     )          {
  if (url.protocol === "file:") return base.protocol === "file:";
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  return (base.protocol === "http:" || base.protocol === "https:") && url.origin === base.origin;
}

function origenAdicionalPermitido(url     , origenes             )          {
  if (url.protocol === "file:") return origenes.has("file:");
  if (url.protocol === "http:" || url.protocol === "https:") return origenes.has(url.origin);
  return false;
}

export function rutaEscenarioPermitida(param        , paginaHref        )          {
  try {
    const pagina = new URL(paginaHref);
    const ruta = new URL(param, pagina);
    return mismoOrigenUrl(ruta, pagina);
  } catch {
    return false;
  }
}

                                                                                     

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

export function preparar(e           , base        , opciones                          = { origenes: [] })            {
  if (!esObjeto(e)) throw new Error("Manifiesto inválido: debe ser un objeto");
  const m = e                                      ;
  if (typeof m.format === "string" && m.format.startsWith("invisible-studio/")) {
    throw new Error("Es un borrador de Studio: ábrelo en Studio y pulsa Exportar escenario");
  }
  if (m.version !== 1) throw new Error("Campo version inválido");
  if (typeof m.titulo !== "string" || !m.titulo.trim()) throw new Error("Campo titulo inválido");
  if (m.vistasParciales !== undefined && typeof m.vistasParciales !== "boolean") {
    throw new Error("Campo vistasParciales inválido");
  }
  if (!esObjeto(m.nodos)) throw new Error("Campo nodos inválido");
  const nodosObj = m.nodos;
  if (m.cartelas !== undefined && !Array.isArray(m.cartelas)) throw new Error("Campo cartelas inválido");
  const cartelas = m.cartelas                         ;
  if (cartelas && cartelas.length > LIMITE_CARTELAS) {
    throw new Error("Demasiadas cartelas: máximo " + LIMITE_CARTELAS);
  }
  const ids = Object.keys(nodosObj);
  if (ids.length > LIMITE_NODOS) throw new Error("Demasiados nodos: máximo " + LIMITE_NODOS);

  let baseUrl     ;
  try {
    baseUrl = new URL(base);
  } catch {
    throw new Error("Base inválida");
  }
  const origenes = new Set        ();
  const extra = opciones?.origenes ?? [];
  if (!Array.isArray(extra)) throw new Error("Campo origenes inválido");
  for (const origen of extra) {
    if (typeof origen !== "string") throw new Error("Campo origenes inválido");
    if (origen === "file:") {
      origenes.add("file:");
      continue;
    }
    let u     ;
    try {
      u = new URL(origen);
    } catch {
      throw new Error("Campo origenes inválido");
    }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.href !== u.origin + "/") {
      throw new Error("Campo origenes inválido");
    }
    origenes.add(u.origin);
  }

  const vistasParciales = m.vistasParciales === true;
  for (const id of ids) {
    if (idsReservados.has(id)) throw new Error("Identificador de nodo reservado: " + id);
    const crudo = nodosObj[id];
    if (!esObjeto(crudo)) throw new Error("Nodo inválido: " + id);
    const n = crudo;
    if (typeof n.nombre !== "string" || !n.nombre.trim()) {
      throw new Error("Campo nombre inválido: " + id);
    }
    const xy = n.xy;
    if (!parFinito(xy)) throw new Error("Campo xy inválido: " + id);
    if (!esObjeto(n.salidas)) throw new Error("Campo salidas inválido: " + id);
    if (!esObjeto(n.vistas) || Object.keys(n.vistas).length === 0) {
      throw new Error("Campo vistas inválido: " + id);
    }
    if (n.intermedias !== undefined && !esObjeto(n.intermedias)) {
      throw new Error("Campo intermedias inválido: " + id);
    }
    const vistas = n.vistas;
    const intermedias = (n.intermedias ?? {})                           ;
    for (const [campo, tabla, grados] of [
      ["vistas", vistas, cardinales],
      ["intermedias", intermedias, intermediasValidas]
    ]         ) {
      for (const [k, ruta] of Object.entries(tabla)) {
        if (!grados.some(h => String(h) === k) || typeof ruta !== "string" || !ruta.trim()) {
          throw new Error("Vista inválida en " + campo + ": " + id + "/" + k);
        }
        let resuelta     ;
        try {
          resuelta = new URL(ruta, baseUrl);
        } catch {
          throw new Error("URL no permitida en " + campo + ": " + id + "/" + k);
        }
        let final        ;
        if (resuelta.protocol === "data:") {
          if (!dataImagen.test(resuelta.href)) {
            throw new Error("URL no permitida en " + campo + ": " + id + "/" + k);
          }
          if (resuelta.href.length > LIMITE_URL_DATOS) {
            throw new Error("URL data: demasiado larga en " + campo + ": " + id + "/" + k);
          }
          final = resuelta.href;
        } else if (mismoOrigenUrl(resuelta, baseUrl) || origenAdicionalPermitido(resuelta, origenes)) {
          final = resuelta.href;
        } else {
          throw new Error("URL no permitida en " + campo + ": " + id + "/" + k);
        }
        (tabla                          )[k] = final;
      }
    }
    if (!vistasParciales) {
      for (const h of cardinales) {
        if (!vistas[String(h)]) throw new Error("Falta la vista " + id + "/" + h);
      }
    }
  }

  const poseValida = (p         )            => {
    if (!esObjeto(p) || typeof p.nodo !== "string" || !Object.hasOwn(nodosObj, p.nodo)) return false;
    if (!cardinales.includes(p.rumbo         )) return false;
    const n = nodosObj[p.nodo];
    if (!esObjeto(n) || !esObjeto(n.vistas)) return false;
    return Boolean((n.vistas                           )[String(p.rumbo)]);
  };
  if (!poseValida(m.inicio)) throw new Error("Campo inicio inválido");

  for (const id of ids) {
    const n = nodosObj[id]                           ;
    const vistas = n.vistas                           ;
    const salidas = n.salidas                           ;
    const xy = n.xy                    ;
    for (const [h, destinoCrudo] of Object.entries(salidas)) {
      const destino = typeof destinoCrudo === "string" ? destinoCrudo : undefined;
      if (destino === undefined || !Object.hasOwn(nodosObj, destino)) {
        throw new Error("Salida desconocida en salidas: " + String(destinoCrudo));
      }
      if (vistasParciales) {
        const nodoDestino = nodosObj[destino]                           ;
        const vistasDestino = nodoDestino.vistas                           ;
        if (!cardinales.some(r => Boolean(vistas[String(r)]) && Boolean(vistasDestino[String(r)]))) {
          throw new Error("Sin vista común: " + id + " → " + destino);
        }
      }
      const [x, y] = (nodosObj[destino]                           ).xy                    ;
      const dx = x - xy[0], dy = y - xy[1];
      const rumbo = dx === 0 && dy !== 0 ? (dy > 0 ? 0 : 180)
        : dy === 0 && dx !== 0 ? (dx > 0 ? 90 : 270) : undefined;
      if (rumbo === undefined || String(rumbo) !== h) {
        throw new Error("Dirección inválida: " + id + "/" + h);
      }
    }
  }

  for (const c of cartelas ?? []) {
    if (!esObjeto(c)) throw new Error("Cartela inválida: debe ser un objeto");
    if (!poseValida(c.vista)) throw new Error("Cartela inválida: campo vista");
    const rect = c.rect;
    if (!Array.isArray(rect) || rect.length !== 4 ||
      ![0, 1, 2, 3].every(i => typeof rect[i] === "number" && Number.isFinite(rect[i]))) {
      throw new Error("Cartela inválida: campo rect");
    }
    const [x, y, w, h] = rect                                    ;
    if (!(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1 && y + h <= 1)) {
      throw new Error("Cartela inválida: campo rect");
    }
    if (typeof c.titulo !== "string" || !c.titulo.trim()) {
      throw new Error("Cartela inválida: campo titulo");
    }
    if (typeof c.texto !== "string") throw new Error("Cartela inválida: campo texto");
  }
  return e;
}
