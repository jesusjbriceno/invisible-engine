var EdicionStudio = (() => {
  "use strict";

  type Direccion = 0 | 1 | 2 | 3;
  type Accion = "girarIzq" | "girarDer" | "avanzar" | "retroceder" | "pasoIzq" | "pasoDer";
  type Posicion = {
    id: number;
    name: string;
    x: number;
    y: number;
    images: Record<string, string>;
    [extension: string]: unknown;
  };
  type Proyecto = {
    title: string;
    start: { id: number; d: number };
    nodes: Posicion[];
    links: [number, number][];
    vistasParciales?: boolean;
    [extension: string]: unknown;
  };
  type Instantanea = {
    proyecto: Proyecto;
    nodes: Posicion[];
    id: number;
    d: number;
  };
  type ResultadoNavegacion =
    | { ok: true; id: number; d: number }
    | { ok: false; mensaje: string };

  type MotorApi = {
    resolver(
      escenario: unknown,
      desde: { nodo: string; rumbo: number },
      accion: Accion
    ): { tipo: "bloqueado" } | { tipo: "permitido"; destino: { nodo: string; rumbo: number } };
  };
  type ExportarApi = {
    escenarioRecorrido(proyecto: Proyecto): unknown;
  };

  function obtenerMotor(): MotorApi {
    return (globalThis as unknown as { Motor: MotorApi }).Motor;
  }

  function obtenerExportar(): ExportarApi {
    return (globalThis as unknown as { ExportarStudio: ExportarApi }).ExportarStudio;
  }

  const RUMBOS = ["Norte", "Este", "Sur", "Oeste"];
  const LETRAS = ["N", "E", "S", "O"];
  const DELTAS: readonly (readonly [number, number])[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const ACCIONES: Record<string, Accion> = {
    ArrowLeft: "girarIzq",
    ArrowRight: "girarDer",
    ArrowUp: "avanzar",
    ArrowDown: "retroceder",
    q: "pasoIzq",
    e: "pasoDer"
  };
  const TECLAS_RECORRIDO = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "q", "e"];

  function nodo(proyecto: Proyecto, id: number): Posicion | undefined {
    return proyecto.nodes.find(n => n.id === id);
  }

  function vecino(proyecto: Proyecto, id: number, direccion: number): Posicion | undefined {
    const actual = nodo(proyecto, id);
    const delta = DELTAS[direccion];
    if (!actual || !delta) return undefined;
    const [dx, dy] = delta;
    return proyecto.nodes.find(n => n.x === actual.x + dx && n.y === actual.y + dy);
  }

  function conectado(proyecto: Proyecto, a: number, b: number): boolean {
    return proyecto.links.some(par => par.includes(a) && par.includes(b));
  }

  function alternarCamino(proyecto: Proyecto, a: number, b: number): boolean {
    if (conectado(proyecto, a, b)) {
      proyecto.links = proyecto.links.filter(par => !(par.includes(a) && par.includes(b)));
      return false;
    }
    proyecto.links.push([a, b]);
    return true;
  }

  function checkpoint(historial: Instantanea[], proyecto: Proyecto, id: number, d: number): boolean {
    historial.push({
      proyecto: { ...proyecto, links: [...proyecto.links] },
      nodes: proyecto.nodes.map(n => ({ ...n, images: { ...n.images } })),
      id,
      d
    });
    if (historial.length > 12) historial.shift();
    return true;
  }

  function deshacer(historial: Instantanea[]): { proyecto: Proyecto; id: number; d: number } | null {
    const prev = historial.pop();
    if (!prev) return null;
    return { proyecto: { ...prev.proyecto, nodes: prev.nodes }, id: prev.id, d: prev.d };
  }

  function cargar(proyecto: Proyecto): {
    proyecto: Proyecto;
    id: number;
    d: number;
    dirty: boolean;
    historyStack: Instantanea[];
  } {
    return {
      proyecto,
      id: proyecto.start.id,
      d: proyecto.start.d,
      dirty: false,
      historyStack: []
    };
  }

  function fijarInicio(proyecto: Proyecto, id: number, d: number): { id: number; d: number } {
    proyecto.start = { id, d };
    return { id, d };
  }

  function puedeEliminar(proyecto: Proyecto, id: number): boolean {
    return id !== proyecto.start.id && proyecto.nodes.length > 1;
  }

  function eliminarPosicion(proyecto: Proyecto, id: number): { id: number; d: number } | null {
    if (!puedeEliminar(proyecto, id)) return null;
    if (Array.isArray(proyecto.cartelas)) {
      const clave = "p" + id;
      proyecto.cartelas = proyecto.cartelas.filter(cartela => {
        if (typeof cartela !== "object" || cartela === null) return true;
        const vista = (cartela as { vista?: unknown }).vista;
        if (typeof vista !== "object" || vista === null) return true;
        return (vista as { nodo?: unknown }).nodo !== clave;
      });
    }
    proyecto.nodes = proyecto.nodes.filter(n => n.id !== id);
    proyecto.links = proyecto.links.filter(par => !par.includes(id));
    return { id: proyecto.start.id, d: proyecto.start.d };
  }

  function renombrar(proyecto: Proyecto, campo: "title" | "name", id: number, valor: string): boolean {
    const texto = valor.trim();
    if (!texto) return false;
    if (campo === "title") {
      proyecto.title = texto;
      return true;
    }
    const actual = nodo(proyecto, id);
    if (!actual) return false;
    actual.name = texto;
    return true;
  }

  function tipoImagenValido(tipo: unknown): boolean {
    return typeof tipo === "string" && /^image\/(jpeg|png|webp|avif)$/.test(tipo);
  }

  function avisoOrientacion(ancho: number, alto: number): string | null {
    if (!(ancho <= alto)) return null;
    return (
      "Foto " +
      (ancho === alto ? "cuadrada" : "vertical") +
      " (" + ancho + " × " + alto + "). Repite la toma con el móvil en horizontal. Consulta la guía de captura."
    );
  }

  function agregarPosicionVecina(
    proyecto: Proyecto,
    id: number,
    direccion: Direccion
  ): { id: number; d: Direccion } {
    const actual = nodo(proyecto, id);
    const delta = DELTAS[direccion];
    if (!actual || !delta) throw new Error("Posición o dirección inexistente");
    const key = Math.max(...proyecto.nodes.map(n => n.id)) + 1;
    const [dx, dy] = delta;
    proyecto.nodes.push({
      id: key,
      name: "Posición " + key,
      x: actual.x + dx,
      y: actual.y + dy,
      images: {}
    });
    proyecto.links.push([id, key]);
    return { id: key, d: direccion };
  }

  function adjuntarImagen(
    proyecto: Proyecto,
    pose: { id: number; d: number },
    direccion: number | null,
    url: string
  ): { id: number; d: number; mensaje: string } {
    let id = pose.id;
    let d = pose.d;
    if (direccion !== null) {
      const nueva = agregarPosicionVecina(proyecto, id, direccion as Direccion);
      id = nueva.id;
      d = nueva.d;
    }
    const actual = nodo(proyecto, id);
    if (!actual) throw new Error("Posición inexistente");
    actual.images[d] = url;
    return { id, d, mensaje: "Vista añadida. Guarda el proyecto para conservar los cambios." };
  }

  function navegar(
    proyecto: Proyecto,
    pose: { id: number; d: number },
    tecla: string
  ): ResultadoNavegacion | null {
    const accion = ACCIONES[tecla];
    if (!accion) return null;
    const turning = tecla === "ArrowLeft" || tecla === "ArrowRight";
    const actual = nodo(proyecto, pose.id);
    if (!actual) return { ok: false, mensaje: "Posición no encontrada." };
    const giroDelta = tecla === "ArrowLeft" ? 3 : 1;
    if (turning && !proyecto.vistasParciales) {
      const heading = (pose.d + giroDelta) % 4;
      if (!actual.images[heading]) {
        return {
          ok: false,
          mensaje: "Falta la vista " + RUMBOS[heading] + " de " + actual.name + "."
        };
      }
    }
    const escenario = obtenerExportar().escenarioRecorrido(proyecto);
    const resultado = obtenerMotor().resolver(
      escenario,
      { nodo: "p" + pose.id, rumbo: (pose.d * 90) % 360 },
      accion
    );
    if (resultado.tipo === "permitido") {
      return {
        ok: true,
        id: Number(resultado.destino.nodo.slice(1)),
        d: resultado.destino.rumbo / 90
      };
    }
    if (turning) {
      if (
        proyecto.vistasParciales &&
        ![0, 1, 2, 3].some(i => i !== pose.d && actual.images[i])
      ) {
        return { ok: false, mensaje: "Esta posición tiene una sola vista." };
      }
      const heading = (pose.d + giroDelta) % 4;
      return {
        ok: false,
        mensaje: "Falta la vista " + RUMBOS[heading] + " de " + actual.name + "."
      };
    }
    const offsets: Record<Accion, number> = {
      girarIzq: 0,
      girarDer: 0,
      avanzar: 0,
      retroceder: 2,
      pasoIzq: 3,
      pasoDer: 1
    };
    const direction = (pose.d + offsets[accion]) % 4;
    const target = vecino(proyecto, pose.id, direction);
    if (!target || !conectado(proyecto, pose.id, target.id)) {
      return { ok: false, mensaje: "Camino cerrado." };
    }
    return {
      ok: false,
      mensaje: "Falta la vista " + RUMBOS[pose.d] + " de " + target.name + "."
    };
  }

  return {
    RUMBOS,
    LETRAS,
    DELTAS,
    TECLAS_RECORRIDO,
    nodo,
    vecino,
    conectado,
    alternarCamino,
    checkpoint,
    deshacer,
    cargar,
    fijarInicio,
    puedeEliminar,
    eliminarPosicion,
    renombrar,
    tipoImagenValido,
    avisoOrientacion,
    agregarPosicionVecina,
    adjuntarImagen,
    navegar
  };
})();
