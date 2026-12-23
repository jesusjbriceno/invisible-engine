import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext, runInNewContext } from "node:vm";

const leerFuente = ruta => readFileSync(new URL(ruta, import.meta.url), "utf8");
const fuenteProyecto = leerFuente("../visor/studio/proyecto.js");
const ProyectoStudio = runInNewContext(fuenteProyecto + "\nProyectoStudio");

const imagen = {
  jpeg: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
  png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
  webp: "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=",
  avif: "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWY="
};

function borradorCompleto() {
  const images = { 0: imagen.jpeg, 1: imagen.png, 2: imagen.webp, 3: imagen.avif };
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

function normalizar(valor) {
  return JSON.parse(JSON.stringify(valor));
}

function capturar(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  assert.fail("debe lanzar un error");
}

function cargarStudio() {
  const html = leerFuente("../visor/studio/index.html");
  const etiquetas = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const srcs = etiquetas
    .filter(match => /\bsrc\s*=/.test(match[1]))
    .map(match => match[1].match(/\bsrc\s*=\s*"([^"]+)"/i)?.[1]);
  const inline = etiquetas
    .filter(match => !/\bsrc\s*=/.test(match[1]))
    .map(match => match[2])
    .join("\n");

  const elementos = new Map();
  function elemento(id) {
    const clases = new Set();
    const el = {
      id, textContent: "", value: "", disabled: false, hidden: false, open: false,
      src: "", alt: "", title: "", innerHTML: "", style: {}, dataset: {}, files: [],
      children: [],
      classList: {
        add(...nombres) { nombres.forEach(nombre => clases.add(nombre)); },
        remove(...nombres) { nombres.forEach(nombre => clases.delete(nombre)); },
        toggle(nombre, fuerza) {
          const activo = fuerza === undefined ? !clases.has(nombre) : Boolean(fuerza);
          if (activo) clases.add(nombre); else clases.delete(nombre);
          return activo;
        },
        contains(nombre) { return clases.has(nombre); }
      },
      replaceChildren(...hijos) { this.children = [...hijos]; },
      append(...hijos) { this.children.push(...hijos); },
      appendChild(hijo) { this.children.push(hijo); return hijo; },
      querySelectorAll() { return []; },
      addEventListener() {},
      setAttribute() {},
      scrollIntoView() {},
      showModal() { this.open = true; },
      close() { this.open = false; },
      click() { this.clicked = true; }
    };
    return el;
  }
  const documento = {
    body: elemento("body"),
    documentElement: elemento("html"),
    createTreeWalker() { return { nextNode() { return null; } }; },
    getElementById(id) {
      if (!elementos.has(id)) elementos.set(id, elemento(id));
      return elementos.get(id);
    },
    createElement(etiqueta) { return elemento(etiqueta); },
    querySelector() { return elemento("consulta"); },
    querySelectorAll() { return []; },
    addEventListener() {}
  };
  const confirmaciones = [];
  const respuestas = [];
  const descargas = [];
  function URLStub(url, base) { return new URL(url, base); }
  URLStub.createObjectURL = blob => { descargas.push(blob.partes.join("")); return "blob:studio"; };
  URLStub.revokeObjectURL = () => {};
  const contexto = {
    document: documento,
    URLSearchParams,
    NodeFilter: { SHOW_TEXT: 4 },
    location: { search: "", hostname: "localhost" },
    navigator: { language: "es-ES" },
    console,
    setTimeout() { return 0; },
    clearTimeout() {},
    URL: URLStub,
    Blob: class Blob {
      constructor(partes, opciones = {}) {
        this.partes = partes;
        this.type = opciones.type ?? "";
      }
    },
    Image: class Image {
      constructor() { this.naturalWidth = 1200; this.naturalHeight = 800; }
      decode() { return Promise.resolve(); }
    },
    FileReader: class FileReader {},
    confirm(mensaje) {
      confirmaciones.push(mensaje);
      return respuestas.shift() ?? false;
    },
    matchMedia() { return { matches: true }; }
  };
  contexto.window = contexto;
  const vm = createContext(contexto);
  for (const src of srcs) runInContext(leerFuente("../visor/studio/" + src), vm);
  runInContext(inline, vm);
  return {
    vm,
    srcs,
    elementos,
    confirmaciones,
    respuestas,
    descargas,
    evaluar(codigo) { return runInContext(codigo, vm); }
  };
}

test("El proyecto inicial es un borrador válido de Studio 0.1 sin estado compartido", () => {
  const primero = ProyectoStudio.inicial();
  const segundo = ProyectoStudio.inicial();
  assert.deepEqual(normalizar(primero), {
    format: "invisible-studio/0.1",
    title: "Mi primer mapa",
    start: { id: 1, d: 0 },
    nodes: [{ id: 1, name: "Entrada", x: 0, y: 0, images: {} }],
    links: []
  });
  assert.equal(ProyectoStudio.validar(primero), true);
  primero.nodes[0].name = "Cambio";
  primero.start.d = 2;
  assert.equal(segundo.nodes[0].name, "Entrada");
  assert.equal(segundo.start.d, 0);
});

test("La validación acepta borradores completos e incompletos de Studio", () => {
  assert.equal(ProyectoStudio.validar(borradorCompleto()), true);

  const vacio = ProyectoStudio.inicial();
  vacio.title = "";
  vacio.nodes[0].name = "";
  vacio.links = [];
  assert.equal(ProyectoStudio.validar(vacio), true, "un borrador incompleto sin fotos es editable");

  const parcial = ProyectoStudio.inicial();
  parcial.vistasParciales = true;
  parcial.nodes[0].images = { 1: imagen.png };
  parcial.nodes.push({ id: 2, name: "Aislada", x: -1, y: 2, images: {} });
  parcial.start = { id: 1, d: 0 };
  parcial.links = [];
  assert.equal(ProyectoStudio.validar(parcial), true, "admite vistas parciales y posiciones aisladas");

  const falso = borradorCompleto();
  falso.vistasParciales = false;
  delete falso.nodes[0].images[2];
  assert.equal(ProyectoStudio.validar(falso), true, "guardar un borrador no exige la revisión de exportación");
});

const casosInvalidos = [
  ["contenido no objeto", () => null, /objeto JSON/],
  ["array como proyecto", () => [], /objeto JSON/],
  ["vistasParciales no booleano", () => { const p = borradorCompleto(); p.vistasParciales = "si"; return p; }, /vistasParciales/],
  ["formato ausente", () => { const p = borradorCompleto(); delete p.format; return p; }, /formato/],
  ["versión de borrador desconocida", () => { const p = borradorCompleto(); p.format = "invisible-studio/0.2"; return p; }, /invisible-studio\/0\.1/],
  ["título no textual", () => { const p = borradorCompleto(); p.title = 3; return p; }, /título/],
  ["posiciones ausentes", () => { const p = borradorCompleto(); delete p.nodes; return p; }, /posiciones/],
  ["posiciones no lista", () => { const p = borradorCompleto(); p.nodes = {}; return p; }, /posiciones/],
  ["proyecto sin posiciones", () => { const p = borradorCompleto(); p.nodes = []; p.links = []; return p; }, /al menos una posición/],
  ["caminos no lista", () => { const p = borradorCompleto(); p.links = {}; return p; }, /caminos/],
  ["posición nula", () => { const p = borradorCompleto(); p.nodes[0] = null; return p; }, /posición.*objeto/],
  ["identificador repetido", () => { const p = borradorCompleto(); p.nodes[1].id = 5; return p; }, /identificadores.*únicos/],
  ["identificador no positivo", () => { const p = borradorCompleto(); p.nodes[0].id = 0; p.start.id = 0; return p; }, /identificadores/],
  ["identificador no entero", () => { const p = borradorCompleto(); p.nodes[0].id = 5.5; p.start.id = 5.5; return p; }, /identificadores/],
  ["coordenadas no enteras", () => { const p = borradorCompleto(); p.nodes[0].x = 1.5; return p; }, /coordenadas/],
  ["casilla repetida", () => { const p = borradorCompleto(); p.nodes[1].x = 1; p.nodes[1].y = 0; return p; }, /misma casilla/],
  ["nombre no textual", () => { const p = borradorCompleto(); p.nodes[0].name = 7; return p; }, /nombre de texto/],
  ["imágenes nulas", () => { const p = borradorCompleto(); p.nodes[0].images = null; return p; }, /imágenes.*objeto/],
  ["imágenes como lista", () => { const p = borradorCompleto(); p.nodes[0].images = []; return p; }, /imágenes.*objeto/],
  ["clave de vista no válida", () => { const p = borradorCompleto(); p.nodes[0].images[4] = imagen.png; return p; }, /claves 0, 1, 2 y 3/],
  ["imagen sin data URL válida", () => { const p = borradorCompleto(); p.nodes[0].images[0] = "foto.jpg"; return p; }, /imágenes JPG, PNG, WebP o AVIF/],
  ["imagen SVG fuera del borrador", () => { const p = borradorCompleto(); p.nodes[0].images[0] = "data:image/svg+xml;base64,PHN2Zz4="; return p; }, /JPG, PNG, WebP o AVIF/],
  ["inicio ausente", () => { const p = borradorCompleto(); delete p.start; return p; }, /inicio/],
  ["inicio nulo", () => { const p = borradorCompleto(); p.start = null; return p; }, /inicio/],
  ["inicio con posición inexistente", () => { const p = borradorCompleto(); p.start.id = 99; return p; }, /inicio/],
  ["inicio con rumbo inválido", () => { const p = borradorCompleto(); p.start.d = 4; return p; }, /inicio/],
  ["camino con longitud incorrecta", () => { const p = borradorCompleto(); p.links = [[5, 2, 1]]; return p; }, /camino/],
  ["camino no lista", () => { const p = borradorCompleto(); p.links = [{ 0: 5, 1: 2 }]; return p; }, /camino/],
  ["camino a posición inexistente", () => { const p = borradorCompleto(); p.links = [[5, 99]]; return p; }, /camino/],
  ["camino no vecino", () => { const p = borradorCompleto(); p.links = [[5, 2]]; p.nodes[1].x = 3; return p; }, /camino/]
];

for (const [nombre, crear, motivo] of casosInvalidos) {
  test("Rechaza borrador mal formado sin excepciones nativas: " + nombre, () => {
    const valor = crear();
    assert.equal(ProyectoStudio.validar(valor), false);
    const error = capturar(() => ProyectoStudio.leer(JSON.stringify(valor)));
    assert.equal(error.name, "Error");
    assert.match(error.message, /borrador válido de Studio 0\.1/);
    assert.match(error.message, motivo);
    assert.match(error.message, /exporta|exportarlo|Corrige el archivo/);
  });
}

test("Leer explica con acciones si el archivo es un escenario v1 o un borrador", () => {
  const v1 = {
    version: 1,
    titulo: "Sala",
    inicio: { nodo: "a", rumbo: 0 },
    nodos: { a: { nombre: "A", xy: [0, 0], salidas: {}, vistas: { 0: "vistas/a-0.svg" } } }
  };
  const error = capturar(() => ProyectoStudio.leer(JSON.stringify(v1)));
  assert.equal(error.name, "Error");
  assert.match(error.message, /escenario v1/i);
  assert.match(error.message, /visor/i);
  assert.match(error.message, /borrador de Studio/i);

  const sinVersion = { titulo: "Sala", inicio: { nodo: "a", rumbo: 0 }, nodos: {} };
  assert.match(capturar(() => ProyectoStudio.leer(JSON.stringify(sinVersion))).message, /escenario v1/i);
});

test("Leer explica cómo corregir JSON inválido y objetos que no son borradores", () => {
  const sintaxis = capturar(() => ProyectoStudio.leer("{no es json"));
  assert.equal(sintaxis.name, "Error");
  assert.match(sintaxis.message, /JSON válido/);
  assert.match(sintaxis.message, /borrador de Studio/);

  const primitivo = capturar(() => ProyectoStudio.leer('"texto"'));
  assert.match(primitivo.message, /objeto JSON/);
  assert.match(primitivo.message, /borrador válido de Studio 0\.1/);
});

test("Guardar y reabrir conserva todos los datos y extensiones del borrador", () => {
  const original = borradorCompleto();
  original.vistasParciales = true;
  delete original.nodes[0].images[2];
  original.extension = { versionFutura: 2, nota: "conservar" };
  original.nodes[0].nota = "campo adicional";
  const texto = ProyectoStudio.serializar(original);
  assert.equal(texto, JSON.stringify(original));
  const leido = ProyectoStudio.leer(texto);
  assert.equal(ProyectoStudio.serializar(leido), texto);
  assert.deepEqual(normalizar(leido), original);
});

test("Studio carga idioma.js y proyecto.js antes del resto de scripts clásicos", () => {
  const studio = cargarStudio();
  assert.deepEqual(studio.srcs, ["idioma.js", "proyecto.js", "motor.js", "exportar.js", "edicion.js", "autoguardado.js"]);
});

test("Abrir un fichero mal formado no reemplaza el proyecto activo ni pierde cambios sin guardar", async () => {
  const studio = cargarStudio();
  assert.equal(studio.evaluar("project.title"), "Mi primer mapa");
  assert.equal(studio.evaluar("dirty"), false);

  const title = studio.elementos.get("title");
  title.value = "Mapa en curso";
  title.onchange();
  const activo = studio.evaluar("JSON.stringify(project)");
  assert.equal(studio.evaluar("dirty"), true);

  const entrada = studio.elementos.get("json");
  for (const contenido of [
    "{roto",
    JSON.stringify({ format: "invisible-studio/0.1", title: "Sin nodos", start: { id: 1, d: 0 }, nodes: [], links: [] }),
    JSON.stringify({ version: 1, titulo: "Escenario", inicio: { nodo: "a", rumbo: 0 }, nodos: {} })
  ]) {
    entrada.files = [{ text: async () => contenido }];
    await entrada.onchange();
    assert.equal(studio.evaluar("JSON.stringify(project)"), activo);
    assert.equal(studio.evaluar("dirty"), true);
    assert.equal(studio.elementos.get("status").textContent.length > 0, true);
    assert.match(studio.elementos.get("status").textContent, /borrador.*Studio|escenario v1/i);
    assert.equal(studio.confirmaciones.length, 0);
  }
});

test("Abrir un borrador válido respeta el diálogo de descartar cambios y reinicia el estado", async () => {
  const studio = cargarStudio();
  const title = studio.elementos.get("title");
  title.value = "Mapa en curso";
  title.onchange();

  const nuevo = ProyectoStudio.inicial();
  nuevo.title = "Borrador recuperado";
  nuevo.extension = { conservar: true };
  const entrada = studio.elementos.get("json");
  entrada.files = [{ text: async () => JSON.stringify(nuevo) }];

  studio.respuestas.push(false);
  await entrada.onchange();
  assert.equal(studio.evaluar("project.title"), "Mapa en curso");
  assert.equal(studio.evaluar("dirty"), true);
  assert.equal(studio.evaluar("historyStack.length"), 1);
  assert.equal(studio.confirmaciones.length, 1);
  assert.match(studio.confirmaciones[0], /Descartar los cambios sin guardar/);

  studio.respuestas.push(true);
  await entrada.onchange();
  assert.equal(studio.evaluar("project.title"), "Borrador recuperado");
  assert.equal(studio.evaluar("dirty"), false);
  assert.equal(studio.evaluar("historyStack.length"), 0);
  assert.equal(studio.evaluar("id"), nuevo.start.id);
  assert.equal(studio.evaluar("d"), nuevo.start.d);
  assert.equal(studio.elementos.get("title").value, "Borrador recuperado");
});

test("Guardar desde Studio descarga el borrador completo y marca el estado limpio", async () => {
  const studio = cargarStudio();
  const original = borradorCompleto();
  original.vistasParciales = true;
  original.extension = { conservar: ["a", "b"] };
  original.nodes[0].nota = "extra";
  const entrada = studio.elementos.get("json");
  entrada.files = [{ text: async () => JSON.stringify(original) }];
  await entrada.onchange();

  studio.elementos.get("save").onclick();
  assert.equal(studio.descargas.length, 1);
  assert.deepEqual(JSON.parse(studio.descargas[0]), original);
  assert.equal(studio.evaluar("dirty"), false);
  assert.match(studio.elementos.get("status").textContent, /Descarga solicitada/);

  studio.elementos.get("reset").onclick();
  assert.equal(studio.evaluar("project.title"), "Mi primer mapa");
});

test("Studio alterna caminos y deshace desde los módulos extraídos", async () => {
  const studio = cargarStudio();
  const original = borradorCompleto();
  const entrada = studio.elementos.get("json");
  entrada.files = [{ text: async () => JSON.stringify(original) }];
  await entrada.onchange();
  assert.equal(studio.evaluar("id"), 5);
  assert.equal(studio.evaluar("d"), 3);

  studio.evaluar("move('ArrowUp')");
  assert.equal(studio.evaluar("id"), 2);
  assert.equal(studio.evaluar("d"), 3);
  studio.evaluar("move('ArrowDown')");
  assert.equal(studio.evaluar("id"), 5);

  studio.evaluar("choose(3)");
  studio.elementos.get("edge").onclick();
  assert.deepEqual(JSON.parse(studio.evaluar("JSON.stringify(project.links)")), []);
  assert.equal(studio.evaluar("dirty"), true);
  assert.equal(studio.evaluar("historyStack.length"), 1);
  studio.elementos.get("undo").onclick();
  assert.deepEqual(JSON.parse(studio.evaluar("JSON.stringify(project.links)")), [[5, 2]]);
  assert.equal(studio.evaluar("dirty"), true);
});

test("Studio exporta con el motor canónico conservando cartelas e intermedias sin mutar el borrador", async () => {
  const studio = cargarStudio();
  const original = borradorCompleto();
  original.vistasParciales = true;
  original.extension = { conservar: true };
  original.nodes[0].intermedias = { 45: imagen.webp };
  original.cartelas = [{ vista: { nodo: "p5", rumbo: 270 }, rect: [0, 0, 1, 1], titulo: "Cartela", texto: "" }];
  const entrada = studio.elementos.get("json");
  entrada.files = [{ text: async () => JSON.stringify(original) }];
  await entrada.onchange();
  const antes = studio.evaluar("JSON.stringify(project)");
  await studio.elementos.get("exportar").onclick();
  assert.equal(studio.evaluar("JSON.stringify(project)"), antes);
  assert.equal(studio.descargas.length, 1);
  const exportado = JSON.parse(studio.descargas[0]);
  assert.equal(exportado.version, 1);
  assert.equal(exportado.vistasParciales, true);
  assert.deepEqual(exportado.cartelas, original.cartelas);
  assert.deepEqual(exportado.nodos.p5.intermedias, original.nodes[0].intermedias);
  assert.deepEqual(exportado.nodos.p5.vistas, { 0: imagen.jpeg, 90: imagen.png, 180: imagen.webp, 270: imagen.avif });
  assert.match(studio.elementos.get("status").textContent, /Exportación solicitada/);
});

test("Studio no descarga escenarios con cartelas inválidas y muestra el error del motor", async () => {
  const studio = cargarStudio();
  const original = borradorCompleto();
  original.cartelas = [{ vista: { nodo: "p5", rumbo: 270 }, rect: [0, 0, 0, 1], titulo: "Mala", texto: "" }];
  const entrada = studio.elementos.get("json");
  entrada.files = [{ text: async () => JSON.stringify(original) }];
  await entrada.onchange();
  await studio.elementos.get("exportar").onclick();
  assert.equal(studio.descargas.length, 0);
  assert.match(studio.elementos.get("status").textContent, /Cartela inválida: campo rect/);
});

test("Studio exporta una intermedia relativa bajo file:/// sin convertirla en ruta absoluta", async () => {
  const studio = cargarStudio();
  const original = borradorCompleto();
  original.nodes[0].intermedias = { 45: "vistas/intermedia.jpg" };
  const entrada = studio.elementos.get("json");
  entrada.files = [{ text: async () => JSON.stringify(original) }];
  await entrada.onchange();
  studio.evaluar("globalThis.location = { href: 'file:///tmp/visor/studio/index.html' }");
  await studio.elementos.get("exportar").onclick();
  assert.equal(studio.descargas.length, 1);
  const exportado = JSON.parse(studio.descargas[0]);
  assert.equal(exportado.nodos.p5.intermedias[45], "vistas/intermedia.jpg");

  const invalido = borradorCompleto();
  invalido.nodes[0].intermedias = { 45: "https://externo.example/intermedia.jpg" };
  entrada.files = [{ text: async () => JSON.stringify(invalido) }];
  await entrada.onchange();
  await studio.elementos.get("exportar").onclick();
  assert.equal(studio.descargas.length, 1);
  assert.match(studio.elementos.get("status").textContent, /URL no permitida en intermedias: p5\/45/);
});

test("Studio elimina las cartelas de la posición borrada y deshacer las recupera", async () => {
  const studio = cargarStudio();
  const original = borradorCompleto();
  original.cartelas = [
    { vista: { nodo: "p2", rumbo: 270 }, rect: [0, 0, 1, 1], titulo: "Fin", texto: "" },
    { vista: { nodo: "p5", rumbo: 270 }, rect: [0, 0, 1, 1], titulo: "Inicio", texto: "" }
  ];
  const entrada = studio.elementos.get("json");
  entrada.files = [{ text: async () => JSON.stringify(original) }];
  await entrada.onchange();
  studio.evaluar("move('ArrowUp')");
  assert.equal(studio.evaluar("id"), 2);
  studio.respuestas.push(true);
  studio.elementos.get("remove").onclick();
  assert.equal(studio.evaluar("id"), 5);
  assert.deepEqual(
    JSON.parse(studio.evaluar("JSON.stringify(project.cartelas.map(c => c.titulo))")),
    ["Inicio"]
  );
  assert.deepEqual(JSON.parse(studio.evaluar("JSON.stringify(project.links)")), []);
  studio.elementos.get("undo").onclick();
  assert.deepEqual(
    JSON.parse(studio.evaluar("JSON.stringify(project.cartelas.map(c => c.titulo))")),
    ["Fin", "Inicio"]
  );
  assert.deepEqual(JSON.parse(studio.evaluar("JSON.stringify(project.links)")), [[5, 2]]);
  assert.deepEqual(JSON.parse(studio.evaluar("JSON.stringify(project.nodes.map(n => n.id))")), [5, 2]);
});
