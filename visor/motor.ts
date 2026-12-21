export type Rumbo = 0 | 90 | 180 | 270;
export type Pose = { nodo: string; rumbo: Rumbo };
export type Accion = "girarIzq" | "girarDer" | "avanzar" | "retroceder" | "pasoIzq" | "pasoDer";
type Intermedio = 45 | 135 | 225 | 315;
type Nodo = {
  nombre: string;
  xy: [number, number];
  salidas: Partial<Record<Rumbo, string>>;
  vistas: Partial<Record<Rumbo, string>>;
  intermedias?: Partial<Record<Intermedio, string>>;
};
export interface Escenario {
  version: 1;
  vistasParciales?: boolean;
  titulo: string;
  inicio: Pose;
  nodos: Record<string, Nodo>;
  cartelas?: { vista: Pose; rect: [number, number, number, number]; titulo: string; texto: string }[];
}
const cardinales = [0, 90, 180, 270] as const;
const intermediasValidas = [45, 135, 225, 315] as const;
const offsets = { avanzar: 0, pasoDer: 90, retroceder: 180, pasoIzq: 270 };
const idsReservados = new Set(["__proto__", "constructor", "prototype"]);
const dataImagen = /^data:image\/(?:jpeg|png|webp|avif|svg\+xml)(?:[;,]|$)/i;

export const LIMITE_NODOS = 2000;
export const LIMITE_CARTELAS = 1000;
export const LIMITE_URL_DATOS = 16_000_000;

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function parFinito(valor: unknown): valor is [number, number] {
  return Array.isArray(valor) && valor.length === 2 &&
    typeof valor[0] === "number" && Number.isFinite(valor[0]) &&
    typeof valor[1] === "number" && Number.isFinite(valor[1]);
}

function mismoOrigenUrl(url: URL, base: URL): boolean {
  if (url.protocol === "file:") return base.protocol === "file:";
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  return (base.protocol === "http:" || base.protocol === "https:") && url.origin === base.origin;
}

function origenAdicionalPermitido(url: URL, origenes: Set<string>): boolean {
  if (url.protocol === "file:") return origenes.has("file:");
  if (url.protocol === "http:" || url.protocol === "https:") return origenes.has(url.origin);
  return false;
}

export function rutaEscenarioPermitida(param: string, paginaHref: string): boolean {
  try {
    const pagina = new URL(paginaHref);
    const ruta = new URL(param, pagina);
    return mismoOrigenUrl(ruta, pagina);
  } catch {
    return false;
  }
}

export type Resultado = { tipo: "bloqueado" } | { tipo: "permitido"; destino: Pose };

export function resolver(e: Escenario, desde: Pose, accion: Accion): Resultado {
  if (accion === "girarIzq" || accion === "girarDer") {
    const delta = accion === "girarDer" ? 90 : 270;
    const vistas = e.nodos[desde.nodo].vistas;
    for (let paso = 1; paso < 4; paso++) {
      const rumbo = (desde.rumbo + paso * delta) % 360 as Rumbo;
      if (vistas[rumbo]) return { tipo: "permitido", destino: { nodo: desde.nodo, rumbo } };
    }
    return { tipo: "bloqueado" };
  }
  const direccion = (desde.rumbo + offsets[accion]) % 360 as Rumbo;
  const nodo = e.nodos[desde.nodo].salidas[direccion];
  if (nodo === undefined || !e.nodos[nodo].vistas[desde.rumbo]) return { tipo: "bloqueado" };
  return { tipo: "permitido", destino: { nodo, rumbo: desde.rumbo } };
}

export function imagenDe(e: Escenario, pose: Pose): string {
  const imagen = e.nodos[pose.nodo].vistas[pose.rumbo];
  if (!imagen) throw Error("Falta la vista " + pose.nodo + "/" + pose.rumbo);
  return imagen;
}

export function seleccionar(e: Escenario, desde: Pose, hasta: Pose) {
  const origen = e.nodos[desde.nodo];
  const giro = (hasta.rumbo - desde.rumbo + 360) % 360;
  const medio = (desde.rumbo + (giro === 90 ? 45 : 315)) % 360 as Intermedio;
  return {
    origen: imagenDe(e, desde),
    destino: imagenDe(e, hasta),
    intermedia: giro === 90 || giro === 270 ? origen.intermedias?.[medio] : undefined
  };
}

export function preparar(e: Escenario, base: string, opciones: { origenes?: string[] } = { origenes: [] }): Escenario {
  if (!esObjeto(e)) throw new Error("Manifiesto inválido: debe ser un objeto");
  const m = e as unknown as Record<string, unknown>;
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
  const cartelas = m.cartelas as unknown[] | undefined;
  if (cartelas && cartelas.length > LIMITE_CARTELAS) {
    throw new Error("Demasiadas cartelas: máximo " + LIMITE_CARTELAS);
  }
  const ids = Object.keys(nodosObj);
  if (ids.length > LIMITE_NODOS) throw new Error("Demasiados nodos: máximo " + LIMITE_NODOS);

  let baseUrl: URL;
  try {
    baseUrl = new URL(base);
  } catch {
    throw new Error("Base inválida");
  }
  const origenes = new Set<string>();
  const extra = opciones?.origenes ?? [];
  if (!Array.isArray(extra)) throw new Error("Campo origenes inválido");
  for (const origen of extra) {
    if (typeof origen !== "string") throw new Error("Campo origenes inválido");
    if (origen === "file:") {
      origenes.add("file:");
      continue;
    }
    let u: URL;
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
    const intermedias = (n.intermedias ?? {}) as Record<string, unknown>;
    for (const [campo, tabla, grados] of [
      ["vistas", vistas, cardinales],
      ["intermedias", intermedias, intermediasValidas]
    ] as const) {
      for (const [k, ruta] of Object.entries(tabla)) {
        if (!grados.some(h => String(h) === k) || typeof ruta !== "string" || !ruta.trim()) {
          throw new Error("Vista inválida en " + campo + ": " + id + "/" + k);
        }
        let resuelta: URL;
        try {
          resuelta = new URL(ruta, baseUrl);
        } catch {
          throw new Error("URL no permitida en " + campo + ": " + id + "/" + k);
        }
        let final: string;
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
        (tabla as Record<string, string>)[k] = final;
      }
    }
    if (!vistasParciales) {
      for (const h of cardinales) {
        if (!vistas[String(h)]) throw new Error("Falta la vista " + id + "/" + h);
      }
    }
  }

  const poseValida = (p: unknown): p is Pose => {
    if (!esObjeto(p) || typeof p.nodo !== "string" || !Object.hasOwn(nodosObj, p.nodo)) return false;
    if (!cardinales.includes(p.rumbo as Rumbo)) return false;
    const n = nodosObj[p.nodo];
    if (!esObjeto(n) || !esObjeto(n.vistas)) return false;
    return Boolean((n.vistas as Record<string, unknown>)[String(p.rumbo)]);
  };
  if (!poseValida(m.inicio)) throw new Error("Campo inicio inválido");

  for (const id of ids) {
    const n = nodosObj[id] as Record<string, unknown>;
    const vistas = n.vistas as Record<string, unknown>;
    const salidas = n.salidas as Record<string, unknown>;
    const xy = n.xy as [number, number];
    for (const [h, destinoCrudo] of Object.entries(salidas)) {
      const destino = typeof destinoCrudo === "string" ? destinoCrudo : undefined;
      if (destino === undefined || !Object.hasOwn(nodosObj, destino)) {
        throw new Error("Salida desconocida en salidas: " + String(destinoCrudo));
      }
      if (vistasParciales) {
        const nodoDestino = nodosObj[destino] as Record<string, unknown>;
        const vistasDestino = nodoDestino.vistas as Record<string, unknown>;
        if (!cardinales.some(r => Boolean(vistas[String(r)]) && Boolean(vistasDestino[String(r)]))) {
          throw new Error("Sin vista común: " + id + " → " + destino);
        }
      }
      const [x, y] = (nodosObj[destino] as Record<string, unknown>).xy as [number, number];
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
    const [x, y, w, h] = rect as [number, number, number, number];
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
