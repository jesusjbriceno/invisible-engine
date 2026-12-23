import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const leer = ruta => readFileSync(new URL(ruta, import.meta.url), "utf8");

function cargar() {
  const contexto = createContext({ console });
  runInContext(leer("../visor/studio/proyecto.js"), contexto);
  runInContext(leer("../visor/studio/autoguardado.js"), contexto);
  return {
    contexto,
    evaluar: codigo => runInContext(codigo, contexto),
    Autoguardado: runInContext("AutoguardadoStudio", contexto),
    Proyecto: runInContext("ProyectoStudio", contexto)
  };
}

function proyecto(titulo = "Mapa") {
  return {
    format: "invisible-studio/0.1",
    title: titulo,
    start: { id: 1, d: 0 },
    nodes: [{ id: 1, name: "Entrada", x: 0, y: 0, images: {} }],
    links: []
  };
}

function temporizadoresFalsos() {
  let ahora = 0;
  let siguienteId = 1;
  const tareas = new Map();
  return {
    programar(fn, ms) {
      const id = siguienteId++;
      tareas.set(id, { fn, cuando: ahora + ms });
      return id;
    },
    cancelar(id) {
      tareas.delete(id);
    },
    avanzar(ms) {
      const destino = ahora + ms;
      for (;;) {
        let elegida = null;
        for (const [id, tarea] of tareas) {
          if (
            tarea.cuando <= destino &&
            (!elegida ||
              tarea.cuando < elegida.tarea.cuando ||
              (tarea.cuando === elegida.tarea.cuando && id < elegida.id))
          ) {
            elegida = { id, tarea };
          }
        }
        if (!elegida) break;
        tareas.delete(elegida.id);
        ahora = elegida.tarea.cuando;
        elegida.tarea.fn();
      }
      ahora = destino;
    },
    pendientes() {
      return tareas.size;
    }
  };
}

function almacenFalso(inicial = null) {
  const estado = {
    texto: inicial,
    escrituras: [],
    lecturas: 0,
    fallarLectura: false,
    fallarEscritura: false
  };
  return {
    estado,
    async leer() {
      estado.lecturas++;
      if (estado.fallarLectura) throw new Error("fallo de lectura");
      return estado.texto;
    },
    async apartar(texto) {
      if (estado.fallarApartado) throw new Error("fallo al apartar");
      estado.apartado = texto;
    },
    async escribir(texto) {
      estado.escrituras.push(texto);
      if (estado.fallarEscritura) throw new Error("fallo de escritura");
      estado.texto = texto;
    }
  };
}

const asentar = () => new Promise(resolve => setImmediate(resolve));

function controlar(Autoguardado, almacen, extra = {}) {
  const estados = [];
  const restaurados = [];
  const temporizadores = extra.temporizadores ?? temporizadoresFalsos();
  const opciones = {
    almacen,
    temporizadores,
    retraso: 1000,
    alEstado: estado => estados.push(estado),
    alRestaurar: valor => restaurados.push(valor)
  };
  if ("bloqueos" in extra) opciones.bloqueos = extra.bloqueos;
  else opciones.bloqueos = { adquirir: async () => () => {} };
  const controlador = Autoguardado.crear(opciones);
  return { controlador, estados, restaurados, temporizadores };
}

test("AutoguardadoStudio usa el almacén y el bloqueo propios de Studio", () => {
  const { Autoguardado } = cargar();
  assert.equal(Autoguardado.NOMBRE_BASE, "invisible-engine-studio");
  assert.equal(Autoguardado.NOMBRE_BLOQUEO, "invisible-engine-studio-borrador");
  assert.equal(Autoguardado.NOMBRE_ALMACEN, "borradores");
  assert.equal(Autoguardado.CLAVE_BORRADOR, "borrador");
});

test("agrupa cambios seguidos y guarda el último borrador tras un segundo", async () => {
  const { Autoguardado } = cargar();
  const almacen = almacenFalso();
  const { controlador, estados, temporizadores } = controlar(Autoguardado, almacen);
  await controlador.iniciar();
  assert.equal(controlador.debeAvisarAlCerrar(), false);

  const p = proyecto("Borrador");
  controlador.cambio(p);
  assert.equal(controlador.debeAvisarAlCerrar(), true);
  temporizadores.avanzar(400);
  p.title = "Borrador actualizado";
  controlador.cambio(p);
  assert.equal(almacen.estado.escrituras.length, 0);

  temporizadores.avanzar(600);
  await asentar();
  assert.equal(almacen.estado.escrituras.length, 0);

  temporizadores.avanzar(400);
  await asentar();
  assert.equal(almacen.estado.escrituras.length, 1);
  assert.equal(JSON.parse(almacen.estado.texto).title, "Borrador actualizado");
  assert.equal(controlador.debeAvisarAlCerrar(), false);
  assert.equal(estados.at(-1).clave, "guardado");
  assert.equal(estados.at(-1).aviso, false);
});

test("restaura un borrador válido y no lo marca como pendiente en el dispositivo", async () => {
  const { Autoguardado, Proyecto } = cargar();
  const guardado = proyecto("Recuperado");
  const almacen = almacenFalso(Proyecto.serializar(guardado));
  const { controlador, estados, restaurados, temporizadores } = controlar(Autoguardado, almacen);
  await controlador.iniciar();
  assert.equal(restaurados.length, 1);
  assert.equal(JSON.parse(JSON.stringify(restaurados[0])).title, "Recuperado");
  assert.equal(estados.length, 1);
  assert.equal(estados[0].clave, "restaurado");
  assert.match(estados[0].mensaje, /Borrador restaurado/);
  assert.equal(estados[0].aviso, false);
  assert.equal(controlador.debeAvisarAlCerrar(), false);

  temporizadores.avanzar(5000);
  await asentar();
  assert.equal(almacen.estado.escrituras.length, 0);
});

test("un borrador guardado dañado avisa, no restaura y no se borra", async () => {
  const { Autoguardado } = cargar();
  const almacen = almacenFalso("{borrador roto");
  const { controlador, estados, restaurados, temporizadores } = controlar(Autoguardado, almacen);
  await controlador.iniciar();
  assert.equal(restaurados.length, 0);
  assert.equal(estados.length, 1);
  assert.equal(estados[0].clave, "dañado");
  assert.equal(estados[0].aviso, true);
  assert.match(estados[0].mensaje, /dañado/);
  assert.equal(almacen.estado.texto, "{borrador roto");
  assert.equal(almacen.estado.apartado, "{borrador roto", "queda una copia antes de permitir guardar");

  temporizadores.avanzar(5000);
  await asentar();
  assert.equal(almacen.estado.texto, "{borrador roto");
  assert.equal(almacen.estado.escrituras.length, 0);

  controlador.cambio(proyecto("Después del daño"));
  temporizadores.avanzar(1000);
  await asentar();
  assert.equal(JSON.parse(almacen.estado.texto).title, "Después del daño");
});

test("si no puede apartar el borrador dañado, no lo sobrescribe", async () => {
  const { Autoguardado } = cargar();
  const almacen = almacenFalso("{borrador roto");
  almacen.estado.fallarApartado = true;
  const { controlador, estados, temporizadores } = controlar(Autoguardado, almacen);
  await controlador.iniciar();
  assert.deepEqual(estados.map(estado => estado.clave), ["dañadoSinCopia"]);
  controlador.cambio(proyecto("Nuevo"));
  temporizadores.avanzar(3000);
  await asentar();
  assert.equal(almacen.estado.texto, "{borrador roto");
  assert.equal(controlador.debeAvisarAlCerrar(), true);
});

test("no guarda nada hasta terminar la copia del borrador dañado", async () => {
  const { Autoguardado } = cargar();
  const almacen = almacenFalso("{borrador roto");
  let soltar;
  almacen.apartar = () => new Promise(resolve => { soltar = resolve; });
  const { controlador, temporizadores } = controlar(Autoguardado, almacen);
  const iniciando = controlador.iniciar();
  await asentar();
  controlador.cambio(proyecto("Nuevo"));
  temporizadores.avanzar(3000);
  await asentar();
  assert.equal(almacen.estado.texto, "{borrador roto");
  soltar();
  await iniciando;
  await asentar();
  assert.equal(JSON.parse(almacen.estado.texto).title, "Nuevo");
});

// Almacén cuyas escrituras terminan cuando lo decide la prueba.
function almacenLento() {
  const escrituras = [];
  return {
    escrituras,
    leer: async () => null,
    escribir: texto => new Promise((resolver, rechazar) => escrituras.push({ texto, resolver, rechazar }))
  };
}

test("mientras se sustituye el borrador hay algo que perder al cerrar", async () => {
  const { Autoguardado } = cargar();
  const almacen = almacenLento();
  const { controlador } = controlar(Autoguardado, almacen);
  await controlador.iniciar();
  assert.equal(controlador.sustituyendo(), false);
  controlador.reemplazar(proyecto("Nuevo"));
  assert.equal(controlador.sustituyendo(), true);
  almacen.escrituras[0].resolver();
  await asentar();
  assert.equal(controlador.sustituyendo(), false);

  controlador.reemplazar(proyecto("Otro"));
  almacen.escrituras[1].rechazar(new Error("sin espacio"));
  await asentar();
  assert.equal(controlador.sustituyendo(), false);

  const sinAlmacen = controlar(Autoguardado, null);
  await sinAlmacen.controlador.iniciar();
  sinAlmacen.controlador.reemplazar(proyecto());
  assert.equal(sinAlmacen.controlador.sustituyendo(), false);
});

test("si falla un guardado con otro en espera, intenta el nuevo una sola vez", async () => {
  const { Autoguardado } = cargar();
  const almacen = almacenLento();
  const { controlador, estados, temporizadores } = controlar(Autoguardado, almacen);
  await controlador.iniciar();
  controlador.cambio(proyecto("Muy grande"));
  temporizadores.avanzar(1000);
  controlador.reemplazar(proyecto("Vacío"));
  almacen.escrituras[0].rechazar(new Error("sin espacio"));
  await asentar();
  assert.equal(almacen.escrituras.length, 2);
  assert.equal(JSON.parse(almacen.escrituras[1].texto).title, "Vacío");
  assert.deepEqual(estados, []);
  almacen.escrituras[1].rechazar(new Error("sin espacio"));
  await asentar();
  assert.equal(almacen.escrituras.length, 2);
  assert.deepEqual(estados.map(estado => estado.clave), ["error"]);
});

test("reemplazar sustituye el borrador de inmediato y descarta cambios pendientes", async () => {
  const { Autoguardado } = cargar();
  const almacen = almacenFalso();
  const { controlador, temporizadores } = controlar(Autoguardado, almacen);
  await controlador.iniciar();
  controlador.cambio(proyecto("Viejo"));
  controlador.reemplazar(proyecto("Nuevo"));
  await asentar();
  assert.equal(almacen.estado.escrituras.length, 1);
  assert.equal(JSON.parse(almacen.estado.texto).title, "Nuevo");
  assert.equal(controlador.debeAvisarAlCerrar(), false);

  temporizadores.avanzar(3000);
  await asentar();
  assert.equal(almacen.estado.escrituras.length, 1);
  assert.equal(JSON.parse(almacen.estado.texto).title, "Nuevo");
});

test("sin almacén avisa una vez y Studio sigue funcionando", async () => {
  const { Autoguardado } = cargar();
  const { controlador, estados, temporizadores } = controlar(Autoguardado, null);
  await controlador.iniciar();
  assert.equal(estados.length, 1);
  assert.equal(estados[0].clave, "noDisponible");
  assert.match(estados[0].mensaje, /No se puede guardar automáticamente/);
  assert.equal(estados[0].aviso, true);
  assert.equal(controlador.debeAvisarAlCerrar(), false);

  const p = proyecto();
  controlador.cambio(p);
  controlador.cambio(p);
  temporizadores.avanzar(5000);
  await asentar();
  assert.equal(estados.length, 1);
  assert.equal(controlador.debeAvisarAlCerrar(), true);
});

test("un fallo de IndexedDB avisa una vez y el siguiente cambio vuelve a intentarlo", async () => {
  const { Autoguardado } = cargar();
  const lectura = almacenFalso();
  lectura.estado.fallarLectura = true;
  const uno = controlar(Autoguardado, lectura);
  await uno.controlador.iniciar();
  assert.equal(uno.estados.length, 1);
  assert.equal(uno.estados[0].clave, "noDisponible");
  assert.equal(uno.controlador.debeAvisarAlCerrar(), false);

  const escritura = almacenFalso();
  escritura.estado.fallarEscritura = true;
  const dos = controlar(Autoguardado, escritura);
  await dos.controlador.iniciar();
  dos.controlador.cambio(proyecto());
  dos.temporizadores.avanzar(1000);
  await asentar();
  assert.equal(dos.estados.filter(estado => estado.aviso).length, 1);
  assert.equal(dos.estados.at(-1).clave, "error");
  assert.equal(dos.controlador.debeAvisarAlCerrar(), true);

  dos.controlador.cambio(proyecto("Otro"));
  dos.temporizadores.avanzar(3000);
  await asentar();
  assert.equal(escritura.estado.escrituras.length, 2);
  assert.equal(dos.estados.filter(estado => estado.aviso).length, 1);

  escritura.estado.fallarEscritura = false;
  dos.controlador.cambio(proyecto("Con espacio"));
  dos.temporizadores.avanzar(1000);
  await asentar();
  assert.equal(JSON.parse(escritura.estado.texto).title, "Con espacio");
  assert.equal(dos.estados.at(-1).clave, "guardado");
  assert.equal(dos.controlador.debeAvisarAlCerrar(), false);
});

test("una edición durante la restauración no se pierde ni sobrescribe el borrador guardado", async () => {
  const { Autoguardado, Proyecto } = cargar();
  const almacen = almacenFalso();
  let soltarLectura;
  almacen.leer = () =>
    new Promise(resolve => {
      soltarLectura = () => resolve(Proyecto.serializar(proyecto("Guardado")));
    });
  const { controlador, estados, restaurados, temporizadores } = controlar(Autoguardado, almacen);
  const iniciando = controlador.iniciar();
  await asentar();

  const editado = proyecto("Editado");
  controlador.cambio(editado);
  soltarLectura();
  await iniciando;
  await asentar();

  assert.equal(restaurados.length, 0);
  assert.deepEqual(estados.map(estado => estado.clave), ["noDisponible"]);
  assert.equal(controlador.debeAvisarAlCerrar(), true);

  controlador.cambio(editado);
  temporizadores.avanzar(3000);
  await asentar();
  assert.equal(almacen.estado.escrituras.length, 0);
});

test("un guardado que termina tarde no marca como guardadas las ediciones nuevas", async () => {
  const { Autoguardado } = cargar();
  const pendientes = [];
  const almacen = {
    async leer() {
      return null;
    },
    escribir(texto) {
      return new Promise(resolve => {
        pendientes.push({ texto, resolver: resolve });
      });
    }
  };
  const { controlador, estados, temporizadores } = controlar(Autoguardado, almacen);
  await controlador.iniciar();
  const p = proyecto("Primera");
  controlador.cambio(p);
  temporizadores.avanzar(1000);
  await asentar();
  assert.equal(pendientes.length, 1);
  assert.equal(JSON.parse(pendientes[0].texto).title, "Primera");

  p.title = "Segunda";
  controlador.cambio(p);
  assert.equal(controlador.debeAvisarAlCerrar(), true);

  pendientes[0].resolver();
  await asentar();
  assert.equal(estados.some(estado => estado.clave === "guardado"), false);
  assert.equal(controlador.debeAvisarAlCerrar(), true);

  temporizadores.avanzar(1000);
  await asentar();
  assert.equal(pendientes.length, 2);
  assert.equal(JSON.parse(pendientes[1].texto).title, "Segunda");
  pendientes[1].resolver();
  await asentar();
  assert.equal(estados.at(-1).clave, "guardado");
  assert.equal(controlador.debeAvisarAlCerrar(), false);
});

test("con el bloqueo ocupado avisa y no sobrescribe el borrador de la otra pestaña", async () => {
  const { Autoguardado, Proyecto } = cargar();
  const nombres = [];
  const guardado = Proyecto.serializar(proyecto("Otra pestaña"));
  const almacen = almacenFalso(guardado);
  const { controlador, estados, temporizadores } = controlar(Autoguardado, almacen, {
    bloqueos: {
      adquirir: async nombre => {
        nombres.push(nombre);
        return null;
      }
    }
  });
  await controlador.iniciar();
  assert.deepEqual(nombres, ["invisible-engine-studio-borrador"]);
  assert.equal(estados.length, 1);
  assert.equal(estados[0].clave, "bloqueado");
  assert.equal(estados[0].aviso, true);
  assert.match(estados[0].mensaje, /Otra pestaña/);

  controlador.cambio(proyecto("Mía"));
  temporizadores.avanzar(3000);
  await asentar();
  assert.equal(almacen.estado.escrituras.length, 0);
  assert.equal(almacen.estado.texto, guardado);
  assert.equal(controlador.debeAvisarAlCerrar(), true);
});

test("sin un bloqueo fiable entre pestañas no guarda y avisa", async () => {
  const { Autoguardado, Proyecto } = cargar();
  const casos = {
    "sin Web Locks": undefined,
    "bloqueo fallido": { adquirir: async () => { throw new Error("fallo de bloqueo"); } }
  };
  for (const [caso, bloqueos] of Object.entries(casos)) {
    const guardado = Proyecto.serializar(proyecto("Otra pestaña"));
    const almacen = almacenFalso(guardado);
    const { controlador, estados, temporizadores } = controlar(Autoguardado, almacen, { bloqueos });
    await controlador.iniciar();
    assert.deepEqual(estados.map(estado => estado.clave), ["noDisponible"], caso);
    controlador.cambio(proyecto("Mía"));
    temporizadores.avanzar(3000);
    await asentar();
    assert.equal(almacen.estado.texto, guardado, caso);
    assert.equal(controlador.debeAvisarAlCerrar(), true, caso);
  }
});
