var AutoguardadoStudio = (() => {
  "use strict";

  type Proyecto = {
    [extension: string]: unknown;
  };

  type Almacen = {
    leer(): Promise<string | null>;
    escribir(texto: string): Promise<void>;
    apartar(texto: string): Promise<void>;
  };

  type Bloqueos = {
    adquirir(nombre: string): Promise<(() => void) | null>;
  };

  type Temporizadores = {
    programar(fn: () => void, ms: number): number;
    cancelar(id: number): void;
  };

  type ClaveEstado = "restaurado" | "guardado" | "noDisponible" | "bloqueado" | "dañado" | "dañadoSinCopia" | "error";

  type Estado = {
    clave: ClaveEstado;
    mensaje: string;
    aviso: boolean;
  };

  type ApiProyecto = {
    serializar(proyecto: Proyecto): string;
    leer(texto: string): Proyecto;
  };

  type Opciones = {
    almacen?: Almacen | null;
    bloqueos?: Bloqueos | null;
    temporizadores?: Temporizadores;
    retraso?: number;
    serializar?: (proyecto: Proyecto) => string;
    leerBorrador?: (texto: string) => Proyecto;
    alEstado?: (estado: Estado) => void;
    alRestaurar?: (proyecto: Proyecto) => void;
  };

  type Controlador = {
    iniciar(): Promise<void>;
    cambio(proyecto: Proyecto): void;
    reemplazar(proyecto: Proyecto): void;
    debeAvisarAlCerrar(): boolean;
    sustituyendo(): boolean;
    liberar(): void;
  };

  const NOMBRE_BASE = "invisible-engine-studio";
  const NOMBRE_ALMACEN = "borradores";
  const CLAVE_BORRADOR = "borrador";
  const CLAVE_APARTADO = "borrador-apartado";
  const NOMBRE_BLOQUEO = "invisible-engine-studio-borrador";
  const RETRASO = 1000;

  const MENSAJES: Record<ClaveEstado, string> = {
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

  function obtenerProyecto(): ApiProyecto | undefined {
    return (globalThis as unknown as { ProyectoStudio?: ApiProyecto }).ProyectoStudio;
  }

  function obtenerIndexedDB(): IDBFactory | null {
    try {
      return typeof indexedDB === "undefined" ? null : indexedDB;
    } catch {
      return null;
    }
  }

  function crearAlmacen(fabrica: IDBFactory | null = obtenerIndexedDB()): Almacen | null {
    if (!fabrica) return null;
    const idb = fabrica;
    let apertura: Promise<IDBDatabase> | null = null;
    function abrir(): Promise<IDBDatabase> {
      if (!apertura) {
        apertura = new Promise<IDBDatabase>((resolve, reject) => {
          let solicitud: IDBOpenDBRequest;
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
    async function leer(): Promise<string | null> {
      const db = await abrir();
      return new Promise<string | null>((resolve, reject) => {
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
    async function poner(clave: string, texto: string): Promise<void> {
      const db = await abrir();
      return new Promise<void>((resolve, reject) => {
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

  function obtenerLocks(): LockManager | null {
    try {
      if (typeof navigator === "undefined" || !navigator.locks) return null;
      return typeof navigator.locks.request === "function" ? navigator.locks : null;
    } catch {
      return null;
    }
  }

  function crearBloqueos(gestor: LockManager | null = obtenerLocks()): Bloqueos | null {
    if (!gestor) return null;
    return {
      adquirir(nombre: string): Promise<(() => void) | null> {
        return new Promise((resolve, reject) => {
          let resuelto = false;
          const responder = (valor: (() => void) | null) => {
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
                return new Promise<void>(terminar => {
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

  function crearTemporizadores(): Temporizadores {
    return {
      programar(fn: () => void, ms: number): number {
        return globalThis.setTimeout(fn, ms) as unknown as number;
      },
      cancelar(id: number): void {
        globalThis.clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
      }
    };
  }

  function crear(opciones: Opciones = {}): Controlador {
    const almacen = opciones.almacen !== undefined ? opciones.almacen : crearAlmacen();
    const bloqueos = opciones.bloqueos !== undefined ? opciones.bloqueos : crearBloqueos();
    const temporizadores = opciones.temporizadores ?? crearTemporizadores();
    const retraso = opciones.retraso ?? RETRASO;
    const serializar =
      opciones.serializar ??
      ((proyecto: Proyecto) => {
        const api = obtenerProyecto();
        return api ? api.serializar(proyecto) : JSON.stringify(proyecto);
      });
    const leerBorrador =
      opciones.leerBorrador ??
      ((texto: string) => {
        const api = obtenerProyecto();
        if (!api) throw new Error("ProyectoStudio no está disponible.");
        return api.leer(texto);
      });
    const alEstado = opciones.alEstado ?? (() => {});
    const alRestaurar = opciones.alRestaurar ?? (() => {});

    let disponible = almacen !== null;
    let bloqueado = false;
    let preparado = false;
    let proyectoActual: Proyecto | null = null;
    let revision = 0;
    let revisionGuardada = 0;
    let sinGuardar = false;
    let guardando = false;
    let repetir = false;
    let reemplazo = false;
    let temporizador: number | null = null;
    let liberarBloqueo: (() => void) | null = null;
    const avisados = new Set<string>();

    function anunciar(clave: ClaveEstado, unaVez = false) {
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

    function noDisponible(clave: "noDisponible" | "dañadoSinCopia" = "noDisponible") {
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

    async function vaciar(): Promise<void> {
      if (!preparado || !disponible || bloqueado || almacen === null) return;
      if (guardando) {
        repetir = true;
        return;
      }
      if (!proyectoActual || revision <= revisionGuardada) return;
      const rev = revision;
      let texto: string;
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

    async function iniciar(): Promise<void> {
      // Sin un bloqueo fiable, dos pestañas podrían pisarse el borrador.
      if (almacen === null || bloqueos === null) {
        preparado = true;
        noDisponible();
        return;
      }
      let permiso: (() => void) | null = null;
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
      let texto: string | null = null;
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
        let restaurado: Proyecto | null = null;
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

    function cambio(proyecto: Proyecto): void {
      proyectoActual = proyecto;
      revision++;
      sinGuardar = true;
      if (disponible && !bloqueado && preparado) programar();
    }

    function reemplazar(proyecto: Proyecto): void {
      proyectoActual = proyecto;
      revision++;
      sinGuardar = true;
      cancelarTemporizador();
      if (disponible && !bloqueado && preparado) {
        reemplazo = true;
        void vaciar();
      }
    }

    function debeAvisarAlCerrar(): boolean {
      return sinGuardar;
    }

    function sustituyendo(): boolean {
      return reemplazo;
    }

    function liberar(): void {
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
