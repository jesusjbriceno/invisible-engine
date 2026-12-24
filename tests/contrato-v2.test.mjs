import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { LIMITE_NODOS, validarEscenarioV2 } from "../scripts/lib/contrato-v2.mjs";

const BASE = "https://example.org/escenas/instituto/escenario.json";

function completo() {
  return {
    version: 2,
    titulo: "Instituto",
    inicio: { nodo: "p0", rumbo: 0 },
    modelo: "escena.glb",
    camara: { altura: 1.6, fov: 100 },
    ambiente: { color: [0.42, 0.66, 1], intensidad: 1, exposicion: 0 },
    luces: [
      { tipo: "sol", direccion: [0, -1, 0], color: [1, 1, 1], intensidad: 3 },
      { tipo: "area", posicion: [0, 3, 0], orientacion: [0, 0, 0, 1], ancho: 1, alto: 0.5, color: [1, 1, 1], intensidad: 10 },
      { tipo: "punto", posicion: [0, 3, 0], color: [1, 1, 1], intensidad: 10 },
      { tipo: "foco", posicion: [0, 3, 0], direccion: [0, -1, 0], angulo: 0.8, penumbra: 0.2, color: [1, 1, 1], intensidad: 10 }
    ],
    nodos: {
      p0: { nombre: "Entrada", xy: [0, 0], salidas: { "0": "p1" } },
      p1: { nombre: "Pasillo", xy: [0, 1], salidas: { "180": "p0" } }
    }
  };
}

function errorExacto(fn, mensaje) {
  let capturado;
  try {
    fn();
  } catch (error) {
    capturado = error;
  }
  assert.ok(capturado, "debe lanzar un Error");
  assert.equal(capturado.constructor, Error, "no debe ser " + capturado.constructor?.name);
  assert.equal(capturado.message, mensaje);
}

test("acepta el ejemplo completo y resuelve la ruta del modelo", () => {
  const e = completo();
  assert.doesNotThrow(() => validarEscenarioV2(e, BASE));
  assert.equal(e.modelo, "https://example.org/escenas/instituto/escena.glb");
  const f = completo();
  f.modelo = "https://example.org/escenas/instituto/otro.glb";
  assert.doesNotThrow(() => validarEscenarioV2(f, BASE));
  assert.equal(f.modelo, "https://example.org/escenas/instituto/otro.glb");
});

test("acepta un modelo relativo bajo base file y rechaza versiones ajenas", () => {
  const e = completo();
  validarEscenarioV2(e, "file:///tmp/escena/escenario.json");
  assert.equal(e.modelo, "file:///tmp/escena/escena.glb");
});

const casosBase = [
  ["nulo", () => null, "Escenario inválido: debe ser un objeto"],
  ["array", () => [], "Escenario inválido: debe ser un objeto"],
  ["texto", () => "texto", "Escenario inválido: debe ser un objeto"],
  ["version ausente", () => { const e = completo(); delete e.version; return e; }, "Campo version inválido"],
  ["version 1", () => { const e = completo(); e.version = 1; return e; }, "Campo version inválido"],
  ["version 3", () => { const e = completo(); e.version = 3; return e; }, "Campo version inválido"],
  ["version texto", () => { const e = completo(); e.version = "2"; return e; }, "Campo version inválido"],
  ["titulo ausente", () => { const e = completo(); delete e.titulo; return e; }, "Campo titulo inválido"],
  ["titulo vacio", () => { const e = completo(); e.titulo = "  "; return e; }, "Campo titulo inválido"],
  ["modelo ausente", () => { const e = completo(); delete e.modelo; return e; }, "Campo modelo inválido"],
  ["modelo vacio", () => { const e = completo(); e.modelo = " "; return e; }, "Campo modelo inválido"],
  ["modelo no texto", () => { const e = completo(); e.modelo = 3; return e; }, "Campo modelo inválido"],
  ["camara ausente", () => { const e = completo(); delete e.camara; return e; }, "Campo camara inválido"],
  ["camara no objeto", () => { const e = completo(); e.camara = []; return e; }, "Campo camara inválido"],
  ["camara altura cero", () => { const e = completo(); e.camara.altura = 0; return e; }, "Campo camara.altura inválido"],
  ["camara altura NaN", () => { const e = completo(); e.camara.altura = NaN; return e; }, "Campo camara.altura inválido"],
  ["camara altura Infinity", () => { const e = completo(); e.camara.altura = Infinity; return e; }, "Campo camara.altura inválido"],
  ["camara fov cero", () => { const e = completo(); e.camara.fov = 0; return e; }, "Campo camara.fov inválido"],
  ["camara fov 180", () => { const e = completo(); e.camara.fov = 180; return e; }, "Campo camara.fov inválido"],
  ["camara fov NaN", () => { const e = completo(); e.camara.fov = NaN; return e; }, "Campo camara.fov inválido"],
  ["ambiente ausente", () => { const e = completo(); delete e.ambiente; return e; }, "Campo ambiente inválido"],
  ["ambiente no objeto", () => { const e = completo(); e.ambiente = null; return e; }, "Campo ambiente inválido"],
  ["ambiente color corto", () => { const e = completo(); e.ambiente.color = [1, 1]; return e; }, "Campo ambiente.color inválido"],
  ["ambiente color con NaN", () => { const e = completo(); e.ambiente.color = [1, NaN, 1]; return e; }, "Campo ambiente.color inválido"],
  ["ambiente color con Infinity", () => { const e = completo(); e.ambiente.color = [1, Infinity, 1]; return e; }, "Campo ambiente.color inválido"],
  ["ambiente intensidad NaN", () => { const e = completo(); e.ambiente.intensidad = NaN; return e; }, "Campo ambiente.intensidad inválido"],
  ["ambiente intensidad negativa", () => { const e = completo(); e.ambiente.intensidad = -1; return e; }, "Campo ambiente.intensidad inválido"],
  ["ambiente exposicion Infinity", () => { const e = completo(); e.ambiente.exposicion = Infinity; return e; }, "Campo ambiente.exposicion inválido"],
  ["luces ausente", () => { const e = completo(); delete e.luces; return e; }, "Campo luces inválido"],
  ["luces no array", () => { const e = completo(); e.luces = {}; return e; }, "Campo luces inválido"],
  ["luz no objeto", () => { const e = completo(); e.luces = [null]; return e; }, "Luz inválida: debe ser un objeto"],
  ["luz sin tipo", () => { const e = completo(); e.luces = [{ color: [1, 1, 1], intensidad: 1 }]; return e; }, "Tipo de luz desconocido: undefined"],
  ["tipo desconocido", () => { const e = completo(); e.luces = [{ tipo: "disco" }]; return e; }, "Tipo de luz desconocido: disco"],
  ["nodos ausente", () => { const e = completo(); delete e.nodos; return e; }, "Campo nodos inválido"],
  ["nodos array", () => { const e = completo(); e.nodos = []; return e; }, "Campo nodos inválido"],
  ["inicio ausente", () => { const e = completo(); delete e.inicio; return e; }, "Campo inicio inválido"],
  ["inicio no objeto", () => { const e = completo(); e.inicio = "p0"; return e; }, "Campo inicio inválido"],
  ["inicio nodo inexistente", () => { const e = completo(); e.inicio.nodo = "zz"; return e; }, "Campo inicio inválido"],
  ["inicio rumbo no cardinal", () => { const e = completo(); e.inicio.rumbo = 45; return e; }, "Campo inicio inválido"],
  ["nodo no objeto", () => { const e = completo(); e.nodos.p0 = null; return e; }, "Nodo inválido: p0"],
  ["nombre ausente", () => { const e = completo(); delete e.nodos.p0.nombre; return e; }, "Campo nombre inválido: p0"],
  ["xy corto", () => { const e = completo(); e.nodos.p0.xy = [0]; return e; }, "Campo xy inválido: p0"],
  ["xy con texto", () => { const e = completo(); e.nodos.p0.xy = [0, "1"]; return e; }, "Campo xy inválido: p0"],
  ["xy con NaN", () => { const e = completo(); e.nodos.p0.xy = [0, NaN]; return e; }, "Campo xy inválido: p0"],
  ["xy con Infinity", () => { const e = completo(); e.nodos.p0.xy = [0, Infinity]; return e; }, "Campo xy inválido: p0"],
  ["salidas ausente", () => { const e = completo(); delete e.nodos.p0.salidas; return e; }, "Campo salidas inválido: p0"],
  ["salidas no objeto", () => { const e = completo(); e.nodos.p0.salidas = []; return e; }, "Campo salidas inválido: p0"],
  ["salida desconocida", () => { const e = completo(); e.nodos.p0.salidas = { "0": "zz" }; return e; }, "Salida desconocida en salidas: zz"],
  ["salida direccion incorrecta", () => { const e = completo(); e.nodos.p0.salidas = { "90": "p1" }; return e; }, "Dirección inválida: p0/90"],
  ["salida diagonal", () => { const e = completo(); e.nodos.p0.xy = [0, 0]; e.nodos.p1.xy = [1, 1]; return e; }, "Dirección inválida: p0/0"],
  ["salida sin desplazamiento", () => { const e = completo(); e.nodos.p1.xy = [0, 0]; return e; }, "Dirección inválida: p0/0"]
];

for (const [nombre, crear, mensaje] of casosBase) {
  test("rechaza " + nombre, () => {
    errorExacto(() => validarEscenarioV2(crear(), BASE), mensaje);
  });
}

for (const id of ["__proto__", "constructor", "prototype"]) {
  test("rechaza identificador reservado " + id, () => {
    const e = completo();
    const nodo = { ...e.nodos.p0, salidas: {} };
    e.nodos = JSON.parse(`{"${id}":${JSON.stringify(nodo)}}`);
    e.inicio = { nodo: id, rumbo: 0 };
    errorExacto(() => validarEscenarioV2(e, BASE), "Identificador de nodo reservado: " + id);
  });
}

test("rechaza demasiados nodos", () => {
  const e = completo();
  e.nodos = {};
  for (let i = 0; i < LIMITE_NODOS + 1; i++) {
    e.nodos["p" + i] = { nombre: "N" + i, xy: [i, 0], salidas: {} };
  }
  e.inicio = { nodo: "p0", rumbo: 0 };
  errorExacto(() => validarEscenarioV2(e, BASE), "Demasiados nodos: máximo " + LIMITE_NODOS);
});

const rutasProhibidas = [
  ["javascript", "javascript:alert(1)"],
  ["blob", "blob:https://example.org/abc"],
  ["ftp", "ftp://example.org/a.glb"],
  ["origen externo", "https://externo.example/escena.glb"],
  ["protocolo relativo", "//externo.example/escena.glb"],
  ["protocolo relativo mismo origen", "//example.org/escenas/instituto/escena.glb"],
  ["protocolo relativo con barras invertidas", "\\\\example.org\\escenas\\instituto\\escena.glb"],
  ["protocolo relativo mixto", "/\\example.org/escenas/instituto/escena.glb"],
  ["protocolo relativo mixto inverso", "\\/example.org/escenas/instituto/escena.glb"],
  ["esquema distinto", "http://example.org/escena.glb"],
  ["file desde http", "file:///tmp/escena.glb"],
  ["data", "data:model/gltf-binary;base64,AAAA"],
  ["data imagen", "data:image/png;base64,AAAA"],
  ["url mal formada", "http://["],
  ["carácter nulo", "escena\u0000.glb"]
];

for (const [nombre, modelo] of rutasProhibidas) {
  test("rechaza modelo con ruta insegura: " + nombre, () => {
    const e = completo();
    e.modelo = modelo;
    errorExacto(() => validarEscenarioV2(e, BASE), "URL no permitida en modelo");
  });
}

test("rechaza base inválida y orígenes inválidos", () => {
  errorExacto(() => validarEscenarioV2(completo(), "no es url"), "Base inválida");
  const e = completo();
  errorExacto(() => validarEscenarioV2(e, BASE, { origenes: ["x"] }), "Campo origenes inválido");
});

test("origenes amplía los orígenes permitidos para el modelo", () => {
  const e = completo();
  e.modelo = "https://cdn.example/escena.glb";
  errorExacto(() => validarEscenarioV2(completoConModelo("https://cdn.example/escena.glb"), BASE), "URL no permitida en modelo");
  assert.doesNotThrow(() => validarEscenarioV2(e, BASE, { origenes: ["https://cdn.example"] }));
  assert.equal(e.modelo, "https://cdn.example/escena.glb");
});

function completoConModelo(modelo) {
  const e = completo();
  e.modelo = modelo;
  return e;
}

const camposLuz = [
  ["sol sin direccion", { tipo: "sol", color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo direccion"],
  ["sol direccion cero", { tipo: "sol", direccion: [0, 0, 0], color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo direccion"],
  ["sol direccion con NaN", { tipo: "sol", direccion: [0, NaN, 0], color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo direccion"],
  ["sol color corto", { tipo: "sol", direccion: [0, -1, 0], color: [1, 1], intensidad: 1 }, "Luz inválida: campo color"],
  ["sol color con Infinity", { tipo: "sol", direccion: [0, -1, 0], color: [1, Infinity, 1], intensidad: 1 }, "Luz inválida: campo color"],
  ["sol intensidad NaN", { tipo: "sol", direccion: [0, -1, 0], color: [1, 1, 1], intensidad: NaN }, "Luz inválida: campo intensidad"],
  ["sol intensidad negativa", { tipo: "sol", direccion: [0, -1, 0], color: [1, 1, 1], intensidad: -1 }, "Luz inválida: campo intensidad"],
  ["area sin posicion", { tipo: "area", orientacion: [0, 0, 0, 1], ancho: 1, alto: 1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo posicion"],
  ["area posicion con NaN", { tipo: "area", posicion: [0, NaN, 0], orientacion: [0, 0, 0, 1], ancho: 1, alto: 1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo posicion"],
  ["area orientacion corta", { tipo: "area", posicion: [0, 1, 0], orientacion: [0, 0, 1], ancho: 1, alto: 1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo orientacion"],
  ["area orientacion cero", { tipo: "area", posicion: [0, 1, 0], orientacion: [0, 0, 0, 0], ancho: 1, alto: 1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo orientacion"],
  ["area orientacion con NaN", { tipo: "area", posicion: [0, 1, 0], orientacion: [0, 0, 0, NaN], ancho: 1, alto: 1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo orientacion"],
  ["area ancho cero", { tipo: "area", posicion: [0, 1, 0], orientacion: [0, 0, 0, 1], ancho: 0, alto: 1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo ancho"],
  ["area alto negativo", { tipo: "area", posicion: [0, 1, 0], orientacion: [0, 0, 0, 1], ancho: 1, alto: -1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo alto"],
  ["punto sin posicion", { tipo: "punto", color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo posicion"],
  ["punto posicion con Infinity", { tipo: "punto", posicion: [Infinity, 0, 0], color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo posicion"],
  ["foco sin direccion", { tipo: "foco", posicion: [0, 1, 0], angulo: 0.8, penumbra: 0.2, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo direccion"],
  ["foco angulo cero", { tipo: "foco", posicion: [0, 1, 0], direccion: [0, -1, 0], angulo: 0, penumbra: 0.2, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo angulo"],
  ["foco angulo NaN", { tipo: "foco", posicion: [0, 1, 0], direccion: [0, -1, 0], angulo: NaN, penumbra: 0.2, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo angulo"],
  ["foco angulo excesivo", { tipo: "foco", posicion: [0, 1, 0], direccion: [0, -1, 0], angulo: 2, penumbra: 0.2, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo angulo"],
  ["foco penumbra negativa", { tipo: "foco", posicion: [0, 1, 0], direccion: [0, -1, 0], angulo: 0.8, penumbra: -0.1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo penumbra"],
  ["foco penumbra mayor que uno", { tipo: "foco", posicion: [0, 1, 0], direccion: [0, -1, 0], angulo: 0.8, penumbra: 1.1, color: [1, 1, 1], intensidad: 1 }, "Luz inválida: campo penumbra"]
];

for (const [nombre, luz, mensaje] of camposLuz) {
  test("rechaza " + nombre, () => {
    const e = completo();
    e.luces = [luz];
    errorExacto(() => validarEscenarioV2(e, BASE), mensaje);
  });
}

test("documentación v2, guía y menciones en ambos idiomas", () => {
  const contrato = readFileSync(new URL("../docs/contrato-v2.md", import.meta.url), "utf8").toLowerCase();
  for (const termino of [
    "version", "modelo", "camara", "ambiente", "luces", "nodos", "salidas", "xy", "metros",
    "cartelas", "el visor abre", "studio todavía no", "v2", "cuantizaci", "meshopt", "wasm-unsafe-eval", "origen"
  ]) {
    assert.ok(contrato.includes(termino), "el contrato v2 debe mencionar " + termino);
  }
  const guia = readFileSync(new URL("../docs/convertir-blender.md", import.meta.url), "utf8").toLowerCase();
  for (const termino of ["hornear", "procedural", "luces", "escena.glb", "escenario.json", "npm run convertir", "--simular", "el visor abre", "studio todavía no", "2000", "disco", "elipse", "normalize"]) {
    assert.ok(guia.includes(termino), "la guía debe mencionar " + termino);
  }
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /docs\/contrato-v2\.md/);
  assert.match(readme, /docs\/convertir-blender\.md/);
  assert.match(readme, /el visor abre escenas v2/i);
  assert.match(readme, /studio todavía no abre escenas v2/i);
  const readmeEn = readFileSync(new URL("../README.en.md", import.meta.url), "utf8");
  assert.match(readmeEn, /docs\/contrato-v2\.md/);
  assert.match(readmeEn, /docs\/convertir-blender\.md/);
  assert.match(readmeEn, /the viewer opens v2 scenes/i);
  assert.match(readmeEn, /studio does not open v2 scenes/i);
  const cambios = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  const sinPublicar = cambios.match(/## Sin publicar([\s\S]*?)## /);
  assert.ok(sinPublicar && /convertir/.test(sinPublicar[1]), "el CHANGELOG debe describir la conversión");
});

test("NOTICE y READMEs listan todos los ficheros GPL de blender", () => {
  const dir = new URL("../blender/", import.meta.url);
  const gpl = readdirSync(dir).filter(nombre => nombre.endsWith(".py")).filter(nombre =>
    readFileSync(new URL(nombre, dir), "utf8").includes("SPDX-License-Identifier: GPL-3.0-or-later")
  ).sort();
  assert.ok(gpl.includes("capturar.py") && gpl.includes("convertir.py") && gpl.includes("escena.py"), JSON.stringify(gpl));
  for (const documento of ["../NOTICE", "../README.md", "../README.en.md"]) {
    const texto = readFileSync(new URL(documento, import.meta.url), "utf8");
    for (const archivo of gpl) {
      assert.ok(texto.includes("blender/" + archivo), documento + " debe listar blender/" + archivo);
    }
  }
});

test("acepta cartelas opcionales en v2 con las reglas de v1", () => {
  const e = completo();
  e.cartelas = [{
    vista: { nodo: "p0", rumbo: 0 },
    rect: [0.1, 0.2, 0.3, 0.4],
    titulo: "Cartela",
    texto: "Texto"
  }];
  assert.doesNotThrow(() => validarEscenarioV2(e, BASE));
});

test("rechaza cartelas inválidas en v2", () => {
  const casos = [
    ["no array", e => { e.cartelas = {}; }, "Campo cartelas inválido"],
    ["no objeto", e => { e.cartelas = [null]; }, "Cartela inválida: debe ser un objeto"],
    ["vista ausente", e => { e.cartelas = [{ rect: [0, 0, 1, 1], titulo: "T", texto: "" }]; }, "Cartela inválida: campo vista"],
    ["vista con nodo inexistente", e => { e.cartelas = [{ vista: { nodo: "zz", rumbo: 0 }, rect: [0, 0, 1, 1], titulo: "T", texto: "" }]; }, "Cartela inválida: campo vista"],
    ["rect fuera", e => { e.cartelas = [{ vista: { nodo: "p0", rumbo: 0 }, rect: [0.5, 0, 0.6, 1], titulo: "T", texto: "" }]; }, "Cartela inválida: campo rect"],
    ["titulo vacío", e => { e.cartelas = [{ vista: { nodo: "p0", rumbo: 0 }, rect: [0, 0, 1, 1], titulo: " ", texto: "" }]; }, "Cartela inválida: campo titulo"],
    ["texto no texto", e => { e.cartelas = [{ vista: { nodo: "p0", rumbo: 0 }, rect: [0, 0, 1, 1], titulo: "T", texto: 3 }]; }, "Cartela inválida: campo texto"]
  ];
  for (const [nombre, crear, mensaje] of casos) {
    const e = completo();
    crear(e);
    errorExacto(() => validarEscenarioV2(e, BASE), mensaje);
  }
});

test("el validador v2 del visor y el de scripts/lib son la misma copia", async () => {
  const script = await import("../scripts/lib/contrato-v2.mjs");
  const visor = await import("../visor/contrato-v2.js");
  assert.equal(script.validarEscenarioV2, visor.validarEscenarioV2);
  assert.equal(script.LIMITE_NODOS, visor.LIMITE_NODOS);
  assert.equal(script.LIMITE_LUCES, visor.LIMITE_LUCES);
  assert.equal(script.LIMITE_CARTELAS, visor.LIMITE_CARTELAS);
});
