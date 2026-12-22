var EdicionStudio = (() => {
  "use strict";








































  function obtenerMotor()           {
    return (globalThis                                  ).Motor;
  }

  function obtenerExportar()              {
    return (globalThis                                              ).ExportarStudio;
  }

  const RUMBOS = ["Norte", "Este", "Sur", "Oeste"];
  const LETRAS = ["N", "E", "S", "O"];
  const DELTAS                                         = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const ACCIONES                         = {
    ArrowLeft: "girarIzq",
    ArrowRight: "girarDer",
    ArrowUp: "avanzar",
    ArrowDown: "retroceder",
    q: "pasoIzq",
    e: "pasoDer"
  };
  const TECLAS_RECORRIDO = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "q", "e"];

  function nodo(proyecto          , id        )                       {
    return proyecto.nodes.find(n => n.id === id);
  }

  function vecino(proyecto          , id        , direccion        )                       {
    const actual = nodo(proyecto, id);
    const delta = DELTAS[direccion];
    if (!actual || !delta) return undefined;
    const [dx, dy] = delta;
    return proyecto.nodes.find(n => n.x === actual.x + dx && n.y === actual.y + dy);
  }

  function conectado(proyecto          , a        , b        )          {
    return proyecto.links.some(par => par.includes(a) && par.includes(b));
  }

  function alternarCamino(proyecto          , a        , b        )          {
    if (conectado(proyecto, a, b)) {
      proyecto.links = proyecto.links.filter(par => !(par.includes(a) && par.includes(b)));
      return false;
    }
    proyecto.links.push([a, b]);
    return true;
  }

  function checkpoint(historial               , proyecto          , id        , d        )          {
    historial.push({
      proyecto: { ...proyecto, links: [...proyecto.links] },
      nodes: proyecto.nodes.map(n => ({ ...n, images: { ...n.images } })),
      id,
      d
    });
    if (historial.length > 12) historial.shift();
    return true;
  }

  function deshacer(historial               )                                                       {
    const prev = historial.pop();
    if (!prev) return null;
    return { proyecto: { ...prev.proyecto, nodes: prev.nodes }, id: prev.id, d: prev.d };
  }

  function cargar(proyecto          )





    {
    return {
      proyecto,
      id: proyecto.start.id,
      d: proyecto.start.d,
      dirty: false,
      historyStack: []
    };
  }

  function fijarInicio(proyecto          , id        , d        )                            {
    proyecto.start = { id, d };
    return { id, d };
  }

  function puedeEliminar(proyecto          , id        )          {
    return id !== proyecto.start.id && proyecto.nodes.length > 1;
  }

  function eliminarPosicion(proyecto          , id        )                                   {
    if (!puedeEliminar(proyecto, id)) return null;
    if (Array.isArray(proyecto.cartelas)) {
      const clave = "p" + id;
      proyecto.cartelas = proyecto.cartelas.filter(cartela => {
        if (typeof cartela !== "object" || cartela === null) return true;
        const vista = (cartela                       ).vista;
        if (typeof vista !== "object" || vista === null) return true;
        return (vista                      ).nodo !== clave;
      });
    }
    proyecto.nodes = proyecto.nodes.filter(n => n.id !== id);
    proyecto.links = proyecto.links.filter(par => !par.includes(id));
    return { id: proyecto.start.id, d: proyecto.start.d };
  }

  function renombrar(proyecto          , campo                  , id        , valor        )          {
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

  function tipoImagenValido(tipo         )          {
    return typeof tipo === "string" && /^image\/(jpeg|png|webp|avif)$/.test(tipo);
  }

  function avisoOrientacion(ancho        , alto        )                {
    if (!(ancho <= alto)) return null;
    return (
      "Foto " +
      (ancho === alto ? "cuadrada" : "vertical") +
      " (" + ancho + " × " + alto + "). Repite la toma con el móvil en horizontal. Consulta la guía de captura."
    );
  }

  function agregarPosicionVecina(
    proyecto          ,
    id        ,
    direccion
  )                               {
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
    proyecto          ,
    pose                           ,
    direccion               ,
    url
  )                                             {
    let id = pose.id;
    let d = pose.d;
    if (direccion !== null) {
      const nueva = agregarPosicionVecina(proyecto, id, direccion             );
      id = nueva.id;
      d = nueva.d;
    }
    const actual = nodo(proyecto, id);
    if (!actual) throw new Error("Posición inexistente");
    actual.images[d] = url;
    return { id, d, mensaje: "Vista añadida. Guarda el proyecto para conservar los cambios." };
  }

  function navegar(
    proyecto          ,
    pose                           ,
    tecla
  )                             {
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
    const offsets                         = {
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
