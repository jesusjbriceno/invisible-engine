import type { EscenarioV2 } from "./escena.js";
import type { Pose } from "./motor.js";

export interface OpcionesVisor3D {
  escenario: EscenarioV2;
  contenedor: HTMLElement;
  canvas: HTMLCanvasElement;
  alProgreso?: (porcentaje: number | null) => void;
  alPerderContexto?: () => void;
  alRecuperarContexto?: () => void;
}

export interface Visor3D {
  irAPose(pose: Pose): void;
  animarPaso(desde: Pose, hasta: Pose, duracion?: number): Promise<void>;
  destruir(): void;
  redimensionar(): void;
}

export function crearVisor3D(opciones: OpcionesVisor3D): Promise<Visor3D | null>;
