import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as motor from "../visor/motor.js";

const { preparar } = motor;
const BASE = "https://example.org/visor/escenario.json";

function completo() {
  return {
    version: 1,
    titulo: "Sala de prueba",
    inicio: { nodo: "a", rumbo: 0 },
    nodos: {
      a: {
        nombre: "A",
        xy: [0, 0],
        salidas: { "0": "b" },
        vistas: {
          "0": "vistas/a-0.svg",
          "90": "vistas/a-90.svg",
          "180": "vistas/a-180.svg",
          "270": "vistas/a-270.svg"
        }
      },
      b: {
        nombre: "B",
        xy: [0, 1],
        salidas: { "180": "a" },
        vistas: {
          "0": "vistas/b-0.svg",
          "90": "vistas/b-90.svg",
          "180": "vistas/b-180.svg",
          "270": "vistas/b-270.svg"
        }
      }
    }
  };
}

function lanzaError(fn, mensaje) {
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

function nodoReservado(id) {
  const e = completo();
  const nodo = { ...e.nodos.a, salidas: {}, vistas: { ...e.nodos.a.vistas } };
  e.nodos = JSON.parse(`{"${id}":${JSON.stringify(nodo)}}`);
  e.inicio = { nodo: id, rumbo: 0 };
  return e;
}

function manifiestoConNodos(cantidad) {
  const nodos = {};
  for (let i = 0; i < cantidad; i++) {
    nodos["n" + i] = {
      nombre: "N" + i,
      xy: [i, 0],
      salidas: {},
      vistas: {
        "0": "vistas/0.svg",
        "90": "vistas/90.svg",
        "180": "vistas/180.svg",
        "270": "vistas/270.svg"
      }
    };
  }
  return { version: 1, titulo: "Muchos nodos", inicio: { nodo: "n0", rumbo: 0 }, nodos };
}

function manifiestoConCartelas(cantidad) {
  const e = completo();
  e.cartelas = Array.from({ length: cantidad }, (_, i) => ({
    vista: { nodo: "a", rumbo: 0 },
    rect: [0.1, 0.1, 0.2, 0.2],
    titulo: "Cartela " + i,
    texto: "Texto " + i
  }));
  return e;
}

const casosS1 = [
  ["manifiesto nulo", () => null, "Manifiesto inválido: debe ser un objeto"],
  ["manifiesto array", () => [], "Manifiesto inválido: debe ser un objeto"],
  ["manifiesto texto", () => "texto", "Manifiesto inválido: debe ser un objeto"],
  ["version ausente", () => { const e = completo(); delete e.version; return e; }, "Campo version inválido"],
  ["titulo ausente", () => { const e = completo(); delete e.titulo; return e; }, "Campo titulo inválido"],
  ["nodos ausente", () => { const e = completo(); delete e.nodos; return e; }, "Campo nodos inválido"],
  ["nodos no objeto", () => { const e = completo(); e.nodos = []; return e; }, "Campo nodos inválido"],
  ["inicio ausente", () => { const e = completo(); delete e.inicio; return e; }, "Campo inicio inválido"],
  ["inicio no objeto", () => { const e = completo(); e.inicio = "a"; return e; }, "Campo inicio inválido"],
  ["inicio nodo inexistente", () => { const e = completo(); e.inicio.nodo = "zz"; return e; }, "Campo inicio inválido"],
  ["inicio sin vista", () => { const e = completo(); e.inicio = { nodo: "a", rumbo: 270 }; delete e.nodos.a.vistas[270]; return e; }, "Falta la vista a/270"],
  ["salidas ausente", () => { const e = completo(); delete e.nodos.a.salidas; return e; }, "Campo salidas inválido: a"],
  ["salidas no objeto", () => { const e = completo(); e.nodos.a.salidas = []; return e; }, "Campo salidas inválido: a"],
  ["vistas ausente", () => { const e = completo(); delete e.nodos.a.vistas; return e; }, "Campo vistas inválido: a"],
  ["vistas no objeto", () => { const e = completo(); e.nodos.a.vistas = []; return e; }, "Campo vistas inválido: a"],
  ["vistas vacias", () => { const e = completo(); e.nodos.a.vistas = {}; return e; }, "Campo vistas inválido: a"],
  ["intermedias no objeto", () => { const e = completo(); e.nodos.a.intermedias = "x"; return e; }, "Campo intermedias inválido: a"],
  ["xy un elemento", () => { const e = completo(); e.nodos.a.xy = [0]; return e; }, "Campo xy inválido: a"],
  ["xy con texto", () => { const e = completo(); e.nodos.a.xy = [0, "1"]; return e; }, "Campo xy inválido: a"],
  ["xy con NaN", () => { const e = completo(); e.nodos.a.xy = [0, NaN]; return e; }, "Campo xy inválido: a"],
  ["xy con Infinity", () => { const e = completo(); e.nodos.a.xy = [0, Infinity]; return e; }, "Campo xy inválido: a"],
  ["xy array disperso", () => { const e = completo(); e.nodos.a.xy = new Array(2); return e; }, "Campo xy inválido: a"],
  ["cartelas no array", () => { const e = completo(); e.cartelas = {}; return e; }, "Campo cartelas inválido"],
  ["cartela no objeto", () => { const e = completo(); e.cartelas = [null]; return e; }, "Cartela inválida: debe ser un objeto"],
  ["cartela sin rect", () => { const e = completo(); e.cartelas = [{ vista: { nodo: "a", rumbo: 0 }, titulo: "T", texto: "X" }]; return e; }, "Cartela inválida: campo rect"],
  ["cartela rect no array", () => { const e = completo(); e.cartelas = [{ vista: { nodo: "a", rumbo: 0 }, rect: {}, titulo: "T", texto: "X" }]; return e; }, "Cartela inválida: campo rect"],
  ["cartela sin vista valida", () => { const e = completo(); e.cartelas = [{ vista: { nodo: "a", rumbo: 90 }, rect: [0, 0, 0.1, 0.1], titulo: "T", texto: "X" }]; delete e.nodos.a.vistas[90]; return e; }, "Falta la vista a/90"],
  ["cartela vista inexistente", () => { const e = completo(); e.cartelas = [{ vista: { nodo: "zz", rumbo: 0 }, rect: [0, 0, 0.1, 0.1], titulo: "T", texto: "X" }]; return e; }, "Cartela inválida: campo vista"],
  ["cartela rect fuera de rango", () => { const e = completo(); e.cartelas = [{ vista: { nodo: "a", rumbo: 0 }, rect: [0.5, 0, 0.6, 0.1], titulo: "T", texto: "X" }]; return e; }, "Cartela inválida: campo rect"],
  ["cartela titulo ausente", () => { const e = completo(); e.cartelas = [{ vista: { nodo: "a", rumbo: 0 }, rect: [0, 0, 0.1, 0.1], texto: "X" }]; return e; }, "Cartela inválida: campo titulo"],
  ["cartela texto ausente", () => { const e = completo(); e.cartelas = [{ vista: { nodo: "a", rumbo: 0 }, rect: [0, 0, 0.1, 0.1], titulo: "T" }]; return e; }, "Cartela inválida: campo texto"],
  ["vista clave no cardinal", () => { const e = completo(); e.nodos.a.vistas["30"] = "vistas/a.svg"; return e; }, "Vista inválida en vistas: a/30"],
  ["vista ruta vacia", () => { const e = completo(); e.nodos.a.vistas[90] = " "; return e; }, "Vista inválida en vistas: a/90"],
  ["intermedia clave no valida", () => { const e = completo(); e.nodos.a.intermedias = { "30": "vistas/a.svg" }; return e; }, "Vista inválida en intermedias: a/30"],
  ["intermedia ruta nula", () => { const e = completo(); e.nodos.a.intermedias = { "45": null }; return e; }, "Vista inválida en intermedias: a/45"],
  ["nodo no objeto", () => { const e = completo(); e.nodos.a = null; return e; }, "Nodo inválido: a"],
  ["nombre ausente", () => { const e = completo(); delete e.nodos.a.nombre; return e; }, "Campo nombre inválido: a"],
  ["salida desconocida", () => { const e = completo(); e.nodos.a.salidas[0] = "zz"; return e; }, "Salida desconocida en salidas: zz"],
  ["salida direccion incorrecta", () => { const e = completo(); e.nodos.a.salidas = { "90": "b" }; return e; }, "Dirección inválida: a/90"],
  ["falta vista completa", () => { const e = completo(); delete e.nodos.a.vistas[90]; return e; }, "Falta la vista a/90"]
];

for (const [nombre, crear, mensaje] of casosS1) {
  test("S1 · " + nombre, () => {
    lanzaError(() => preparar(crear(), BASE), mensaje);
  });
}

for (const [nombre, valor] of [["texto", "si"], ["numero", 1], ["nulo", null], ["objeto", {}]]) {
  test("S2 · vistasParciales " + nombre + " se rechaza", () => {
    const e = completo();
    e.vistasParciales = valor;
    lanzaError(() => preparar(e, BASE), "Campo vistasParciales inválido");
  });
}
test("S2 · vistasParciales false exige vistas completas", () => {
  const e = completo();
  e.vistasParciales = false;
  delete e.nodos.a.vistas[90];
  lanzaError(() => preparar(e, BASE), "Falta la vista a/90");
});
test("S2 · vistasParciales true admite vistas parciales", () => {
  const e = completo();
  e.vistasParciales = true;
  delete e.nodos.a.vistas[90];
  delete e.nodos.b.vistas[90];
  assert.doesNotThrow(() => preparar(e, BASE));
});

for (const id of ["__proto__", "constructor", "prototype"]) {
  test("S3 · identificador reservado " + id, () => {
    lanzaError(() => preparar(nodoReservado(id), BASE), "Identificador de nodo reservado: " + id);
  });
}

const casosS4 = [
  ["javascript en vistas", e => { e.nodos.a.vistas[90] = "javascript:alert(1)"; }, "URL no permitida en vistas: a/90"],
  ["blob en vistas", e => { e.nodos.a.vistas[90] = "blob:https://example.org/abc"; }, "URL no permitida en vistas: a/90"],
  ["ftp en vistas", e => { e.nodos.a.vistas[90] = "ftp://example.org/a.jpg"; }, "URL no permitida en vistas: a/90"],
  ["origen externo", e => { e.nodos.a.vistas[90] = "https://externo.example/a.jpg"; }, "URL no permitida en vistas: a/90"],
  ["origen externo protocolo relativo", e => { e.nodos.a.vistas[90] = "//externo.example/a.jpg"; }, "URL no permitida en vistas: a/90"],
  ["esquema distinto mismo host", e => { e.nodos.a.vistas[90] = "http://example.org/a.jpg"; }, "URL no permitida en vistas: a/90"],
  ["file desde http", e => { e.nodos.a.vistas[90] = "file:///tmp/a.svg"; }, "URL no permitida en vistas: a/90"],
  ["data no imagen", e => { e.nodos.a.vistas[90] = "data:text/html;base64,AAAA"; }, "URL no permitida en vistas: a/90"],
  ["data gif", e => { e.nodos.a.vistas[90] = "data:image/gif;base64,AAAA"; }, "URL no permitida en vistas: a/90"],
  ["url mal formada", e => { e.nodos.a.vistas[90] = "http://["; }, "URL no permitida en vistas: a/90"],
  ["javascript en intermedias", e => { e.nodos.a.intermedias = { "45": "javascript:alert(1)" }; }, "URL no permitida en intermedias: a/45"],
  ["externa en intermedias", e => { e.nodos.a.intermedias = { "45": "https://externo.example/x.jpg" }; }, "URL no permitida en intermedias: a/45"]
];

for (const [nombre, cambiar, mensaje] of casosS4) {
  test("S4 · rechaza " + nombre, () => {
    const e = completo();
    cambiar(e);
    lanzaError(() => preparar(e, BASE), mensaje);
  });
}

const permitidasS4 = [
  ["relativa", "vistas/a-90.svg"],
  ["absoluta mismo origen", "https://example.org/vistas/a-90.svg"],
  ["data jpeg", "data:image/jpeg;base64,AAAA"],
  ["data png", "data:image/png;base64,AAAA"],
  ["data webp", "data:image/webp;base64,AAAA"],
  ["data avif", "data:image/avif;base64,AAAA"],
  ["data svg+xml base64", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="],
  ["data svg+xml texto", "data:image/svg+xml,%3Csvg%3E%3C/svg%3E"]
];

for (const [nombre, ruta] of permitidasS4) {
  test("S4 · admite " + nombre, () => {
    const e = completo();
    e.nodos.a.vistas[90] = ruta;
    assert.doesNotThrow(() => preparar(e, BASE));
    assert.equal(e.nodos.a.vistas[90], new URL(ruta, BASE).href);
  });
}

test("S4 · base file admite file y rechaza externas", () => {
  const e = completo();
  assert.doesNotThrow(() => preparar(e, "file:///tmp/escenario/escenario.json"));
  assert.equal(e.nodos.a.vistas[0], "file:///tmp/escenario/vistas/a-0.svg");
  const f = completo();
  f.nodos.a.vistas[90] = "https://externo.example/a.jpg";
  lanzaError(() => preparar(f, "file:///tmp/escenario/escenario.json"), "URL no permitida en vistas: a/90");
});

test("S4 · origenes amplía los orígenes permitidos", () => {
  const ruta = "https://cdn.example/vista.jpg";
  const e = completo();
  e.nodos.a.vistas[90] = ruta;
  lanzaError(() => preparar(e, BASE), "URL no permitida en vistas: a/90");
  const f = completo();
  f.nodos.a.vistas[90] = ruta;
  lanzaError(() => preparar(f, BASE, { origenes: [] }), "URL no permitida en vistas: a/90");
});
test("S4 · origenes rechaza entradas que no son orígenes http(s) o file:", () => {
  for (const origenes of ["x", [1], ["no es url"]]) {
    const e = completo();
    lanzaError(() => preparar(e, BASE, { origenes }), "Campo origenes inválido");
  }
  const f = completo();
  f.nodos.a.vistas[90] = "https://cdn.example/vista.jpg";
  assert.doesNotThrow(() => preparar(f, BASE, { origenes: ["https://cdn.example"] }));
  const g = completo();
  g.nodos.a.vistas[90] = "file:///tmp/a.jpg";
  assert.doesNotThrow(() => preparar(g, BASE, { origenes: ["file:"] }));
});
test("S4 · base con puerto rechaza otros orígenes y data no imagen y admite ruta relativa", () => {
  const base = "http://localhost:8174/escenario.json";
  for (const ruta of [
    "http://localhost:9999/x.jpg",
    "https://localhost:8174/x.jpg",
    "data:image/gif;base64,AAAA",
    "data:image/jpegx;base64,AAAA"
  ]) {
    const e = completo();
    e.nodos.a.vistas[90] = ruta;
    lanzaError(() => preparar(e, base), "URL no permitida en vistas: a/90");
  }
  const ok = completo();
  ok.nodos.a.vistas[90] = "../../a.jpg";
  assert.doesNotThrow(() => preparar(ok, base));
  assert.equal(ok.nodos.a.vistas[90], "http://localhost:8174/a.jpg");
});
test("S4 · origenes acepta orígenes adicionales normalizados", () => {
  const ruta = "https://cdn.example/vista.jpg";
  const f = completo();
  f.nodos.a.vistas[90] = ruta;
  assert.doesNotThrow(() => preparar(f, BASE, { origenes: ["https://cdn.example"] }));
  assert.equal(f.nodos.a.vistas[90], ruta);
  const g = completo();
  g.nodos.a.vistas[90] = ruta;
  assert.doesNotThrow(() => preparar(g, BASE, { origenes: ["https://cdn.example/"] }));
  const h = completo();
  h.nodos.a.vistas[90] = "javascript:alert(1)";
  lanzaError(() => preparar(h, BASE, { origenes: ["https://cdn.example"] }), "URL no permitida en vistas: a/90");
});

test("S5 · constantes exportadas y límites aplicados", () => {
  for (const nombre of ["LIMITE_NODOS", "LIMITE_CARTELAS", "LIMITE_URL_DATOS"]) {
    const valor = motor[nombre];
    assert.equal(Number.isInteger(valor) && valor > 0, true, nombre + " debe ser un entero positivo");
  }
  const { LIMITE_NODOS, LIMITE_CARTELAS, LIMITE_URL_DATOS } = motor;
  // Studio incrusta la foto original sin reescalar: una foto de móvil de 8 MB ocupa ~10,7 M caracteres en base64.
  assert.ok(LIMITE_URL_DATOS >= 12_000_000, "LIMITE_URL_DATOS admite fotos de móvil sin reescalar");
  // Visitas de un centro o pilotos urbanos con cientos de posiciones.
  assert.ok(LIMITE_NODOS >= 1000, "LIMITE_NODOS admite visitas de cientos de posiciones");
  assert.doesNotThrow(() => preparar(manifiestoConNodos(LIMITE_NODOS), BASE));
  lanzaError(() => preparar(manifiestoConNodos(LIMITE_NODOS + 1), BASE), "Demasiados nodos: máximo " + LIMITE_NODOS);
  assert.doesNotThrow(() => preparar(manifiestoConCartelas(LIMITE_CARTELAS), BASE));
  lanzaError(() => preparar(manifiestoConCartelas(LIMITE_CARTELAS + 1), BASE), "Demasiadas cartelas: máximo " + LIMITE_CARTELAS);
  const cabecera = "data:image/png;base64,";
  const justo = completo();
  justo.nodos.a.vistas[90] = cabecera + "A".repeat(LIMITE_URL_DATOS - cabecera.length);
  assert.doesNotThrow(() => preparar(justo, BASE));
  const exceso = cabecera + "A".repeat(LIMITE_URL_DATOS + 1 - cabecera.length);
  const arriba = completo();
  arriba.nodos.a.vistas[90] = exceso;
  lanzaError(() => preparar(arriba, BASE), "URL data: demasiado larga en vistas: a/90");
  const intermedia = completo();
  intermedia.nodos.a.intermedias = { "45": exceso };
  lanzaError(() => preparar(intermedia, BASE), "URL data: demasiado larga en intermedias: a/45");
});

test("S6 · rutaEscenarioPermitida rechaza credenciales y data JSON; cadena vacía es la página", () => {
  const permitida = motor.rutaEscenarioPermitida;
  const pagina = "http://localhost:8174/index.html";
  for (const ruta of ["http://localhost:8174@evil.com/x.json", "data:application/json,{}"]) {
    assert.equal(permitida(ruta, pagina), false, ruta);
  }
  // La cadena vacía se resuelve a la propia página (mismo origen), por lo que se permite.
  assert.equal(permitida("", pagina), true);
});
test("S5 · data:image/jpeg admite 12 y 16 millones de caracteres y rechaza uno más", () => {
  const cabecera = "data:image/jpeg;base64,";
  for (const total of [12_000_000, 16_000_000]) {
    const e = completo();
    e.nodos.a.vistas[90] = cabecera + "A".repeat(total - cabecera.length);
    assert.doesNotThrow(() => preparar(e, BASE), "debe admitir " + total);
  }
  const exceso = completo();
  exceso.nodos.a.vistas[90] = cabecera + "A".repeat(16_000_001 - cabecera.length);
  lanzaError(() => preparar(exceso, BASE), "URL data: demasiado larga en vistas: a/90");
});
test("S6 · rutaEscenarioPermitida acepta el mismo origen y rechaza el externo", () => {
  const permitida = motor.rutaEscenarioPermitida;
  assert.equal(typeof permitida, "function");
  const http = "http://localhost:8174/visor/index.html";
  for (const ruta of [
    "escenarios/sala/escenario.json",
    "/visor/escenarios/sala/escenario.json",
    "http://localhost:8174/escenarios/sala/escenario.json",
    "../escenarios/sala/escenario.json"
  ]) {
    assert.equal(permitida(ruta, http), true, ruta);
  }
  for (const ruta of [
    "//externo.example/escenario.json",
    "https://localhost:8174/escenario.json",
    "http://externo.example/escenario.json",
    "javascript:alert(1)",
    "blob:http://localhost:8174/abc",
    "data:application/json,{}",
    "http://["
  ]) {
    assert.equal(permitida(ruta, http), false, ruta);
  }
  const https = "https://example.org/visor/index.html";
  assert.equal(permitida("https://example.org/visor/escenarios/galeria/escenario.json", https), true);
  assert.equal(permitida("https://externo.example/escenario.json", https), false);
  assert.equal(permitida("http://example.org/escenario.json", https), false);
  const file = "file:///home/persona/visor/index.html";
  assert.equal(permitida("escenarios/sala/escenario.json", file), true);
  assert.equal(permitida("https://externo.example/escenario.json", file), false);
  assert.equal(permitida("javascript:alert(1)", file), false);
});

test("S7 · manifiestos válidos versionados", () => {
  const dir = new URL("./fixtures/manifiestos/validos/", import.meta.url);
  const nombres = readdirSync(dir).filter(n => n.endsWith(".json")).sort();
  assert.ok(nombres.length > 0, "debe haber ejemplos válidos");
  for (const nombre of nombres) {
    const e = JSON.parse(readFileSync(new URL(nombre, dir), "utf8"));
    assert.doesNotThrow(() => preparar(e, BASE), nombre);
    for (const nodo of Object.values(e.nodos)) {
      for (const ruta of [...Object.values(nodo.vistas), ...Object.values(nodo.intermedias ?? {})]) {
        assert.match(ruta, /^(https:\/\/example\.org\/|data:image\/)/, nombre);
      }
    }
  }
});

test("S7 · manifiestos inválidos versionados con mensaje exacto", () => {
  const dir = new URL("./fixtures/manifiestos/invalidos/", import.meta.url);
  const esperado = JSON.parse(readFileSync(new URL("esperado.json", dir), "utf8"));
  const nombres = readdirSync(dir).filter(n => n.endsWith(".json") && n !== "esperado.json").sort();
  assert.deepEqual(Object.keys(esperado).sort(), nombres);
  for (const nombre of nombres) {
    const e = JSON.parse(readFileSync(new URL(nombre, dir), "utf8"));
    lanzaError(() => preparar(e, BASE), esperado[nombre]);
  }
});

test("S1 · todos los manifiestos inválidos lanzan Error nativo", () => {
  const dir = new URL("./fixtures/manifiestos/invalidos/", import.meta.url);
  const nombres = readdirSync(dir).filter(n => n.endsWith(".json") && n !== "esperado.json").sort();
  for (const nombre of nombres) {
    const e = JSON.parse(readFileSync(new URL(nombre, dir), "utf8"));
    let capturado;
    try {
      preparar(e, BASE);
    } catch (error) {
      capturado = error;
    }
    assert.ok(capturado, nombre + " debe lanzar un Error");
    assert.equal(capturado.constructor, Error, nombre);
  }
});
test("S7 · documentación, enlaces y registro de cambios", () => {
  const doc = readFileSync(new URL("../docs/contrato-v1.md", import.meta.url), "utf8").toLowerCase();
  for (const termino of [
    "version", "vistasparciales", "xy", "metros", "cartela", "data:image", "origenes",
    "0", "90", "180", "270", "45", "135", "225", "315", "compatibilidad",
    "limite_nodos", "limite_cartelas", "limite_url_datos"
  ]) {
    assert.ok(doc.includes(termino), "el contrato debe mencionar " + termino);
  }
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /docs\/contrato-v1\.md/);
  const readmeEn = readFileSync(new URL("../README.en.md", import.meta.url), "utf8");
  assert.match(readmeEn, /docs\/contrato-v1\.md/);
  const cambios = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  assert.match(cambios, /## Sin publicar[\s\S]*contrato/i);
});

test("PRESERVE · preparar sin tercer argumento mantiene la API y resuelve rutas", () => {
  const e = completo();
  const r = preparar(e, BASE);
  assert.equal(r, e);
  assert.equal(e.nodos.a.vistas[0], "https://example.org/visor/vistas/a-0.svg");
  assert.equal(e.nodos.a.intermedias, undefined);
  const f = completo();
  assert.doesNotThrow(() => preparar(f, BASE, {}));
  assert.equal(f.nodos.a.vistas[0], "https://example.org/visor/vistas/a-0.svg");
});

test("S1 · un borrador de Studio se rechaza con un mensaje que indica cómo exportarlo", () => {
  const borrador = { format: "invisible-studio/0.1", title: "Prueba", start: { id: 1, d: 0 }, nodes: [], links: [] };
  lanzaError(() => motor.preparar(borrador, BASE),
    "Es un borrador de Studio: ábrelo en Studio y pulsa Exportar escenario");
});
