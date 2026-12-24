// Pruebas del visor en Chromium: npm run test:navegador
// La extensión .navegador.mjs las deja fuera de `node --test` y de `npm run check`.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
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
  const contexto = await navegador.newContext({ locale: "es-ES", viewport: { width: 1000, height: 900 }, ...opciones });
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

test("Visor: móvil sin desbordamiento, escena 16/9 y minimapa fuera de la foto", async t => {
  for (const ancho of [320, 390, 850]) {
    const { pagina, errores } = await abrir(t, {
      ruta: "/index.html?escenario=escenarios/galeria/escenario.json",
      viewport: { width: ancho, height: 844 }
    });
    await estadoEs(pagina, "Umbral · Norte");
    const medidas = await pagina.evaluate(() => {
      const visor = document.querySelector(".visor").getBoundingClientRect();
      const mapa = document.getElementById("map").getBoundingClientRect();
      return {
        documento: document.documentElement.scrollWidth,
        cuerpo: document.body.scrollWidth,
        ventana: innerWidth,
        ratio: visor.width / visor.height,
        visorAbajo: visor.bottom,
        visorDerecha: visor.right,
        mapaArriba: mapa.top,
        mapaIzquierda: mapa.left
      };
    });
    assert.ok(medidas.documento <= medidas.ventana && medidas.cuerpo <= medidas.ventana,
      "sin desbordamiento a " + ancho + ": " + JSON.stringify(medidas));
    assert.ok(Math.abs(medidas.ratio - 16 / 9) < 0.04,
      "escena 16/9 a " + ancho + ": " + medidas.ratio);
    if (ancho <= 850) {
      assert.ok(medidas.mapaArriba >= medidas.visorAbajo - 1, "minimapa fuera de la foto a " + ancho);
    } else {
      assert.ok(medidas.mapaIzquierda >= medidas.visorDerecha - 1, "minimapa al lado en escritorio");
    }
    await pagina.click("#toggle");
    assert.equal(await pagina.isVisible("#map"), false);
    assert.equal(await pagina.getAttribute("#toggle", "aria-expanded"), "false");
    assert.equal(await pagina.textContent("#toggle"), "Mostrar minimapa");
    const oculto = await pagina.evaluate(() => ({
      documento: document.documentElement.scrollWidth,
      ventana: innerWidth
    }));
    assert.ok(oculto.documento <= oculto.ventana, "sin desbordamiento con minimapa oculto a " + ancho);
    await pagina.click("#toggle");
    assert.equal(await pagina.isVisible("#map"), true);
    assert.deepEqual(errores, []);
  }
});

test("Visor: selector de archivo y estado de error con la marca y sin desbordamiento", async t => {
  const { pagina, errores } = await abrir(t, { ruta: "/index.html?abrir", viewport: { width: 390, height: 844 } });
  assert.equal(await pagina.isVisible("#selector"), true);
  await pagina.setInputFiles("#archivo", {
    name: "escenario.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}")
  });
  await errorAlAbrir(pagina);
  assert.equal(await pagina.evaluate(() => document.getElementById("estado").classList.contains("error")), true);
  const medidas = await pagina.evaluate(() => ({
    documento: document.documentElement.scrollWidth,
    ventana: innerWidth
  }));
  assert.ok(medidas.documento <= medidas.ventana, JSON.stringify(medidas));
  assert.deepEqual(errores, []);
});

test("Visor: la foto no se recorta y los mandos disponibles destacan", async t => {
  const { pagina, errores } = await abrir(t);
  await pagina.locator(".mandos button:enabled").first().waitFor();
  const estilos = await pagina.evaluate(() => ({
    base: getComputedStyle(document.getElementById("base")).objectFit,
    overlay: getComputedStyle(document.getElementById("overlay")).objectFit,
    disponible: getComputedStyle(document.querySelector(".mandos button:enabled")).backgroundColor
  }));
  // Las cartelas se colocan en porcentajes de la imagen completa.
  assert.deepEqual(estilos, { base: "fill", overlay: "fill", disponible: "rgb(245, 211, 78)" });
  assert.deepEqual(errores, []);
});

test("El visor cambia de idioma sin perder la posición", async t => {
  const { pagina, errores } = await abrir(t);
  const girar = pagina.locator('button[data-key="ArrowRight"]').first();
  await pagina.waitForFunction(() => !document.querySelector('button[data-key="ArrowRight"]').disabled);
  await girar.click();
  await pagina.waitForFunction(() => / · Este$/.test(document.getElementById("estado").textContent));
  await pagina.click("#toggle");
  await pagina.click("#idioma");
  assert.match(await pagina.locator("#estado").textContent(), / · East$/);
  assert.match(await pagina.locator("#base").getAttribute("alt"), /^View from .+ facing east$/);
  assert.equal(await girar.textContent(), "Turn →");
  assert.equal(await pagina.locator("#toggle").textContent(), "Show minimap");
  assert.match(await pagina.locator("#first").textContent(), /^First view · /);
  assert.equal(await pagina.evaluate(() => document.documentElement.lang), "en");
  await pagina.click("#idioma");
  assert.match(await pagina.locator("#estado").textContent(), / · Este$/);
  assert.equal(await pagina.locator("#toggle").textContent(), "Mostrar minimapa");
  assert.deepEqual(errores, []);
});

test("El visor muestra en inglés los errores al abrir un escenario", async t => {
  const { pagina } = await abrir(t, { ruta: "/index.html?abrir", locale: "en-US" });
  assert.equal(await pagina.locator("#estado").textContent(), "Select the scenario exported from Studio.");
  await pagina.locator("#archivo").setInputFiles({ name: "a.json", mimeType: "application/json", buffer: Buffer.from('{"version":2}') });
  await pagina.waitForFunction(() => /^Error loading the scenario: /.test(document.getElementById("estado").textContent));
  assert.equal(await pagina.locator("#estado").textContent(), "Error loading the scenario: Invalid field titulo");
  await pagina.click("#idioma");
  assert.equal(await pagina.locator("#estado").textContent(), "Error al cargar el escenario: Campo titulo inválido");
});

test("El dominio decide el idioma de la primera visita y el botón sigue mandando", async t => {
  const conDominios = await chromium.launch({ args: ["--host-resolver-rules=MAP *.example.com 127.0.0.1, MAP *.example.es 127.0.0.1"] });
  t.after(() => conDominios.close());
  const puerto = new URL(origen).port;
  for (const [dominio, locale, idioma, otro] of [["engine.example.com", "es-ES", "en", "es"], ["engine.example.es", "en-US", "es", "en"]]) {
    const pagina = await conDominios.newPage({ locale });
    for (const ruta of ["/index.html", "/studio/index.html"]) {
      await pagina.goto("http://" + dominio + ":" + puerto + ruta);
      assert.equal(await pagina.evaluate(() => document.documentElement.lang), idioma, dominio + ruta);
    }
    await pagina.click("#idioma");
    await pagina.reload();
    assert.equal(await pagina.evaluate(() => document.documentElement.lang), otro, dominio);
  }
});

test("La portada del visor lleva a Studio; un escenario compartido, no", async t => {
  for (const ancho of [1440, 390, 320]) {
    const { pagina } = await abrir(t, { viewport: { width: ancho, height: 844 } });
    const boton = pagina.getByRole("link", { name: "Crear con Studio" });
    await boton.waitFor();
    assert.ok((await boton.boundingBox()).height >= 44);
    assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, String(ancho));
    await boton.click();
    await pagina.waitForURL("**/studio/index.html");
    assert.match(await pagina.title(), /Studio/);
  }
  const selector = await abrir(t, { ruta: "/index.html?abrir" });
  assert.equal(await selector.pagina.locator("#studio").isVisible(), true);
  const compartido = await abrir(t, { ruta: "/index.html?escenario=escenarios/galeria/escenario.json" });
  assert.equal(await compartido.pagina.locator("#studio").isVisible(), false);
});

// Todo lo que se lee en el visor, también para un lector de pantalla.
const textosDelVisor = pagina => pagina.evaluate(() => {
  const textos = [document.title];
  const recorrido = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (recorrido.nextNode()) if (!recorrido.currentNode.parentElement.closest("script,#idioma")) textos.push(recorrido.currentNode.data);
  for (const elemento of document.querySelectorAll("[aria-label],[title],[alt]")) {
    if (elemento.id !== "idioma") for (const a of ["aria-label", "title", "alt"]) textos.push(elemento.getAttribute(a) ?? "");
  }
  return textos.join("\n");
});

test("Los ejemplos se ven enteros en inglés y vuelven al español sin recargar", async t => {
  for (const [ejemplo, titulo, lugares, inicio] of [
    ["sala", "Room tour", ["Entrance", "Hall", "East wing", "Painting", "West wing"], ["Entrance", "Entrada"]],
    ["galeria", "Green gallery", ["Threshold", "Corner", "Viewpoint"], ["Threshold", "Umbral"]]
  ]) {
    const { pagina, errores } = await abrir(t, { ruta: "/index.html?escenario=escenarios/" + ejemplo + "/escenario.json", locale: "en-US" });
    await estadoEs(pagina, inicio[0] + " · North");
    assert.equal(await pagina.textContent("h1"), titulo);
    assert.equal(await pagina.title(), titulo + " · Invisible Engine");
    assert.deepEqual((await pagina.locator("#nodes text").allTextContents()).sort(), [...lugares].sort());
    assert.match(await pagina.locator("#base").getAttribute("alt"), new RegExp("^View from " + inicio[0] + " facing north$"));
    const manifiesto = await pagina.evaluate(ruta => fetch(ruta).then(r => r.json()), "escenarios/" + ejemplo + "/escenario.json");
    const originales = [manifiesto.titulo, ...Object.values(manifiesto.nodos).map(n => n.nombre), ...(manifiesto.cartelas ?? []).flatMap(c => [c.titulo, c.texto])];
    const encimados = await pagina.evaluate(() => {
      const cajas = [...document.querySelectorAll("#nodes text")].map(e => [e.textContent, e.getBoundingClientRect()]);
      return cajas.flatMap(([a, x], i) => cajas.slice(i + 1)
        .filter(([, y]) => x.left < y.right + 3 && y.left < x.right + 3 && x.top < y.bottom && y.top < x.bottom).map(([b]) => a + "/" + b));
    });
    assert.deepEqual(encimados, []);
    const visibles = await textosDelVisor(pagina);
    for (const original of originales) assert.ok(!visibles.includes(original), original);

    await pagina.click("#idioma");
    await estadoEs(pagina, inicio[1] + " · Norte");
    assert.equal(await pagina.textContent("h1"), manifiesto.titulo);
    assert.equal(await pagina.title(), manifiesto.titulo + " · Invisible Engine");
    assert.deepEqual(await pagina.locator("#nodes text").allTextContents(), Object.values(manifiesto.nodos).map(n => n.nombre));
    assert.deepEqual(errores, []);
  }
});

test("La cartela del ejemplo se lee en inglés", async t => {
  const { pagina } = await abrir(t, { locale: "en-US" });
  await estadoEs(pagina, "Entrance · North");
  for (const lugar of ["Hall", "Painting"]) {
    await pagina.keyboard.press("ArrowUp");
    await estadoEs(pagina, lugar + " · North");
  }
  await pagina.getByRole("button", { name: "Study in red" }).click();
  assert.equal(await pagina.textContent("#obraTitulo"), "Study in red");
  assert.match(await pagina.textContent("#textoCartela"), /^Two planes of colour /);
});

test("Un escenario propio se muestra como se escribió, aunque use las mismas palabras", async t => {
  const { pagina } = await abrir(t, {
    ruta: "/index.html?escenario=escenarios/propio/escenario.json", locale: "en-US",
    preparar: p => p.route("**/escenarios/propio/**", ruta => ruta.fulfill({
      path: fileURLToPath(new URL("../../visor/escenarios/sala/" + new URL(ruta.request().url()).pathname.split("/propio/")[1], import.meta.url))
    }))
  });
  await estadoEs(pagina, "Entrada · North");
  assert.equal(await pagina.textContent("h1"), "Recorrido por la sala");
});

test("Un recorrido con fotos de muchas posiciones conserva los nombres en el plano", async t => {
  const { pagina } = await abrir(t);
  const nodos = {};
  for (let i = 0; i < 45; i++) {
    nodos["n" + i] = { nombre: "Lugar " + i, xy: [i % 9, Math.floor(i / 9)], vistas: { 0: PIXEL, 90: PIXEL, 180: PIXEL, 270: PIXEL }, salidas: {} };
  }
  await pagina.goto(origen + "/index.html?abrir");
  await pagina.locator("#archivo").setInputFiles({ name: "a.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, titulo: "Grande", inicio: { nodo: "n0", rumbo: 0 }, nodos })) });
  await pagina.waitForFunction(() => document.getElementById("estado").textContent === "Lugar 0 · Norte");
  assert.equal(await pagina.locator("#nodes text").count(), 45);
  assert.equal(await pagina.evaluate(() => [...document.querySelectorAll("#nodes text")].every(r => getComputedStyle(r).display !== "none")), true);
});
