import { imagenDe, resolver, seleccionar } from "./motor.js";
import type { Accion, Escenario, Pose } from "./motor.js";

const ACCIONES: Accion[] = ["girarIzq", "girarDer", "avanzar", "retroceder", "pasoIzq", "pasoDer"];

export interface Estado {
  pose: Pose;
  /** Cargando o animando: las acciones se ignoran. */
  ocupado: boolean;
  /** La última acción falló y se conservó la pose. */
  error: boolean;
}

export interface Paso {
  accion: Accion;
  desde: Pose;
  hasta: Pose;
  giro: boolean;
  /** Vista de destino, ya cargada. */
  vista: string;
  /** Vista a 45°, ya cargada; solo en giros de 90° con intermedias activadas. */
  intermedia?: string;
}

/** Lo que aporta la interfaz. El controlador no toca el DOM. */
export interface Interfaz<Contexto> {
  cargar(src: string): Promise<unknown>;
  /** Fija una vista sin animación: la inicial y la que se repone tras un fallo. */
  mostrar(src: string): Promise<unknown>;
  /** Termina cuando la vista de destino queda fija en pantalla. */
  animar(paso: Paso, contexto?: Contexto): Promise<void>;
  alCambiar(estado: Estado): void;
  intermedias(): boolean;
}

export type ResultadoAccion = "completada" | "ignorada" | "fallida";

export function crearControlador<Contexto = undefined>(escenario: Escenario, interfaz: Interfaz<Contexto>) {
  let pose: Pose = { ...escenario.inicio };
  let ocupado = true, error = false;

  const estado = (): Estado => ({ pose: { ...pose }, ocupado, error });
  const notificar = () => interfaz.alCambiar(estado());

  function destino(accion: Accion): Pose | undefined {
    const resultado = resolver(escenario, pose, accion);
    return resultado.tipo === "permitido" ? resultado.destino : undefined;
  }

  function planear(hasta: Pose) {
    const { destino: vista, intermedia } = seleccionar(escenario, pose, hasta);
    return { vista, intermedia: interfaz.intermedias() ? intermedia : undefined };
  }

  /** Adelanta la carga de los destinos posibles; sus fallos se tratan al dar el paso. */
  function precargar() {
    for (const accion of ACCIONES) {
      const hasta = destino(accion);
      if (!hasta) continue;
      const { vista, intermedia } = planear(hasta);
      for (const src of [vista, intermedia]) if (src) void interfaz.cargar(src).catch(() => {});
    }
  }

  return {
    get estado() { return estado(); },
    destino,
    precargar,

    /** Muestra la vista inicial. Si falla, el visor queda sin habilitar. */
    async iniciar(): Promise<void> {
      notificar();
      await interfaz.mostrar(imagenDe(escenario, pose));
      ocupado = false;
      notificar();
      precargar();
    },

    /** Nunca rechaza por un fallo de carga o de animación: conserva la pose y devuelve «fallida». */
    async actuar(accion: Accion, contexto?: Contexto): Promise<ResultadoAccion> {
      const hasta = ocupado ? undefined : destino(accion);
      if (!hasta) return "ignorada";
      ocupado = true;
      error = false;
      notificar();
      let resultado: ResultadoAccion = "completada";
      try {
        const { vista, intermedia } = planear(hasta);
        await interfaz.cargar(vista);
        if (intermedia) await interfaz.cargar(intermedia);
        await interfaz.animar(
          { accion, desde: { ...pose }, hasta: { ...hasta }, giro: hasta.rumbo !== pose.rumbo, vista, intermedia }, contexto);
        pose = hasta;
      } catch {
        error = true;
        resultado = "fallida";
        void interfaz.mostrar(imagenDe(escenario, pose)).catch(() => {});
      }
      ocupado = false;
      notificar();
      precargar();
      return resultado;
    }
  };
}
