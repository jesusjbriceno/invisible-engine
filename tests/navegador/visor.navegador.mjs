// Pruebas del visor en Chromium: npm run test:navegador
// La extensión .navegador.mjs las deja fuera de `node --test` y de `npm run check`.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { crearServidor } from "../../servir-visor.mjs";

const PIXEL = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"/>');
const ERROR_CARGA = "Error de carga. Puedes reintentar el paso.";
const manifiesto = titulo => JSON.stringify({
  version: 1, vistasParciales: true, titulo, inicio: { nodo: "a", rumbo: 0 },
  nodos: { a: { nombre: "Única", xy: [0, 0], salidas: {}, vistas: { 0: PIXEL } } }
});

let navegador, local, externo, origen, origenExterno;
const escuchar = servidor => new Promise(resolve => {
  servidor.listen(0, "127.0.0.1", () => resolve("http://127.0.0.1:" + servidor.address().port));
});

before(async () => {
  externo = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(manifiesto("Escenario ajeno"));
  });
  origenExterno = await escuchar(externo);
  const visor = crearServidor({ env: {} });
  local = http.createServer((req, res) => {
    if (req.url !== "/redirige.json") return visor.emit("request", req, res);
    res.writeHead(302, { Location: origenExterno + "/escenario.json" });
    res.end();
  });
  origen = await escuchar(local);
  navegador = await chromium.launch();
});

after(async () => {
  await navegador?.close();
  for (const servidor of [local, externo]) {
    servidor?.closeAllConnections();
    servidor?.close();
  }
});

async function abrir(t, { ruta = "/index.html", preparar, ...opciones } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: 1000, height: 900 }, ...opciones });
  t.after(() => contexto.close());
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(10_000);
  const errores = [];
  pagina.on("pageerror", error => errores.push(error.message));
  await preparar?.(pagina);
  await pagina.goto(ruta.startsWith("file:") ? ruta : origen + ruta);
  return { pagina, errores };
}

// El paso termina cuando algún control vuelve a estar activo.
const estadoEs = (pagina, texto) => pagina.waitForFunction(
  esperado => document.getElementById("estado").textContent === esperado &&
    document.querySelector("button[data-key]:enabled") !== null, texto);
const errorAlAbrir = async pagina => {
  await pagina.waitForFunction(() => document.getElementById("estado").textContent.startsWith("Error al cargar"));
  return pagina.textContent("#estado");
};
const marcador = pagina => pagina.getAttribute("#marker", "transform");
const activos = pagina => pagina.$$eval("button[data-key]:enabled", bs => bs.map(b => b.getAttribute("data-key")));
const imagen = pagina => pagina.$eval("#base", img => img.src.split("/").at(-1));

test("Sala: recorrido con teclado y botones, bloqueo y vuelta atrás", async t => {
  const { pagina, errores } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  assert.equal(await pagina.title(), "Recorrido por la sala · Invisible Engine");
  assert.deepEqual(await activos(pagina), ["ArrowUp", "ArrowLeft", "ArrowRight"]);
  const inicial = await marcador(pagina);

  await pagina.keyboard.press("ArrowDown"); // bloqueado: no hay salida al sur
  assert.equal(await pagina.textContent("#estado"), "Entrada · Norte");

  await pagina.keyboard.press("ArrowUp");
  await estadoEs(pagina, "Centro · Norte");
  assert.equal(await imagen(pagina), "centro-0.svg");
  assert.notEqual(await marcador(pagina), inicial);
  await pagina.click('[data-key="ArrowRight"]');
  await estadoEs(pagina, "Centro · Este");
  assert.match(await marcador(pagina), /rotate\(90\)$/);
  await pagina.keyboard.press("ArrowLeft");
  await estadoEs(pagina, "Centro · Norte");
  await pagina.keyboard.press("e");
  await estadoEs(pagina, "Ala este · Norte");
  await pagina.keyboard.press("Q");
  await estadoEs(pagina, "Centro · Norte");
  await pagina.keyboard.press("ArrowDown");
  await estadoEs(pagina, "Entrada · Norte");
  assert.equal(await marcador(pagina), inicial);
  assert.equal(await pagina.$eval("#overlay", o => o.hidden), true);
  assert.deepEqual(errores, []);
});

test("Galería: recorrido completo de ida y vuelta", async t => {
  const { pagina, errores } = await abrir(t, { ruta: "/index.html?escenario=escenarios/galeria/escenario.json" });
  await estadoEs(pagina, "Umbral · Norte");
  for (const [tecla, estado] of [
    ["ArrowUp", "Esquina · Norte"], ["ArrowRight", "Esquina · Este"], ["ArrowUp", "Mirador · Este"],
    ["ArrowDown", "Esquina · Este"], ["ArrowLeft", "Esquina · Norte"], ["ArrowDown", "Umbral · Norte"]
  ]) {
    await pagina.keyboard.press(tecla);
    await estadoEs(pagina, estado);
  }
  assert.deepEqual(errores, []);
});

test("Una acción durante otra se ignora", async t => {
  const { pagina } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.evaluate(() => {
    for (const key of ["ArrowUp", "ArrowRight"]) {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
  });
  await estadoEs(pagina, "Centro · Norte");
  await pagina.waitForTimeout(400);
  assert.equal(await pagina.textContent("#estado"), "Centro · Norte");
});

test("Giro con vista intermedia a 45°", async t => {
  const { pagina } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.evaluate(() => {
    window.vistas = [];
    const base = document.getElementById("base");
    new MutationObserver(() => window.vistas.push(base.src.split("/").at(-1)))
      .observe(base, { attributes: true, attributeFilter: ["src"] });
  });
  await pagina.selectOption("#modo", "mid");
  await pagina.click('[data-key="ArrowRight"]');
  await estadoEs(pagina, "Entrada · Este");
  assert.deepEqual(await pagina.evaluate(() => window.vistas), ["entrada-45.svg", "entrada-90.svg"]);
});

test("Un fallo de carga conserva la posición y permite reintentar", async t => {
  const { pagina, errores } = await abrir(t, { preparar: p => p.route("**/centro-0.svg", r => r.abort()) });
  await estadoEs(pagina, "Entrada · Norte");
  const inicial = await marcador(pagina);
  await pagina.keyboard.press("ArrowUp");
  await estadoEs(pagina, "Entrada · Norte · " + ERROR_CARGA);
  assert.equal(await marcador(pagina), inicial);
  assert.equal(await imagen(pagina), "entrada-0.svg");
  assert.equal(await pagina.$eval("#overlay", o => o.hidden), true);
  await pagina.unroute("**/centro-0.svg");
  await pagina.keyboard.press("ArrowUp");
  await estadoEs(pagina, "Centro · Norte");
  assert.deepEqual(errores, []);
});

test("Un fallo de la vista intermedia no deja el giro a medias", async t => {
  const { pagina } = await abrir(t, { preparar: p => p.route("**/entrada-45.svg", r => r.abort()) });
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.selectOption("#modo", "mid");
  await pagina.click('[data-key="ArrowRight"]');
  await estadoEs(pagina, "Entrada · Norte · " + ERROR_CARGA);
  assert.equal(await imagen(pagina), "entrada-0.svg");
  await pagina.selectOption("#modo", "sweep");
  await pagina.click('[data-key="ArrowRight"]');
  await estadoEs(pagina, "Entrada · Este");
});

test("Errores al abrir: manifiesto ausente y primera imagen rota", async t => {
  const ausente = await abrir(t, { ruta: "/index.html?escenario=no-existe.json" });
  assert.equal(await errorAlAbrir(ausente.pagina), "Error al cargar el escenario: Manifiesto HTTP 404");
  const rota = await abrir(t, { preparar: p => p.route("**/entrada-0.svg", r => r.abort()) });
  await errorAlAbrir(rota.pagina);
  assert.deepEqual(await activos(rota.pagina), []);
});

test("Rechaza manifiestos de otro origen, también tras una redirección", async t => {
  const estadoFinal = async (ruta, opciones) => {
    const { pagina } = await abrir(t, { ruta, ...opciones });
    const estado = await errorAlAbrir(pagina);
    assert.equal(await pagina.textContent("h1"), "Invisible Engine");
    return estado;
  };
  const directo = "/index.html?escenario=" + encodeURIComponent(origenExterno + "/escenario.json");
  assert.match(await estadoFinal(directo), /Escenario fuera del mismo origen/);
  // Con la CSP del servidor, el navegador corta la redirección.
  await estadoFinal("/index.html?escenario=redirige.json");
  // Sin CSP (otro servidor), lo rechaza el propio visor.
  assert.match(await estadoFinal("/index.html?escenario=redirige.json", { bypassCSP: true }), /Escenario fuera del mismo origen/);
});

test("Cartela: se abre en su vista y bloquea la navegación mientras está abierta", async t => {
  const { pagina } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  assert.equal(await pagina.isVisible(".obra"), false);
  await pagina.keyboard.press("ArrowUp");
  await estadoEs(pagina, "Centro · Norte");
  await pagina.keyboard.press("ArrowUp");
  await estadoEs(pagina, "Cuadro · Norte");
  await pagina.click(".obra");
  assert.equal(await pagina.textContent("#obraTitulo"), "Estudio en rojo");
  await pagina.keyboard.press("ArrowRight");
  await pagina.waitForTimeout(300);
  assert.equal(await pagina.textContent("#estado"), "Cuadro · Norte");
  await pagina.click("#cartela button");
  await pagina.keyboard.press("ArrowRight");
  await estadoEs(pagina, "Cuadro · Este");
  assert.equal(await pagina.isVisible(".obra"), false);
});

test("Táctil: deslizar gira y avanza", async t => {
  const { pagina } = await abrir(t, { hasTouch: true });
  await estadoEs(pagina, "Entrada · Norte");
  const cdp = await pagina.context().newCDPSession(pagina);
  const caja = await pagina.locator(".visor").boundingBox();
  const x = caja.x + caja.width / 2, y = caja.y + caja.height / 2;
  const deslizar = async (dx, dy) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y: y + dy }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await deslizar(0, -80);
  await estadoEs(pagina, "Centro · Norte");
  await deslizar(80, 5);
  await estadoEs(pagina, "Centro · Este");
  await pagina.waitForFunction(() => document.getElementById("latency").textContent.startsWith("escena · Gesto"));
  await deslizar(10, 5); // demasiado corto
  await pagina.waitForTimeout(300);
  assert.equal(await pagina.textContent("#estado"), "Centro · Este");
});

test("Medir 20 vueltas termina en la misma vista y devuelve los controles", async t => {
  const { pagina } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.$eval("#dur", d => { d.value = "100"; d.dispatchEvent(new Event("input")); });
  await pagina.click("#metrics summary");
  await pagina.click("#run");
  assert.deepEqual(await activos(pagina), []);
  await pagina.waitForFunction(
    () => /Vueltas 1–20|interrumpida/.test(document.getElementById("memory").textContent), null, { timeout: 60_000 });
  assert.match(await pagina.textContent("#memory"), /Vuelta 20\/20 · \d+ vistas en caché .*Vueltas 1–20: caché \d+–\d+ vistas/);
  await estadoEs(pagina, "Entrada · Norte");
});

test("Abre un escenario exportado desde un archivo local", async t => {
  const { pagina, errores } = await abrir(t, { ruta: "/index.html?abrir" });
  const elegir = texto => pagina.setInputFiles("#archivo",
    { name: "escenario.json", mimeType: "application/json", buffer: Buffer.from(texto) });
  await elegir("{}");
  await errorAlAbrir(pagina);
  await elegir(manifiesto("Escenario propio"));
  await pagina.waitForFunction(() => document.getElementById("estado").textContent === "Única · Norte");
  assert.equal(await pagina.textContent("h1"), "Escenario propio");
  assert.equal(await pagina.isVisible("#selector"), false);
  assert.deepEqual(errores, []);
});

test("Studio arranca sin errores por HTTP y como archivo local", async t => {
  const studio = new URL("../../visor/studio/index.html", import.meta.url);
  const titulo = /<title>([^<]*)/.exec(await readFile(studio, "utf8"))[1];
  for (const ruta of ["/studio/index.html", studio.href]) {
    const { pagina, errores } = await abrir(t, { ruta });
    assert.equal(await pagina.title(), titulo);
    assert.deepEqual(errores, []);
  }
});
