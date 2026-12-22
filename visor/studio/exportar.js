var ExportarStudio = (() => {
  "use strict";










































  function obtenerMotor()                       {
    return (globalThis                                   ).Motor;
  }

  const RUMBOS = ["norte", "este", "sur", "oeste"];

  function clonar   (valor   )    {
    return JSON.parse(JSON.stringify(valor))     ;
  }

  function convertir(proyecto          , estricto = true, incluirOpcionales = true)                                                     {
    const errores                  = [];
    const parcial = proyecto.vistasParciales === true;
    const nodos                                = {};
    const ids = new Map                ();
    for (const posicion of proyecto.nodes) {
      const { id, name, x, y, images } = posicion;
      const clave = "p" + id;
      ids.set(id, clave);
      const vistas                         = {};
      for (let d = 0; d < 4; d++) {
        if (images[d]) vistas[d * 90] = images[d];
        else if (!parcial) errores.push({ id, d, motivo: "Falta " + RUMBOS[d] });
      }
      if (parcial && !Object.keys(vistas).length) {
        errores.push({ id, d: 0, motivo: "Añade al menos una vista" });
      } else if (parcial && id === proyecto.start.id && !images[proyecto.start.d]) {
        errores.push({ id, d: proyecto.start.d, motivo: "Falta la vista inicial" });
      }
      const nodo                = { nombre: name.trim() || clave, xy: [x, y], vistas, salidas: {} };
      if (incluirOpcionales && posicion.intermedias !== undefined) {
        nodo.intermedias = clonar(posicion.intermedias);
      }
      nodos[clave] = nodo;
    }
    for (const [a, b] of proyecto.links) {
      const claveDesde = ids.get(a);
      const claveHasta = ids.get(b);
      const desde = claveDesde === undefined ? undefined : nodos[claveDesde];
      const hasta = claveHasta === undefined ? undefined : nodos[claveHasta];
      if (!desde || !hasta) throw Error("Enlace a una posición inexistente");
      const dx = hasta.xy[0] - desde.xy[0];
      const dy = hasta.xy[1] - desde.xy[1];
      if (Math.abs(dx) + Math.abs(dy) !== 1) throw Error("Enlace fuera de la cuadrícula");
      const rumbo = dx ? (dx > 0 ? 90 : 270) : (dy > 0 ? 0 : 180);
      if (desde.salidas[rumbo]) {
        if (estricto) throw Error("Enlace duplicado");
        continue;
      }
      if (parcial && !Object.keys(desde.vistas).some(r => hasta.vistas[r])) {
        const comun = Number(Object.keys(desde.vistas)[0] ?? 0) / 90;
        errores.push({ id: b, d: comun, motivo: "Falta una orientación común con " + desde.nombre });
      }
      desde.salidas[rumbo] = claveHasta          ;
      hasta.salidas[(rumbo + 180) % 360] = claveDesde          ;
    }
    const inicio = { nodo: ids.get(proyecto.start.id)          , rumbo: proyecto.start.d * 90 };
    const alcanzables = new Set        ([inicio.nodo]);
    for (const clave of alcanzables) {
      for (const destino of Object.values(nodos[clave].salidas)) alcanzables.add(destino);
    }
    for (const [id, clave] of ids) {
      if (!alcanzables.has(clave)) errores.push({ id, d: 0, motivo: "Sin camino desde el inicio" });
    }
    const escenario            = {
      version: 1,
      ...(parcial ? { vistasParciales: true          } : {}),
      titulo: proyecto.title.trim() || "Visita",
      inicio,
      nodos
    };
    if (incluirOpcionales && proyecto.cartelas !== undefined) {
      escenario.cartelas = clonar(proyecto.cartelas);
    }
    return { errores, escenario };
  }

  function revisarEscenario(proyecto          )           {
    const { errores, escenario } = convertir(proyecto);
    if (errores.length) return { errores };
    return { errores, escenario };
  }

  // Proyección ligera y permisiva para recorrer: omite cartelas e intermedias y
  // tolera enlaces repetidos; Motor.resolver solo necesita nodos, vistas y salidas.
  function escenarioRecorrido(proyecto          )            {
    return convertir(proyecto, false, false).escenario;
  }

  function basePorDefecto()         {
    if (typeof location !== "undefined" && typeof location.href === "string" && location.href) {
      return location.href;
    }
    return "https://studio.invisible-engine.invalid/";
  }

  function validarEscenario(escenario         , base         )            {
    const motor = obtenerMotor();
    if (!motor || typeof motor.preparar !== "function") {
      throw new Error("El motor no está disponible para validar el escenario.");
    }
    // preparar muta las referencias de URL: se valida una copia separada y se
    // devuelve otra copia independiente con las referencias originales intactas.
    const validacion = clonar(escenario)             ;
    motor.preparar(validacion                                      , base || basePorDefecto());
    return clonar(escenario)             ;
  }

  function exportarEscenario(proyecto          , base         )           {
    const revision = revisarEscenario(proyecto);
    if (!revision.escenario) return revision;
    return { errores: [], escenario: validarEscenario(revision.escenario, base) };
  }

  return { revisarEscenario, escenarioRecorrido, validarEscenario, exportarEscenario };
})();

var revisarEscenario = ExportarStudio.revisarEscenario;
