import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import "../visor/idioma-visor.js";
import { elegirIdioma, INGLES } from "../visor/idioma.js";

const leer = archivo => readFile(new URL("../visor/" + archivo, import.meta.url), "utf8");
const compactar = texto => texto.replace(/\s+/g, " ").trim();

// La versión clásica de Studio, con el idioma ya elegido.
async function enIdioma(codigo) {
  const boton = { setAttribute(nombre, valor) { this[nombre] = valor; } };
  const contexto = vm.createContext({
    URLSearchParams, NodeFilter: { SHOW_TEXT: 4 }, location: { search: "?idioma=" + codigo, hostname: "localhost" }, navigator: { language: "es" },
    localStorage: { getItem: () => null },
    document: { documentElement: {}, body: { querySelectorAll: () => [] }, createTreeWalker: () => ({ nextNode: () => null }) }
  });
  vm.runInContext(await leer("studio/idioma.js"), contexto);
  contexto.Idioma.iniciarIdioma(boton, () => {});
  return { ...contexto.Idioma, boton, html: contexto.document.documentElement };
}

test("elige el idioma por la dirección, la última elección, el dominio y el navegador, en ese orden", () => {
  const LOCAL = "127.0.0.1";
  assert.equal(elegirIdioma("?idioma=en", "es", "engine.example.es", "es-ES"), "en");
  assert.equal(elegirIdioma("?escenario=a.json&idioma=es", "en", "engine.example.com", "en"), "es");
  assert.equal(elegirIdioma("?idioma=fr", "en", LOCAL, "es-ES"), "en");
  assert.equal(elegirIdioma("", "es", "engine.example.com", "en-GB"), "es");
  assert.equal(elegirIdioma("", "en", "engine.example.es", "es-ES"), "en");
  assert.equal(elegirIdioma("", null, "engine.example.es", "en-US"), "es");
  assert.equal(elegirIdioma("", null, "engine.example.com", "es-ES"), "en");
  // Los demás dominios, una dirección IP o un archivo local dejan elegir al navegador.
  for (const dominio of [LOCAL, "", "localhost", "example.org", "com.example.io", "es"]) {
    for (const lengua of ["es", "es-MX", "ES-es", "ca", "gl-ES", "eu"]) assert.equal(elegirIdioma("", null, dominio, lengua), "es", dominio + " " + lengua);
    for (const lengua of ["en-US", "fr", "de-DE", "est"]) assert.equal(elegirIdioma("", "otro", dominio, lengua), "en", dominio + " " + lengua);
  }
  assert.equal(elegirIdioma("", null, LOCAL, undefined), "es");
});

test("cada traducción conserva los datos de la plantilla", () => {
  const huecos = texto => [...texto.matchAll(/\{\w+\}/g)].map(m => m[0]).sort();
  for (const [es, en] of Object.entries(INGLES)) {
    assert.ok(en, es);
    assert.deepEqual(huecos(en), huecos(es), es);
  }
});

test("traduce plantillas y mensajes compuestos sin tocar los datos del usuario", async () => {
  const es = await enIdioma("es"), en = await enIdioma("en");
  assert.equal(es.html.lang, "es");
  assert.equal(es.boton["aria-label"], "EN · English");
  assert.equal(en.html.lang, "en");
  assert.equal(en.boton["aria-label"], "ES · Español");
  const mensaje = "Falta la vista Oeste de Sala Norte.";
  assert.equal(es.traducir(mensaje), mensaje);
  assert.equal(en.traducir(mensaje), "The West view of Sala Norte is missing.");
  assert.equal(en.traducir("Falta la vista p1/90"), "Missing view p1/90");
  assert.equal(en.traducir("Falta Norte"), "North is missing");
  assert.equal(en.traducir("Posición 12"), "Position 12");
  assert.equal(en.traducir("Foto vertical (600 × 900). Repite la toma con el móvil en horizontal. Consulta la guía de captura."),
    "Portrait photo (600 × 900). Retake it with the phone in landscape. See the capture guide.");
  assert.equal(en.traducir("Mensaje desconocido de prueba"), "Mensaje desconocido de prueba");
  assert.equal(en.traducir("constructor"), "constructor");
  assert.equal(en.t("Inicio · {nombre} / {rumbo}", { nombre: "Norte $& {rumbo}", rumbo: "Sur" }), "Start · Norte $& {rumbo} / South");
  assert.equal(es.t("Inicio · {nombre} / {rumbo}", { nombre: "Patio", rumbo: "Sur" }), "Inicio · Patio / Sur");
});

test("los textos fijos de las dos páginas tienen traducción", async () => {
  const propios = new Set(["Invisible Engine", "Studio", "EN", "English", "EN · English", "150 ms", "0"]);
  for (const archivo of ["index.html", "studio/index.html"]) {
    const html = (await leer(archivo)).replace(/<(style|script|title)[\s\S]*?<\/\1>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "");
    const textos = html.split(/<[^>]+>/).map(compactar).filter(texto => /\p{L}/u.test(texto));
    const atributos = [...html.matchAll(/ (?:aria-label|placeholder|title)="([^"]+)"/g)].map(m => m[1]);
    assert.ok(textos.length > 20);
    for (const texto of [...textos, ...atributos]) assert.ok(propios.has(texto) || INGLES[texto], archivo + ": " + texto);
  }
});

test("los textos que escriben las páginas y los mensajes de los módulos tienen traducción", async () => {
  const [studio, visor] = await Promise.all(["studio/index.html", "visor.ts"].map(leer));
  for (const codigo of [studio, visor]) {
    // Los literales de t(…), traducir(…), anunciar(…) y render(…); en t(a?'x':'y') cuentan los dos.
    const llamadas = [...codigo.matchAll(/\b(?:t|traducir|anunciar|render)\((?:[^'"()]|\([^()]*\))*?(?:'([^']+)'(?::'([^']+)')?|"([^"]+)")/g)];
    assert.ok(llamadas.length > 5);
    for (const [, a, b, c] of llamadas) for (const texto of [a, b, c]) if (texto) assert.ok(INGLES[texto], texto);
  }
  const { traducir } = await enIdioma("en");
  let revisados = 0;
  for (const archivo of ["motor.ts", "studio/proyecto.ts", "studio/exportar.ts", "studio/edicion.ts", "studio/autoguardado.ts"]) {
    const codigo = (await leer(archivo)).replace(/new Error\("(?:Posición o dirección inexistente|Posición inexistente)"\)/g, "");
    // Cada mensaje es una suma de textos y datos: se compone con «Norte» o «7» en lugar de los datos.
    const expresiones = archivo === "studio/autoguardado.ts"
      ? [...codigo.slice(codigo.indexOf("const MENSAJES"), codigo.indexOf("};", codigo.indexOf("const MENSAJES"))).matchAll(/"[^"]{20,}"/g)].map(m => m[0])
      : [...codigo.matchAll(/(?:Error\(|motivo: |mensaje: |return )\s*("[^"]*"(?:"[^"]*"|[^;}"])*?)(?:\s*\)?;|\s*\}|,\n)/g)].map(m => m[1]);
    for (const expresion of expresiones) {
      const mensaje = expresion.split(/("[^"]*")/).map(parte =>
        parte.startsWith('"') ? parte.slice(1, -1) : /RUMBOS/.test(parte) ? "Norte" : /\w/.test(parte) ? "7" : "").join("");
      if (!/\p{L}{3,} /u.test(mensaje)) continue;
      revisados++;
      assert.notEqual(traducir(mensaje), mensaje, archivo + ": " + mensaje);
    }
  }
  assert.ok(revisados > 60, String(revisados));
});
