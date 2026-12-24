// Lógica pura de la escena 3D v2: pose de cámara, giros y luces.
// No usa three.js ni el DOM para poder probarla en Node.

import type { Accion, Pose, Resultado, Rumbo } from "./motor.js";

export type Vector3 = [number, number, number];
export type Color = [number, number, number];
export type Cartela = { vista: Pose; rect: [number, number, number, number]; titulo: string; texto: string };
export type LuzV2 =
  | { tipo: "sol"; direccion: Vector3; color: Color; intensidad: number }
  | { tipo: "area"; posicion: Vector3; orientacion: [number, number, number, number]; ancho: number; alto: number; color: Color; intensidad: number }
  | { tipo: "punto"; posicion: Vector3; color: Color; intensidad: number }
  | { tipo: "foco"; posicion: Vector3; direccion: Vector3; angulo: number; penumbra: number; color: Color; intensidad: number };
export type NodoV2 = { nombre: string; xy: [number, number]; salidas: Partial<Record<Rumbo, string>> };
export interface EscenarioV2 {
  version: 2;
  titulo: string;
  inicio: Pose;
  modelo: string;
  camara: { altura: number; fov: number };
  ambiente: { color: Color; intensidad: number; exposicion: number };
  luces: LuzV2[];
  nodos: Record<string, NodoV2>;
  cartelas?: Cartela[];
}

export const FACTOR_AMBIENTE = 0.3;

export type PoseCamara = { posicion: Vector3; yaw: number };

export type LuzMapeada =
  | { tipo: "sol"; direccion: Vector3; color: Color; intensidad: number }
  | {
      tipo: "area";
      posicion: Vector3;
      orientacion: [number, number, number, number];
      ancho: number;
      alto: number;
      color: Color;
      intensidad: number;
    }
  | { tipo: "punto"; posicion: Vector3; color: Color; intensidad: number }
  | {
      tipo: "foco";
      posicion: Vector3;
      direccion: Vector3;
      objetivo: Vector3;
      angulo: number;
      penumbra: number;
      color: Color;
      intensidad: number;
    };

const gradosARadianes = (grados: number) => grados * Math.PI / 180;

function normalizar(valor: number[]): number[] {
  let largo = 0;
  for (const parte of valor) largo += parte * parte;
  largo = Math.sqrt(largo);
  return valor.map(parte => parte / largo);
}

function copiarColor(color: Color): Color {
  return [color[0], color[1], color[2]];
}

/** Giro del plano: el norte es -Z y el este es +X en three.js. */
export function yawDeRumbo(rumbo: number): number {
  return -gradosARadianes(rumbo);
}

export function posicionDe(escenario: EscenarioV2, nodo: string): Vector3 {
  const [x, y] = escenario.nodos[nodo].xy;
  return [x, escenario.camara.altura, y === 0 ? 0 : -y];
}

export function poseDe(escenario: EscenarioV2, pose: Pose): PoseCamara {
  return { posicion: posicionDe(escenario, pose.nodo), yaw: yawDeRumbo(pose.rumbo) };
}

/** Diferencia angular con signo entre dos rumbos, en grados y por el camino corto. */
export function giroMasCorto(desde: number, hasta: number): number {
  const diferencia = ((hasta - desde) % 360 + 360) % 360;
  return diferencia > 180 ? diferencia - 360 : diferencia;
}

export function poseInterpolada(escenario: EscenarioV2, desde: Pose, hasta: Pose, t: number): PoseCamara {
  const inicio = posicionDe(escenario, desde.nodo);
  const fin = posicionDe(escenario, hasta.nodo);
  const posicion: Vector3 = [
    inicio[0] + (fin[0] - inicio[0]) * t,
    escenario.camara.altura,
    inicio[2] + (fin[2] - inicio[2]) * t
  ];
  const rumbo = desde.rumbo + giroMasCorto(desde.rumbo, hasta.rumbo) * t;
  return { posicion, yaw: yawDeRumbo(rumbo) };
}

/** Convierte el campo de visión horizontal del contrato al vertical de three.js. */
export function fovVertical(fovHorizontal: number, aspecto: number): number {
  if (!(aspecto > 0) || !Number.isFinite(aspecto)) throw new RangeError("Aspecto inválido");
  return 2 * Math.atan(Math.tan(gradosARadianes(fovHorizontal) / 2) / aspecto) * 180 / Math.PI;
}

export function mapearAmbiente(ambiente: EscenarioV2["ambiente"]) {
  return {
    color: copiarColor(ambiente.color),
    luzAmbiente: Math.PI * ambiente.intensidad * FACTOR_AMBIENTE,
    exposicion: 2 ** ambiente.exposicion
  };
}

export function mapearLuz(luz: LuzV2): LuzMapeada {
  if (luz.tipo === "sol") {
    const direccion = normalizar(luz.direccion) as Vector3;
    return { tipo: "sol", direccion, color: copiarColor(luz.color), intensidad: luz.intensidad };
  }
  if (luz.tipo === "area") {
    const orientacion = normalizar(luz.orientacion) as [number, number, number, number];
    return {
      tipo: "area",
      posicion: [...luz.posicion] as Vector3,
      orientacion,
      ancho: luz.ancho,
      alto: luz.alto,
      color: copiarColor(luz.color),
      intensidad: luz.intensidad
    };
  }
  if (luz.tipo === "punto") {
    return {
      tipo: "punto",
      posicion: [...luz.posicion] as Vector3,
      color: copiarColor(luz.color),
      intensidad: luz.intensidad
    };
  }
  const direccion = normalizar(luz.direccion) as Vector3;
  const objetivo: Vector3 = [
    luz.posicion[0] + direccion[0],
    luz.posicion[1] + direccion[1],
    luz.posicion[2] + direccion[2]
  ];
  return {
    tipo: "foco",
    posicion: [...luz.posicion] as Vector3,
    direccion,
    objetivo,
    angulo: luz.angulo,
    penumbra: luz.penumbra,
    color: copiarColor(luz.color),
    intensidad: luz.intensidad
  };
}

/** Índices de las luces de área más cercanas al visitante, ordenados por distancia. */
export function lucesAreaCercanas(
  posiciones: Vector3[],
  visitante: Vector3,
  maximo: number
): number[] {
  if (!(maximo > 0)) return [];
  const limite = Math.min(Math.floor(maximo), posiciones.length);
  return posiciones
    .map((posicion, indice) => {
      const dx = posicion[0] - visitante[0];
      const dy = posicion[1] - visitante[1];
      const dz = posicion[2] - visitante[2];
      return { indice, distancia: dx * dx + dy * dy + dz * dz };
    })
    .sort((a, b) => a.distancia - b.distancia || a.indice - b.indice)
    .slice(0, limite)
    .map(({ indice }) => indice);
}

const offsets = { avanzar: 0, pasoDer: 90, retroceder: 180, pasoIzq: 270 } as const;

/** Clave de pose para la interfaz del controlador; en v2 no hay imagen que cargar. */
export function vistaDe(escenario: EscenarioV2, pose: Pose): string {
  return pose.nodo + "/" + pose.rumbo;
}

export function resolverV2(escenario: EscenarioV2, desde: Pose, accion: Accion): Resultado {
  if (accion === "girarIzq" || accion === "girarDer") {
    const delta = accion === "girarDer" ? 90 : 270;
    return { tipo: "permitido", destino: { nodo: desde.nodo, rumbo: (desde.rumbo + delta) % 360 as Rumbo } };
  }
  const direccion = (desde.rumbo + offsets[accion]) % 360 as Rumbo;
  const nodo = escenario.nodos[desde.nodo].salidas[direccion];
  if (nodo === undefined) return { tipo: "bloqueado" };
  return { tipo: "permitido", destino: { nodo, rumbo: desde.rumbo } };
}

export function seleccionarV2(escenario: EscenarioV2, desde: Pose, hasta: Pose) {
  return {
    origen: vistaDe(escenario, desde),
    destino: vistaDe(escenario, hasta),
    intermedia: undefined
  };
}
