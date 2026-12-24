// Validación del contrato de escenario v2 compartida por el visor y los
// comandos en Node. Mensajes en español, Error nativo y rutas resueltas
// contra la URL base, igual que el contrato v1.

export const LIMITE_NODOS = 2000;
export const LIMITE_LUCES = 1000;
export const LIMITE_CARTELAS = 1000;

                                        
                                             

const cardinales = [0, 90, 180, 270];
const idsReservados = new Set(["__proto__", "constructor", "prototype"]);
const tiposLuz = new Set(["sol", "area", "punto", "foco"]);

function esObjeto(valor         )                                   {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function vectorFinito(valor         , largo        )                    {
  if (!Array.isArray(valor) || valor.length !== largo) return false;
  for (let i = 0; i < largo; i++) {
    if (typeof valor[i] !== "number" || !Number.isFinite(valor[i])) return false;
  }
  return true;
}

function vectorNoNulo(valor         , largo        )                    {
  if (!vectorFinito(valor, largo)) return false;
  return Math.hypot(...valor) > 0;
}

function numeroFinito(valor         )                  {
  return typeof valor === "number" && Number.isFinite(valor);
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

const CAMPOS_LUZ                                        = {
  sol: [
    ["direccion", valor => vectorNoNulo(valor, 3)],
    ["color", valor => vectorFinito(valor, 3)],
    ["intensidad", valor => numeroFinito(valor) && valor >= 0]
  ],
  area: [
    ["posicion", valor => vectorFinito(valor, 3)],
    ["orientacion", valor => vectorNoNulo(valor, 4)],
    ["ancho", valor => numeroFinito(valor) && valor > 0],
    ["alto", valor => numeroFinito(valor) && valor > 0],
    ["color", valor => vectorFinito(valor, 3)],
    ["intensidad", valor => numeroFinito(valor) && valor >= 0]
  ],
  punto: [
    ["posicion", valor => vectorFinito(valor, 3)],
    ["color", valor => vectorFinito(valor, 3)],
    ["intensidad", valor => numeroFinito(valor) && valor >= 0]
  ],
  foco: [
    ["posicion", valor => vectorFinito(valor, 3)],
    ["direccion", valor => vectorNoNulo(valor, 3)],
    ["angulo", valor => numeroFinito(valor) && valor > 0 && valor <= Math.PI / 2],
    ["penumbra", valor => numeroFinito(valor) && valor >= 0 && valor <= 1],
    ["color", valor => vectorFinito(valor, 3)],
    ["intensidad", valor => numeroFinito(valor) && valor >= 0]
  ]
};

export function validarEscenarioV2   (e   , base        , opciones           = { origenes: [] })    {
  if (!esObjeto(e)) throw new Error("Escenario inválido: debe ser un objeto");
  const m = e;
  if (typeof m.format === "string" && m.format.startsWith("invisible-studio/")) {
    throw new Error("Es un borrador de Studio: ábrelo en Studio y pulsa Exportar escenario");
  }
  if (m.version !== 2) throw new Error("Campo version inválido");
  if (typeof m.titulo !== "string" || !m.titulo.trim()) throw new Error("Campo titulo inválido");

  if (!esObjeto(m.camara)) throw new Error("Campo camara inválido");
  if (!numeroFinito(m.camara.altura) || !(m.camara.altura > 0)) {
    throw new Error("Campo camara.altura inválido");
  }
  if (!numeroFinito(m.camara.fov) || !(m.camara.fov > 0 && m.camara.fov < 180)) {
    throw new Error("Campo camara.fov inválido");
  }

  if (!esObjeto(m.ambiente)) throw new Error("Campo ambiente inválido");
  if (!vectorFinito(m.ambiente.color, 3)) throw new Error("Campo ambiente.color inválido");
  if (!numeroFinito(m.ambiente.intensidad) || m.ambiente.intensidad < 0) {
    throw new Error("Campo ambiente.intensidad inválido");
  }
  if (!numeroFinito(m.ambiente.exposicion)) throw new Error("Campo ambiente.exposicion inválido");

  if (!Array.isArray(m.luces)) throw new Error("Campo luces inválido");
  if (m.luces.length > LIMITE_LUCES) throw new Error("Demasiadas luces: máximo " + LIMITE_LUCES);
  for (const luz of m.luces) {
    if (!esObjeto(luz)) throw new Error("Luz inválida: debe ser un objeto");
    const tipo = luz.tipo;
    if (typeof tipo !== "string" || !tiposLuz.has(tipo)) {
      throw new Error("Tipo de luz desconocido: " + String(tipo));
    }
    for (const [campo, valido] of CAMPOS_LUZ[tipo]) {
      if (!valido(luz[campo])) throw new Error("Luz inválida: campo " + campo);
    }
  }

  if (!esObjeto(m.nodos)) throw new Error("Campo nodos inválido");
  const nodosObj = m.nodos;
  const ids = Object.keys(nodosObj);
  if (ids.length > LIMITE_NODOS) throw new Error("Demasiados nodos: máximo " + LIMITE_NODOS);
  for (const id of ids) {
    if (idsReservados.has(id)) throw new Error("Identificador de nodo reservado: " + id);
    const n = nodosObj[id];
    if (!esObjeto(n)) throw new Error("Nodo inválido: " + id);
    if (typeof n.nombre !== "string" || !n.nombre.trim()) {
      throw new Error("Campo nombre inválido: " + id);
    }
    if (!vectorFinito(n.xy, 2)) throw new Error("Campo xy inválido: " + id);
    if (!esObjeto(n.salidas)) throw new Error("Campo salidas inválido: " + id);
  }

  const inicio = m.inicio;
  if (
    !esObjeto(inicio) ||
    typeof inicio.nodo !== "string" || !Object.hasOwn(nodosObj, inicio.nodo) ||
    !cardinales.includes(inicio.rumbo          )
  ) {
    throw new Error("Campo inicio inválido");
  }

  if (m.cartelas !== undefined && !Array.isArray(m.cartelas)) {
    throw new Error("Campo cartelas inválido");
  }
  const cartelas = m.cartelas                         ;
  if (cartelas && cartelas.length > LIMITE_CARTELAS) {
    throw new Error("Demasiadas cartelas: máximo " + LIMITE_CARTELAS);
  }
  for (const c of cartelas ?? []) {
    if (!esObjeto(c)) throw new Error("Cartela inválida: debe ser un objeto");
    const vista = c.vista;
    const vistaValida = esObjeto(vista) &&
      typeof vista.nodo === "string" && Object.hasOwn(nodosObj, vista.nodo) &&
      cardinales.includes(vista.rumbo          );
    if (!vistaValida) throw new Error("Cartela inválida: campo vista");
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

  for (const id of ids) {
    const n = nodosObj[id]                           ;
    const salidas = n.salidas                           ;
    const xy = n.xy                    ;
    for (const [h, destinoCrudo] of Object.entries(salidas)) {
      const destino = typeof destinoCrudo === "string" ? destinoCrudo : undefined;
      if (destino === undefined || !Object.hasOwn(nodosObj, destino)) {
        throw new Error("Salida desconocida en salidas: " + String(destinoCrudo));
      }
      const destinoXy = (nodosObj[destino]                           ).xy                    ;
      const dx = destinoXy[0] - xy[0];
      const dy = destinoXy[1] - xy[1];
      const rumbo = dx === 0 && dy !== 0 ? (dy > 0 ? 0 : 180)
        : dy === 0 && dx !== 0 ? (dx > 0 ? 90 : 270) : undefined;
      if (rumbo === undefined || String(rumbo) !== h) {
        throw new Error("Dirección inválida: " + id + "/" + h);
      }
    }
  }

  if (typeof m.modelo !== "string" || !m.modelo.trim()) throw new Error("Campo modelo inválido");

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

  if (/^\s*[\\/]{2}/.test(m.modelo) || /[\u0000-\u001f]/.test(m.modelo)) {
    throw new Error("URL no permitida en modelo");
  }
  let resuelta     ;
  try {
    resuelta = new URL(m.modelo, baseUrl);
  } catch {
    throw new Error("URL no permitida en modelo");
  }
  if (resuelta.protocol === "data:" ||
    !(mismoOrigenUrl(resuelta, baseUrl) || origenAdicionalPermitido(resuelta, origenes))) {
    throw new Error("URL no permitida en modelo");
  }
  (e                           ).modelo = resuelta.href;
  return e;
}
