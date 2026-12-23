var AutoguardadoStudio = (() => {
  "use strict";




















                                                                                               
































  const NOMBRE_BASE = "invisible-engine-studio";
  const NOMBRE_ALMACEN = "borradores";
  const CLAVE_BORRADOR = "borrador";
  const CLAVE_APARTADO = "borrador-apartado";
  const NOMBRE_BLOQUEO = "invisible-engine-studio-borrador";
  const RETRASO = 1000;

  const MENSAJES                              = {
    restaurado: "Borrador restaurado del dispositivo. Descarga el proyecto para conservar una copia.",
    guardado: "Borrador guardado automáticamente en este dispositivo.",
    noDisponible:
      "No se puede guardar automáticamente en este dispositivo. Usa «Guardar proyecto» para descargar tu borrador.",
    bloqueado:
      "Otra pestaña de Studio está guardando el borrador. Esta pestaña no lo sobrescribirá; usa «Guardar proyecto» para descargar tus cambios.",
    dañado: "El borrador guardado está dañado y no se ha podido restaurar. Se conserva una copia en este dispositivo.",
    dañadoSinCopia:
      "El borrador guardado está dañado y no se ha borrado. Studio no guardará automáticamente; usa «Guardar proyecto» para descargar tus cambios.",
    error: "No se pudo guardar automáticamente el borrador. Usa «Guardar proyecto» para descargar tus cambios."
  };

  function obtenerProyecto()                          {
    return (globalThis                                               ).ProyectoStudio;
  }

  function obtenerIndexedDB()                    {
    try {
      return typeof indexedDB === "undefined" ? null : indexedDB;
    } catch {
      return null;
    }
  }

  function crearAlmacen(fabrica                    = obtenerIndexedDB())                 {
    if (!fabrica) return null;
    const idb = fabrica;
    let apertura                              = null;
    function abrir()                       {
      if (!apertura) {
        apertura = new Promise             ((resolve, reject) => {
          let solicitud                  ;
          try {
            solicitud = idb.open(NOMBRE_BASE, 1);
          } catch (error) {
            reject(error);
            return;
          }
          solicitud.onupgradeneeded = () => {
            const db = solicitud.result;
            if (!db.objectStoreNames.contains(NOMBRE_ALMACEN)) db.createObjectStore(NOMBRE_ALMACEN);
          };
          solicitud.onerror = () => reject(solicitud.error ?? new Error("No se pudo abrir el almacén local."));
          solicitud.onblocked = () => reject(new Error("El almacén local está bloqueado."));
          solicitud.onsuccess = () => {
            const db = solicitud.result;
            db.onversionchange = () => db.close();
            resolve(db);
          };
        }).catch(error => {
          apertura = null;
          throw error;
        });
      }
      return apertura;
    }
    async function leer()                         {
      const db = await abrir();
      return new Promise               ((resolve, reject) => {
        try {
          const transaccion = db.transaction(NOMBRE_ALMACEN, "readonly");
          const peticion = transaccion.objectStore(NOMBRE_ALMACEN).get(CLAVE_BORRADOR);
          peticion.onerror = () => reject(peticion.error ?? new Error("No se pudo leer el borrador guardado."));
          peticion.onsuccess = () => {
            const valor = peticion.result;
            resolve(typeof valor === "string" ? valor : null);
          };
        } catch (error) {
          reject(error);
        }
      });
    }
    async function poner(clave        , texto        )                {
      const db = await abrir();
      return new Promise      ((resolve, reject) => {
        try {
          const transaccion = db.transaction(NOMBRE_ALMACEN, "readwrite");
          const peticion = transaccion.objectStore(NOMBRE_ALMACEN).put(texto, clave);
          peticion.onerror = () => reject(peticion.error ?? new Error("No se pudo guardar el borrador."));
          transaccion.onerror = () => reject(transaccion.error ?? new Error("No se pudo guardar el borrador."));
          transaccion.onabort = () => reject(transaccion.error ?? new Error("No se pudo guardar el borrador."));
          transaccion.oncomplete = () => resolve();
        } catch (error) {
          reject(error);
        }
      });
    }
    return {
      leer,
      escribir: texto => poner(CLAVE_BORRADOR, texto),
      apartar: texto => poner(CLAVE_APARTADO, texto)
    };
  }

  function obtenerLocks()                     {
    try {
      if (typeof navigator === "undefined" || !navigator.locks) return null;
      return typeof navigator.locks.request === "function" ? navigator.locks : null;
    } catch {
      return null;
    }
  }

  function crearBloqueos(gestor                     = obtenerLocks())                  {
    if (!gestor) return null;
    return {
      adquirir(nombre        )                               {
        return new Promise((resolve, reject) => {
          let resuelto = false;
          const responder = (valor                     ) => {
            if (resuelto) return;
            resuelto = true;
            resolve(valor);
          };
          try {
            gestor
              .request(nombre, { ifAvailable: true }, lock => {
                if (!lock) {
                  responder(null);
                  return undefined;
                }
                return new Promise      (terminar => {
                  responder(() => terminar());
                });
              })
              .catch(reject);
          } catch (error) {
            reject(error);
          }
        });
      }
    };
  }

  function crearTemporizadores()                 {
    return {
      programar(fn            , ms        )         {
        return globalThis.setTimeout(fn, ms)                     ;
      },
      cancelar(id        )       {
        globalThis.clearTimeout(id                                            );
      }
    };
  }

  function crear(opciones           = {})              {
    const almacen = opciones.almacen !== undefined ? opciones.almacen : crearAlmacen();
    const bloqueos = opciones.bloqueos !== undefined ? opciones.bloqueos : crearBloqueos();
    const temporizadores = opciones.temporizadores ?? crearTemporizadores();
    const retraso = opciones.retraso ?? RETRASO;
    const serializar =
      opciones.serializar ??
      ((proyecto          ) => {
        const api = obtenerProyecto();
        return api ? api.serializar(proyecto) : JSON.stringify(proyecto);
      });
    const leerBorrador =
      opciones.leerBorrador ??
      ((texto        ) => {
        const api = obtenerProyecto();
        if (!api) throw new Error("ProyectoStudio no está disponible.");
        return api.leer(texto);
      });
    const alEstado = opciones.alEstado ?? (() => {});
    const alRestaurar = opciones.alRestaurar ?? (() => {});

    let disponible = almacen !== null;
    let bloqueado = false;
    let preparado = false;
    let proyectoActual                  = null;
    let revision = 0;
    let revisionGuardada = 0;
    let sinGuardar = false;
    let guardando = false;
    let repetir = false;
    let reemplazo = false;
    let temporizador                = null;
    let liberarBloqueo                      = null;
    const avisados = new Set        ();

    function anunciar(clave             , unaVez = false) {
      if (unaVez) {
        if (avisados.has(clave)) return;
        avisados.add(clave);
      }
      alEstado({
        clave,
        mensaje: MENSAJES[clave],
        aviso: clave !== "restaurado" && clave !== "guardado"
      });
    }

    function cancelarTemporizador() {
      if (temporizador !== null) {
        temporizadores.cancelar(temporizador);
        temporizador = null;
      }
    }

    function noDisponible(clave                                    = "noDisponible") {
      disponible = false;
      cancelarTemporizador();
      anunciar(clave, true);
    }

    function programar() {
      if (!disponible || bloqueado) return;
      cancelarTemporizador();
      temporizador = temporizadores.programar(() => {
        temporizador = null;
        void vaciar();
      }, retraso);
    }

    async function vaciar()                {
      if (!preparado || !disponible || bloqueado || almacen === null) return;
      if (guardando) {
        repetir = true;
        return;
      }
      if (!proyectoActual || revision <= revisionGuardada) return;
      const rev = revision;
      let texto        ;
      try {
        texto = serializar(proyectoActual);
      } catch {
        reemplazo = false;
        anunciar("error", true);
        return;
      }
      guardando = true;
      try {
        await almacen.escribir(texto);
      } catch {
        // El siguiente cambio lo vuelve a intentar: puede haberse liberado espacio.
        guardando = false;
        if (repetir) {
          // Había un cambio posterior en espera, quizá más pequeño.
          repetir = false;
          void vaciar();
          return;
        }
        reemplazo = false;
        anunciar("error", true);
        return;
      }
      guardando = false;
      avisados.delete("error");
      if (rev > revisionGuardada) revisionGuardada = rev;
      if (revision <= revisionGuardada) {
        sinGuardar = false;
        reemplazo = false;
        anunciar("guardado");
      } else {
        sinGuardar = true;
      }
      if (disponible && !bloqueado && (repetir || (revision > revisionGuardada && temporizador === null))) {
        repetir = false;
        void vaciar();
      } else {
        repetir = false;
      }
    }

    async function iniciar()                {
      // Sin un bloqueo fiable, dos pestañas podrían pisarse el borrador.
      if (almacen === null || bloqueos === null) {
        preparado = true;
        noDisponible();
        return;
      }
      let permiso                      = null;
      try {
        permiso = await bloqueos.adquirir(NOMBRE_BLOQUEO);
      } catch {
        preparado = true;
        noDisponible();
        return;
      }
      if (permiso === null) {
        bloqueado = true;
        preparado = true;
        anunciar("bloqueado", true);
        return;
      }
      liberarBloqueo = permiso;
      let texto                = null;
      try {
        texto = await almacen.leer();
      } catch {
        preparado = true;
        noDisponible();
        return;
      }
      preparado = true;
      if (texto !== null && revision > 0) {
        // Hay ediciones hechas antes de recuperar el borrador: no se pisa ninguno de los dos.
        noDisponible();
        return;
      }
      if (texto !== null) {
        let restaurado                  = null;
        try {
          restaurado = leerBorrador(texto);
        } catch {
          // Nada se guarda encima hasta tener la copia.
          preparado = false;
          try {
            await almacen.apartar(texto);
          } catch {
            preparado = true;
            noDisponible("dañadoSinCopia");
            return;
          }
          preparado = true;
          anunciar("dañado", true);
        }
        if (restaurado !== null) {
          revisionGuardada = revision;
          sinGuardar = false;
          cancelarTemporizador();
          alRestaurar(restaurado);
          anunciar("restaurado", true);
          return;
        }
      }
      if (revision > revisionGuardada && temporizador === null) void vaciar();
    }

    function cambio(proyecto          )       {
      proyectoActual = proyecto;
      revision++;
      sinGuardar = true;
      if (disponible && !bloqueado && preparado) programar();
    }

    function reemplazar(proyecto          )       {
      proyectoActual = proyecto;
      revision++;
      sinGuardar = true;
      cancelarTemporizador();
      if (disponible && !bloqueado && preparado) {
        reemplazo = true;
        void vaciar();
      }
    }

    function debeAvisarAlCerrar()          {
      return sinGuardar;
    }

    function sustituyendo()          {
      return reemplazo;
    }

    function liberar()       {
      cancelarTemporizador();
      if (liberarBloqueo) {
        const liberarActual = liberarBloqueo;
        liberarBloqueo = null;
        liberarActual();
      }
    }

    return { iniciar, cambio, reemplazar, debeAvisarAlCerrar, sustituyendo, liberar };
  }

  return {
    NOMBRE_BASE,
    NOMBRE_ALMACEN,
    CLAVE_BORRADOR,
    NOMBRE_BLOQUEO,
    RETRASO,
    crear
  };
})();
