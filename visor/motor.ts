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
const offsets = { avanzar: 0, pasoDer: 90, retroceder: 180, pasoIzq: 270 };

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

export function preparar(e: Escenario, base: string): Escenario {
  function exigir(ok: unknown, mensaje: string): asserts ok {
    if (!ok) throw new Error(mensaje);
  }
  const poseValida = (p: Pose) => p && Object.hasOwn(e.nodos, p.nodo) && cardinales.includes(p.rumbo) && Boolean(e.nodos[p.nodo]?.vistas?.[p.rumbo]);
  exigir(e.version === 1 && e.titulo && e.nodos && poseValida(e.inicio), "Cabecera o inicio inválidos");
  for (const [id, n] of Object.entries(e.nodos)) {
    exigir(id && n.nombre && n.xy?.length === 2 && n.xy.every(Number.isFinite), "Nodo inválido: " + id);
    exigir(n.vistas && !Array.isArray(n.vistas) && Object.keys(n.vistas).length, "Sin vistas: " + id);
    if (e.vistasParciales !== true) {
      for (const h of cardinales) exigir(n.vistas[h], "Falta la vista " + id + "/" + h);
    }
    for (const [tabla, grados] of [[n.vistas, [0,90,180,270]], [n.intermedias ?? {}, [45,135,225,315]]] as const) {
      for (const [k, ruta] of Object.entries(tabla)) {
        exigir(grados.some(h => String(h) === k) && typeof ruta === "string" && ruta.trim(), "Vista inválida: " + id);
        (tabla as Record<string,string>)[k] = new URL(ruta, base).href;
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
