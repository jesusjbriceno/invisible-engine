var ProyectoStudio = (() => {
  "use strict";

  type Imagenes = Record<string, string>;
  type Posicion = {
    id: number;
    name: string;
    x: number;
    y: number;
    images: Imagenes;
    [extension: string]: unknown;
  };
  type Proyecto = {
    format: "invisible-studio/0.1";
    title: string;
    start: { id: number; d: number };
    nodes: Posicion[];
    links: [number, number][];
    vistasParciales?: boolean;
    [extension: string]: unknown;
  };

  const FORMATO = "invisible-studio/0.1";
  const DATA_IMAGEN = /^data:image\/(?:jpeg|png|webp|avif);base64,[A-Za-z0-9+/]+=*$/;

  function esObjeto(valor: unknown): valor is Record<string, unknown> {
    return typeof valor === "object" && valor !== null && !Array.isArray(valor);
  }

  function inicial(): Proyecto {
    return {
      format: FORMATO,
      title: "Mi primer mapa",
      start: { id: 1, d: 0 },
      nodes: [{ id: 1, name: "Entrada", x: 0, y: 0, images: {} }],
      links: []
    };
  }

  function esEntero(valor: unknown): valor is number {
    return typeof valor === "number" && Number.isSafeInteger(valor);
  }

  function motivoInvalido(valor: unknown): string | null {
    if (!esObjeto(valor)) return "el contenido debe ser un objeto JSON";
    if (valor.vistasParciales !== undefined && typeof valor.vistasParciales !== "boolean") {
      return "vistasParciales debe ser true o false";
    }
    if (valor.format !== FORMATO) {
      if (typeof valor.format === "string" && valor.format.startsWith("invisible-studio/")) {
        return "versión de borrador no compatible; este Studio abre " + FORMATO;
      }
      return "formato desconocido; se esperaba " + FORMATO;
    }
    if (typeof valor.title !== "string") return "el título debe ser texto";
    if (!Array.isArray(valor.nodes)) return "faltan las posiciones";
    if (!valor.nodes.length) return "el proyecto necesita al menos una posición";
    if (!Array.isArray(valor.links)) return "los caminos deben ser una lista";

    const ids = new Map<number, Record<string, unknown>>();
    const casillas = new Set<string>();
    for (const crudo of valor.nodes) {
      if (!esObjeto(crudo)) return "cada posición debe ser un objeto";
      const id = crudo.id;
      if (!esEntero(id) || id < 1 || ids.has(id)) {
        return "los identificadores de posición deben ser enteros positivos únicos";
      }
      const x = crudo.x;
      const y = crudo.y;
      if (!esEntero(x) || !esEntero(y)) return "cada posición necesita coordenadas enteras x e y";
      const casilla = x + "," + y;
      if (casillas.has(casilla)) return "hay dos posiciones en la misma casilla";
      if (typeof crudo.name !== "string") return "cada posición necesita un nombre de texto";
      if (!esObjeto(crudo.images)) return "las imágenes de cada posición deben ser un objeto";
      for (const [clave, src] of Object.entries(crudo.images)) {
        if (!/^[0123]$/.test(clave) || typeof src !== "string" || !DATA_IMAGEN.test(src)) {
          return "las vistas deben usar las claves 0, 1, 2 y 3 con imágenes JPG, PNG, WebP o AVIF incrustadas";
        }
      }
      ids.set(id, crudo);
      casillas.add(casilla);
    }

    const inicio = valor.start;
    if (
      !esObjeto(inicio) ||
      !esEntero(inicio.id) ||
      !ids.has(inicio.id) ||
      !esEntero(inicio.d) ||
      ![0, 1, 2, 3].includes(inicio.d)
    ) {
      return "el inicio debe ser una posición existente y un rumbo entre 0 y 3";
    }

    for (const par of valor.links) {
      if (!Array.isArray(par) || par.length !== 2) {
        return "cada camino debe unir dos posiciones vecinas existentes";
      }
      const [desdeId, hastaId] = par;
      if (!esEntero(desdeId) || !esEntero(hastaId)) {
        return "cada camino debe unir dos posiciones vecinas existentes";
      }
      const desde = ids.get(desdeId);
      const hasta = ids.get(hastaId);
      if (
        !desde ||
        !hasta ||
        Math.abs((desde.x as number) - (hasta.x as number)) +
          Math.abs((desde.y as number) - (hasta.y as number)) !== 1
      ) {
        return "cada camino debe unir dos posiciones vecinas existentes";
      }
    }
    return null;
  }

  function validar(valor: unknown): boolean {
    return motivoInvalido(valor) === null;
  }

  function esEscenarioV1(valor: unknown): boolean {
    if (!esObjeto(valor) || valor.format !== undefined) return false;
    if (valor.version === 1) return true;
    return esObjeto(valor.nodos) && esObjeto(valor.inicio);
  }

  function leer(texto: string): Proyecto {
    let valor: unknown;
    try {
      valor = JSON.parse(texto);
    } catch {
      throw new Error(
        "El archivo no contiene JSON válido. Elige un borrador de Studio (.json) o expórtalo de nuevo desde Studio."
      );
    }
    if (esEscenarioV1(valor)) {
      throw new Error(
        "Este archivo es un escenario v1 del visor, no un borrador editable de Studio. Ábrelo en el visor para recorrerlo; para editarlo necesitas el borrador de Studio."
      );
    }
    const motivo = motivoInvalido(valor);
    if (motivo !== null) {
      throw new Error(
        "El archivo no es un borrador válido de Studio 0.1: " + motivo + ". Corrige el archivo o expórtalo de nuevo desde Studio."
      );
    }
    return valor as Proyecto;
  }

  function serializar(proyecto: Proyecto): string {
    return JSON.stringify(proyecto);
  }

  return { inicial, validar, leer, serializar };
})();
