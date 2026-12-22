import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const leer = ruta => readFileSync(new URL(ruta, import.meta.url), "utf8");

function cargarModulos() {
  const contexto = createContext({ console });
  for (const archivo of [
    "../visor/studio/proyecto.js",
    "../visor/studio/motor.js",
    "../visor/studio/exportar.js",
    "../visor/studio/edicion.js"
  ]) {
    runInContext(leer(archivo), contexto);
  }
  return {
    contexto,
    evaluar(codigo) { return runInContext(codigo, contexto); },
    con(locales, codigo) {
      Object.assign(contexto, locales);
      return runInContext(codigo, contexto);
    }
  };
}

function proyecto() {
  const images = { 0: "n.jpg", 1: "e.jpg", 2: "s.jpg", 3: "o.jpg" };
  return {
    format: "invisible-studio/0.1",
    title: "Prueba",
    start: { id: 5, d: 3 },
    nodes: [
      { id: 5, name: "Inicio", x: 1, y: 0, images: { ...images } },
      { id: 2, name: "Fin", x: 0, y: 0, images: { ...images } }
    ],
    links: [[5, 2]]
  };
}

function congelar(valor) {
  if (valor && typeof valor === "object") {
    for (const hijo of Object.values(valor)) congelar(hijo);
    Object.freeze(valor);
  }
  return valor;
}

test("EdicionStudio reutiliza las utilidades de vecindad y caminos del borrador", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  assert.equal(con({ p }, "EdicionStudio.vecino(p, 5, 3).id"), 2);
  assert.equal(con({ p }, "EdicionStudio.vecino(p, 5, 0)"), undefined);
  assert.equal(con({ p }, "EdicionStudio.conectado(p, 5, 2)"), true);
  assert.equal(con({ p }, "EdicionStudio.conectado(p, 2, 5)"), true);
  p.links = [];
  assert.equal(con({ p }, "EdicionStudio.alternarCamino(p, 5, 2)"), true);
  assert.deepEqual(JSON.parse(JSON.stringify(p.links)), [[5, 2]]);
  assert.equal(con({ p }, "EdicionStudio.conectado(p, 5, 2)"), true);
  assert.equal(con({ p }, "EdicionStudio.alternarCamino(p, 2, 5)"), false);
  assert.deepEqual(JSON.parse(JSON.stringify(p.links)), []);
});

test("EdicionStudio registra instantáneas, limita el historial y deshace sin compartir enlaces ni imágenes", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  const historial = [];
  for (let i = 0; i < 14; i++) {
    p.title = "Mapa " + i;
    assert.equal(con({ p, historial }, "EdicionStudio.checkpoint(historial, p, 5, 3)"), true);
  }
  assert.equal(historial.length, 12);
  p.links.push([2, 5]);
  p.nodes[0].images[0] = "otra.jpg";
  const prev = con({ historial }, "EdicionStudio.deshacer(historial)");
  assert.equal(prev.proyecto.title, "Mapa 13");
  assert.deepEqual(JSON.parse(JSON.stringify(prev.proyecto.links)), [[5, 2]]);
  assert.equal(prev.proyecto.nodes[0].images[0], "n.jpg");
  assert.equal(prev.id, 5);
  assert.equal(prev.d, 3);
  assert.equal(con({ historial }, "EdicionStudio.deshacer(historial)").proyecto.title, "Mapa 12");
});

test("EdicionStudio carga un borrador reiniciando pose, historial y suciedad", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  p.start = { id: 2, d: 1 };
  const carga = con({ p }, "EdicionStudio.cargar(p)");
  assert.equal(carga.proyecto, con({ p }, "p"));
  assert.equal(carga.id, 2);
  assert.equal(carga.d, 1);
  assert.equal(carga.dirty, false);
  assert.deepEqual(JSON.parse(JSON.stringify(carga.historyStack)), []);
});

test("EdicionStudio crea posiciones vecinas, conserva vistas parciales y asigna la imagen", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  p.vistasParciales = true;
  delete p.nodes[0].images[1];
  assert.equal(con({ p }, "EdicionStudio.tipoImagenValido('image/webp')"), true);
  assert.equal(con({ p }, "EdicionStudio.tipoImagenValido('image/svg+xml')"), false);
  assert.equal(con({ p }, "EdicionStudio.avisoOrientacion(1200, 800)"), null);
  assert.match(con({ p }, "EdicionStudio.avisoOrientacion(800, 800)"), /^Foto cuadrada \(800 × 800\)\./);
  assert.match(con({ p }, "EdicionStudio.avisoOrientacion(600, 900)"), /^Foto vertical \(600 × 900\)\./);

  const resultado = con({ p }, "EdicionStudio.adjuntarImagen(p, {id: 5, d: 3}, 1, 'data:image/png;base64,AAAA')");
  assert.deepEqual(JSON.parse(JSON.stringify(resultado)), {
    id: 6,
    d: 1,
    mensaje: "Vista añadida. Guarda el proyecto para conservar los cambios."
  });
  const nuevo = p.nodes.find(n => n.id === 6);
  assert.deepEqual(JSON.parse(JSON.stringify(nuevo)), {
    id: 6,
    name: "Posición 6",
    x: 2,
    y: 0,
    images: { 1: "data:image/png;base64,AAAA" }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(p.links)), [[5, 2], [5, 6]]);
  assert.equal(p.nodes[0].images[0], "n.jpg");
  assert.equal(p.nodes[0].images[2], "s.jpg");
  assert.equal(p.nodes[0].images[3], "o.jpg");

  const sinVecina = con({ p }, "EdicionStudio.adjuntarImagen(p, {id: 5, d: 3}, null, 'data:image/jpeg;base64,BBBB')");
  assert.equal(sinVecina.id, 5);
  assert.equal(sinVecina.d, 3);
  assert.equal(p.nodes[0].images[3], "data:image/jpeg;base64,BBBB");
  assert.equal(p.nodes.length, 3);
});

test("EdicionStudio fija inicio, protege la posición inicial y elimina posición con sus caminos", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  assert.equal(con({ p }, "EdicionStudio.puedeEliminar(p, 5)"), false);
  p.nodes[0].images = {};
  p.nodes.push({ id: 9, name: "Aislada", x: 1, y: 1, images: {} });
  assert.equal(con({ p }, "EdicionStudio.puedeEliminar(p, 2)"), true);
  assert.equal(con({ p }, "EdicionStudio.eliminarPosicion(p, 5)"), null);
  const inicio = con({ p }, "EdicionStudio.eliminarPosicion(p, 2)");
  assert.deepEqual(JSON.parse(JSON.stringify(inicio)), { id: 5, d: 3 });
  assert.deepEqual(JSON.parse(JSON.stringify(p.nodes.map(n => n.id))), [5, 9]);
  assert.deepEqual(JSON.parse(JSON.stringify(p.links)), []);
  const fijado = con({ p }, "EdicionStudio.fijarInicio(p, 9, 2)");
  assert.deepEqual(JSON.parse(JSON.stringify(fijado)), { id: 9, d: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(p.start)), { id: 9, d: 2 });
});

test("EdicionStudio elimina solo las cartelas de la posición y deshacer las restaura sin reasignar ids", () => {
  const { con } = cargarModulos();
  const p = {
    format: "invisible-studio/0.1",
    title: "Prueba",
    start: { id: 1, d: 0 },
    links: [[1, 2]],
    nodes: [
      { id: 1, name: "Uno", x: 1, y: 0, images: { 0: "n.jpg" } },
      { id: 2, name: "Dos", x: 0, y: 0, images: { 0: "n.jpg" } }
    ],
    cartelas: [
      { vista: { nodo: "p2", rumbo: 0 }, rect: [0, 0, 1, 1], titulo: "De dos", texto: "" },
      { vista: { nodo: "p1", rumbo: 0 }, rect: [0, 0, 1, 1], titulo: "De uno", texto: "" },
      { vista: { nodo: "p9", rumbo: 0 }, rect: [0, 0, 1, 1], titulo: "Otra", texto: "" }
    ]
  };
  const historial = [];
  assert.equal(con({ p, historial }, "EdicionStudio.checkpoint(historial, p, 1, 0)"), true);
  const inicio = con({ p }, "EdicionStudio.eliminarPosicion(p, 2)");
  assert.deepEqual(JSON.parse(JSON.stringify(inicio)), { id: 1, d: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(p.cartelas.map(c => c.titulo))), ["De uno", "Otra"]);
  const nueva = con({ p }, "EdicionStudio.agregarPosicionVecina(p, 1, 1)");
  assert.equal(nueva.id, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(p.cartelas.map(c => c.titulo))), ["De uno", "Otra"]);
  const prev = con({ historial }, "EdicionStudio.deshacer(historial)");
  assert.deepEqual(
    JSON.parse(JSON.stringify(prev.proyecto.cartelas.map(c => c.titulo))),
    ["De dos", "De uno", "Otra"]
  );
  assert.deepEqual(JSON.parse(JSON.stringify(prev.proyecto.nodes.map(n => n.id))), [1, 2]);
  assert.deepEqual(JSON.parse(JSON.stringify(prev.proyecto.links)), [[1, 2]]);
});

test("EdicionStudio renombra título y posición con texto recortado y rechaza vacíos", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  assert.equal(con({ p }, "EdicionStudio.renombrar(p, 'title', 5, '  Nuevo mapa  ')"), true);
  assert.equal(p.title, "Nuevo mapa");
  assert.equal(con({ p }, "EdicionStudio.renombrar(p, 'name', 2, '  Llegada ')"), true);
  assert.equal(p.nodes[1].name, "Llegada");
  assert.equal(con({ p }, "EdicionStudio.renombrar(p, 'title', 5, '   ')"), false);
  assert.equal(p.title, "Nuevo mapa");
  assert.equal(con({ p }, "EdicionStudio.renombrar(p, 'name', 99, 'Nadie')"), false);
});

test("EdicionStudio navega con Motor.resolver y conserva avisos de borradores incompletos", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  const avance = con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowUp')");
  assert.deepEqual(JSON.parse(JSON.stringify(avance)), { ok: true, id: 2, d: 3 });
  const vuelta = con({ p }, "EdicionStudio.navegar(p, {id: 2, d: 3}, 'ArrowDown')");
  assert.deepEqual(JSON.parse(JSON.stringify(vuelta)), { ok: true, id: 5, d: 3 });
  const giro = con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowLeft')");
  assert.deepEqual(JSON.parse(JSON.stringify(giro)), { ok: true, id: 5, d: 2 });
  const lateral = con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 0}, 'e')");
  assert.deepEqual(JSON.parse(JSON.stringify(lateral)), { ok: false, mensaje: "Camino cerrado." });

  p.links = [];
  assert.deepEqual(
    JSON.parse(JSON.stringify(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowUp')"))),
    { ok: false, mensaje: "Camino cerrado." }
  );
  p.links = [[5, 2]];
  delete p.nodes[1].images[3];
  assert.deepEqual(
    JSON.parse(JSON.stringify(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowUp')"))),
    { ok: false, mensaje: "Falta la vista Oeste de Fin." }
  );

  delete p.nodes[0].images[2];
  assert.deepEqual(
    JSON.parse(JSON.stringify(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowLeft')"))),
    { ok: false, mensaje: "Falta la vista Sur de Inicio." }
  );

  p.vistasParciales = true;
  p.nodes[0].images = { 3: "o.jpg" };
  assert.deepEqual(
    JSON.parse(JSON.stringify(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowRight')"))),
    { ok: false, mensaje: "Esta posición tiene una sola vista." }
  );
  p.nodes[0].images = { 3: "o.jpg", 1: "e.jpg" };
  assert.deepEqual(
    JSON.parse(JSON.stringify(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowRight')"))),
    { ok: true, id: 5, d: 1 }
  );
  assert.equal(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'x')"), null);
});

test("EdicionStudio recorre borradores con enlaces repetidos y vistas incompletas sin romper el recorrido", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  p.links = [[5, 2], [2, 5]];
  delete p.nodes[0].images[2];
  assert.equal(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowUp')").ok, true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowLeft')"))),
    { ok: false, mensaje: "Falta la vista Sur de Inicio." }
  );
});

test("EdicionStudio navega con una proyección ligera sin serializar cartelas ni intermedias", () => {
  const { con } = cargarModulos();
  const p = proyecto();
  p.nodes[0].intermedias = { 45: "intermedia.jpg" };
  p.cartelas = [{ vista: { nodo: "p5", rumbo: 270 }, rect: [0, 0, 1, 1], titulo: "Cartela", texto: "" }];
  const proyeccion = con({ p }, "ExportarStudio.escenarioRecorrido(p)");
  assert.equal(Object.hasOwn(proyeccion, "cartelas"), false);
  assert.equal(Object.hasOwn(proyeccion.nodos.p5, "intermedias"), false);
  assert.equal(proyeccion.nodos.p5.vistas["270"], "o.jpg");
  const resultado = con({ p }, `(() => {
    const original = JSON.stringify;
    let serializaciones = 0;
    JSON.stringify = (...args) => { serializaciones++; return original(...args); };
    try {
      return { salida: EdicionStudio.navegar(p, { id: 5, d: 3 }, 'ArrowUp'), serializaciones };
    } finally {
      JSON.stringify = original;
    }
  })()`);
  assert.equal(resultado.serializaciones, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(resultado.salida)), { ok: true, id: 2, d: 3 });
});

test("EdicionStudio consulta Motor.resolver para decidir la navegación", () => {
  const { con } = cargarModulos();
  const llamadas = con({}, `(() => {
    const original = Motor.resolver;
    const registro = [];
    Motor.resolver = (escenario, desde, accion) => {
      registro.push({ desde, accion });
      return original(escenario, desde, accion);
    };
    return { registro, restaurar() { Motor.resolver = original; } };
  })()`);
  const p = proyecto();
  const resultado = con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowUp')");
  assert.deepEqual(JSON.parse(JSON.stringify(resultado)), { ok: true, id: 2, d: 3 });
  assert.deepEqual(JSON.parse(JSON.stringify(llamadas.registro)), [
    { desde: { nodo: "p5", rumbo: 270 }, accion: "avanzar" }
  ]);
  llamadas.restaurar();
});

test("EdicionStudio opera sobre borradores congelados sin mutarlos al consultar", () => {
  const { con } = cargarModulos();
  const p = congelar(proyecto());
  assert.equal(con({ p }, "EdicionStudio.vecino(p, 5, 3).id"), 2);
  assert.deepEqual(
    JSON.parse(JSON.stringify(con({ p }, "EdicionStudio.navegar(p, {id: 5, d: 3}, 'ArrowUp')"))),
    { ok: true, id: 2, d: 3 }
  );
});
