// La web construida, servida como GitHub Pages: bajo una subruta y sin cabeceras de seguridad.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { construirRedireccion } from "../../scripts/construir-redireccion.mjs";
import { construirWeb } from "../../scripts/construir-web.mjs";
import { crearGlbV2, escenarioBase } from "./v2-ayuda.mjs";

const BASE = "/invisible-engine/";
const TIPOS = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".webmanifest": "application/manifest+json", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8", ".glb": "model/gltf-binary"
};
let destino, servidor, navegador, origen, sitioActual, cacheHttp = "public, max-age=3600";

before(async () => {
  destino = await mkdtemp(path.join(os.tmpdir(), "web-navegador-"));
  await construirWeb({ destino });
  sitioActual = destino;
  servidor = http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      if (pathname === "/estado") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end('<!doctype html><meta charset="utf-8"><title>estado</title>');
        return;
      }
      if (!pathname.startsWith(BASE)) throw Error();
      const ruta = pathname.slice(BASE.length);
      const archivo = path.join(sitioActual, ruta === "" || ruta.endsWith("/") ? ruta + "index.html" : ruta);
      const datos = await readFile(archivo);
      res.writeHead(200, {
        "Content-Type": TIPOS[path.extname(archivo)] ?? "application/octet-stream",
        "Cache-Control": cacheHttp
      });
      res.end(datos);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
  origen = "http://127.0.0.1:" + servidor.address().port;
  navegador = await chromium.launch();
});

after(async () => {
  await navegador?.close();
  servidor?.closeAllConnections();
  servidor?.close();
  if (destino) await rm(destino, { recursive: true, force: true });
});

async function nuevoContexto(t) {
  const contexto = await navegador.newContext({ locale: "es-ES" });
  t.after(() => contexto.close());
  return contexto;
}

async function nuevaPagina(t, contexto) {
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(10_000);
  const errores = [];
  pagina.on("pageerror", error => errores.push(error.message));
  // Incluye los bloqueos de la política de seguridad y los recursos ausentes.
  pagina.on("console", m => {
    if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico")) errores.push(m.text());
  });
  t.after(() => pagina.close().catch(() => {}));
  return { pagina, errores };
}

async function abrir(t, ruta) {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await nuevaPagina(t, contexto);
  await pagina.goto(origen + BASE + ruta);
  return { pagina, errores, contexto };
}

// waitForFunction da por buena cualquier promesa; aquí se espera su resultado.
async function esperar(pagina, condicion, argumento) {
  const limite = Date.now() + 10_000;
  while (!await pagina.evaluate(condicion, argumento)) {
    assert.ok(Date.now() < limite, "tiempo de espera agotado");
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

const esperarServiceWorker = pagina =>
  esperar(pagina, async () => {
    const registro = await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller && !!registro.active &&
      registro.active.state === "activated" && !registro.waiting && !registro.installing;
  });

const versionDe = sw => /const VERSION = "([^"]+)";/.exec(sw)?.[1];

for (const [nombre, ruta] of [["sala", ""], ["galería", "?escenario=escenarios/galeria/escenario.json"]]) {
  test(`Web: la ${nombre} se recorre bajo la subruta`, async t => {
    const { pagina, errores } = await abrir(t, ruta);
    const avanzar = pagina.locator('button[data-key="ArrowUp"]:enabled');
    await avanzar.waitFor();
    const inicial = await pagina.getAttribute("#marker", "transform");
    await avanzar.click();
    await pagina.waitForFunction(antes => document.getElementById("marker").getAttribute("transform") !== antes, inicial);
    assert.deepEqual(errores, []);
  });
}

test("Web: Studio arranca y la política bloquea scripts ajenos", async t => {
  const { pagina, errores } = await abrir(t, "studio/");
  assert.equal(await pagina.evaluate(() => typeof ProyectoStudio), "object");
  assert.deepEqual(errores, []);
  const ejecutado = await pagina.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.ajeno = true";
    document.body.append(script);
    return window.ajeno === true;
  });
  assert.equal(ejecutado, false);
});

test("Web sin conexión: sala, galería y Studio tras la primera visita", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await nuevaPagina(t, contexto);
  await pagina.goto(origen + BASE);
  await esperarServiceWorker(pagina);
  await pagina.locator('button[data-key="ArrowUp"]:enabled').waitFor();

  await contexto.setOffline(true);

  await pagina.reload();
  const avanzarSala = pagina.locator('button[data-key="ArrowUp"]:enabled');
  await avanzarSala.waitFor();
  const inicial = await pagina.getAttribute("#marker", "transform");
  await avanzarSala.click();
  await pagina.waitForFunction(antes => document.getElementById("marker").getAttribute("transform") !== antes, inicial);

  await pagina.goto(origen + BASE + "?escenario=escenarios/galeria/escenario.json");
  await pagina.locator('button[data-key="ArrowUp"]:enabled').waitFor();

  await pagina.goto(origen + BASE + "studio/");
  await pagina.waitForFunction(() => typeof ProyectoStudio === "object");
  const fuenteSinRed = await pagina.evaluate(async () => {
    await document.fonts.ready;
    await document.fonts.load('16px "DM Sans Variable"', "Invisible Engine");
    return document.fonts.check('16px "DM Sans Variable"');
  });
  assert.equal(fuenteSinRed, true, "la fuente alojada sigue disponible sin conexión");
  assert.deepEqual(errores, []);
});

test("Web: las fuentes alojadas de la marca se cargan desde la web construida", async t => {
  const { pagina, errores } = await abrir(t, "studio/");
  const fuentes = await pagina.evaluate(async () => {
    await document.fonts.ready;
    const dm = await document.fonts.load('16px "DM Sans Variable"', "Invisible Engine Studio");
    const sg = await document.fonts.load('16px "Space Grotesk Variable"', "Invisible Engine Studio");
    return {
      dm: document.fonts.check('16px "DM Sans Variable"'),
      sg: document.fonts.check('16px "Space Grotesk Variable"'),
      dmCargadas: dm.length,
      sgCargadas: sg.length,
      woff2: performance.getEntriesByType("resource").map(r => r.name).filter(n => n.endsWith(".woff2")).sort(),
      cuerpo: getComputedStyle(document.body).fontFamily,
      titulo: getComputedStyle(document.querySelector(".marca")).fontFamily
    };
  });
  assert.equal(fuentes.dm, true);
  assert.equal(fuentes.sg, true);
  assert.equal(fuentes.dmCargadas, 1);
  assert.equal(fuentes.sgCargadas, 1);
  assert.equal(fuentes.woff2.length, 2, JSON.stringify(fuentes.woff2));
  assert.ok(fuentes.woff2.some(url => url.includes("dm-sans-latin-wght-normal.woff2")));
  assert.ok(fuentes.woff2.some(url => url.includes("space-grotesk-latin-wght-normal.woff2")));
  assert.match(fuentes.cuerpo, /DM Sans Variable/);
  assert.match(fuentes.titulo, /Space Grotesk Variable/);
  assert.deepEqual(errores, []);
});

test("Web sin conexión: Studio restaura el borrador guardado automáticamente", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await nuevaPagina(t, contexto);
  await pagina.goto(origen + BASE + "studio/");
  await esperarServiceWorker(pagina);
  await pagina.waitForFunction(() => !document.body.inert);

  await pagina.locator("#title").fill("Borrador sin red");
  await pagina.locator("#title").press("Tab");
  await pagina.waitForFunction(() => document.getElementById("status").textContent.includes("Borrador guardado automáticamente"));

  await contexto.setOffline(true);
  await pagina.reload();
  await pagina.waitForFunction(() => document.getElementById("status").textContent.includes("Borrador restaurado"));
  assert.equal(await pagina.inputValue("#title"), "Borrador sin red");
  assert.equal(await pagina.evaluate(() => dirty), true);
  assert.deepEqual(errores, []);
});

test("Web: una actualización espera a cerrar las pestañas y conserva cachés de otros proyectos", async t => {
  const base = await mkdtemp(path.join(os.tmpdir(), "web-actualizacion-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const origenCopia = path.join(base, "origen");
  await cp(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "visor"), origenCopia, { recursive: true });
  const sitio1 = path.join(base, "sitio-1"), sitio2 = path.join(base, "sitio-2");
  await construirWeb({ origen: origenCopia, destino: sitio1 });
  const version1 = versionDe(await readFile(path.join(sitio1, "sw.js"), "utf8"));
  sitioActual = sitio1;
  t.after(() => { sitioActual = destino; });

  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await nuevaPagina(t, contexto);
  await pagina.goto(origen + BASE + "studio/");
  await esperarServiceWorker(pagina);
  assert.equal(await pagina.title(), "Invisible Engine · Studio");
  await pagina.evaluate(async () => {
    const cache = await caches.open("otro-proyecto-v1");
    await cache.put("/otro-proyecto/dato", new Response("conservar"));
    // Otra copia de esta misma web, en una subcarpeta del mismo dominio.
    await caches.open("invisible-engine-web-/invisible-engine/previa/@1");
  });

  const estudio = await readFile(path.join(origenCopia, "studio", "index.html"), "utf8");
  await writeFile(path.join(origenCopia, "studio", "index.html"),
    estudio.replace("<title>Invisible Engine · Studio</title>", "<title>Invisible Engine · Studio v2</title>"));
  const portada = await readFile(path.join(origenCopia, "index.html"), "utf8");
  await writeFile(path.join(origenCopia, "index.html"),
    portada.replace("<h1>Invisible Engine</h1>", "<h1>Invisible Engine v2</h1>"));
  await construirWeb({ origen: origenCopia, destino: sitio2 });
  const version2 = versionDe(await readFile(path.join(sitio2, "sw.js"), "utf8"));
  assert.notEqual(version2, version1);
  sitioActual = sitio2;

  await pagina.evaluate(() => navigator.serviceWorker.getRegistration("/invisible-engine/").then(r => r.update()));
  await esperar(pagina, async () => {
    const registro = await navigator.serviceWorker.getRegistration("/invisible-engine/");
    return !!(registro && registro.waiting);
  });
  assert.equal(await pagina.title(), "Invisible Engine · Studio");
  await pagina.reload();
  assert.equal(await pagina.title(), "Invisible Engine · Studio");
  const indiceConPestanaAbierta = await pagina.evaluate(() => fetch("index.html").then(r => r.text()));
  assert.doesNotMatch(indiceConPestanaAbierta, /Invisible Engine v2/);

  await pagina.close();
  const estado = await nuevaPagina(t, contexto);
  await estado.pagina.goto(origen + "/estado");
  await esperar(estado.pagina, async ({ nuevo, viejo }) => {
    const registro = await navigator.serviceWorker.getRegistration("/invisible-engine/");
    if (!registro || !registro.active || registro.waiting || registro.installing) return false;
    const claves = await caches.keys();
    const propia = "invisible-engine-web-/invisible-engine/@";
    return claves.includes(propia + nuevo) && !claves.includes(propia + viejo);
  }, { nuevo: version2, viejo: version1 });
  const cachesFinales = await estado.pagina.evaluate(async () => {
    const claves = await caches.keys();
    const cache = await caches.open("otro-proyecto-v1");
    const respuesta = await cache.match("/otro-proyecto/dato");
    return { claves, texto: respuesta ? await respuesta.text() : null };
  });
  assert.ok(cachesFinales.claves.includes("otro-proyecto-v1"));
  assert.ok(cachesFinales.claves.includes("invisible-engine-web-/invisible-engine/previa/@1"));
  assert.equal(cachesFinales.texto, "conservar");

  const nueva = await nuevaPagina(t, contexto);
  await nueva.pagina.goto(origen + BASE + "studio/");
  assert.equal(await nueva.pagina.title(), "Invisible Engine · Studio v2");
  assert.deepEqual(errores, []);
  assert.deepEqual(estado.errores, []);
  assert.deepEqual(nueva.errores, []);
});

test("Web: no se instala si falta un archivo o no es de la misma versión", async t => {
  const base = await mkdtemp(path.join(os.tmpdir(), "web-incompleta-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  t.after(() => { sitioActual = destino; });
  for (const caso of ["ausente", "antiguo"]) {
    const sitio = path.join(base, caso);
    await construirWeb({ destino: sitio });
    const archivo = path.join(sitio, "NOTICE");
    if (caso === "ausente") await rm(archivo);
    else await writeFile(archivo, "versión anterior");
    sitioActual = sitio;
    const { pagina } = await abrir(t, "studio/");
    const final = await pagina.evaluate(async () => {
      const registro = await navigator.serviceWorker.register("../sw.js", { scope: "../" });
      const sw = registro.installing ?? registro.waiting ?? registro.active;
      if (!sw) return "redundant";
      while (!["redundant", "activated"].includes(sw.state)) {
        await new Promise(resolve => sw.addEventListener("statechange", resolve, { once: true }));
      }
      return sw.state;
    }).catch(() => "redundant");
    assert.equal(final, "redundant", caso);
    assert.deepEqual(await pagina.evaluate(() => caches.keys()), [], caso);
    assert.equal(await pagina.evaluate(() => typeof ProyectoStudio), "object", caso);
  }
});

test("Web: volver a la versión en uso con un archivo ausente no pierde el modo sin conexión", async t => {
  const base = await mkdtemp(path.join(os.tmpdir(), "web-vuelta-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  t.after(() => { sitioActual = destino; });
  const origenNuevo = path.join(base, "origen"), nuevo = path.join(base, "nuevo"), roto = path.join(base, "roto");
  await cp(fileURLToPath(new URL("../../visor", import.meta.url)), origenNuevo, { recursive: true });
  await writeFile(path.join(origenNuevo, "visor.css"), "/* nueva */");
  await construirWeb({ origen: origenNuevo, destino: nuevo });
  await construirWeb({ destino: roto });
  await rm(path.join(roto, "NOTICE"));

  const { pagina, errores, contexto } = await abrir(t, "studio/");
  await esperarServiceWorker(pagina);
  for (const sitio of [nuevo, roto]) {
    sitioActual = sitio;
    await pagina.evaluate(async () => {
      const registro = await navigator.serviceWorker.getRegistration();
      await registro.update().catch(() => {});
      const sw = registro.installing;
      while (sw?.state === "installing") {
        await new Promise(resolve => sw.addEventListener("statechange", resolve, { once: true }));
      }
    });
  }
  await contexto.setOffline(true);
  await pagina.reload();
  await pagina.waitForFunction(() => typeof ProyectoStudio === "object");
  assert.deepEqual(errores.filter(error => !/404/.test(error)), []);
});

test("Web: la redirección no interrumpe Studio y, al volver, lleva a la dirección nueva", async t => {
  const redireccion = await mkdtemp(path.join(os.tmpdir(), "redireccion-"));
  t.after(async () => {
    sitioActual = destino;
    cacheHttp = "public, max-age=3600";
    await rm(redireccion, { recursive: true, force: true });
  });
  await construirRedireccion({ destino: redireccion, direccion: "https://engine.example.com" });
  // La caché HTTP retrasaría el cambio como mucho lo que dure; aquí se prueba el service worker.
  cacheHttp = "no-cache";

  const contexto = await nuevoContexto(t);
  await contexto.route("https://engine.example.com/**", ruta =>
    ruta.fulfill({ contentType: "text/html", body: "<title>nueva</title>" }));
  const { pagina } = await nuevaPagina(t, contexto);
  await pagina.goto(origen + BASE + "studio/");
  await esperarServiceWorker(pagina);

  sitioActual = redireccion;
  await pagina.evaluate(() => navigator.serviceWorker.getRegistration("/invisible-engine/").then(r => r.update()));
  await esperar(pagina, async () => !!(await navigator.serviceWorker.getRegistration("/invisible-engine/")).waiting);
  // Con la pestaña abierta, Studio sigue entero: también lo que se carga al recargar.
  await pagina.reload();
  assert.equal(await pagina.title(), "Invisible Engine · Studio");
  await pagina.close();

  const { pagina: vigia } = await nuevaPagina(t, contexto);
  await vigia.goto(origen + "/estado");
  await esperar(vigia, async () => !(await navigator.serviceWorker.getRegistration("/invisible-engine/")));
  assert.deepEqual(await vigia.evaluate(() => caches.keys()), []);

  for (const [antigua, nueva] of [["studio/", "/studio/"], ["?escenario=escenarios/galeria/escenario.json", "/?escenario=escenarios/galeria/escenario.json"]]) {
    await vigia.goto(origen + BASE + antigua, { waitUntil: "commit" }).catch(() => {});
    await vigia.waitForURL("https://engine.example.com" + nueva);
  }
});

test("Web: escena v2 bajo la CSP meta; el código 3D se guarda al pedirlo y no antes", async t => {
  const base = await mkdtemp(path.join(os.tmpdir(), "web-v2-"));
  t.after(async () => {
    sitioActual = destino;
    await rm(base, { recursive: true, force: true });
  });
  const origenCopia = path.join(base, "origen");
  await cp(fileURLToPath(new URL("../../visor", import.meta.url)), origenCopia, { recursive: true });
  await mkdir(path.join(origenCopia, "escenarios", "v2"), { recursive: true });
  await writeFile(path.join(origenCopia, "escenarios", "v2", "escenario.json"), JSON.stringify(escenarioBase()));
  await writeFile(path.join(origenCopia, "escenarios", "v2", "escena.glb"), await crearGlbV2());
  const sitio = path.join(base, "sitio");
  await construirWeb({ origen: origenCopia, destino: sitio });
  sitioActual = sitio;

  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await nuevaPagina(t, contexto);
  await pagina.goto(origen + BASE);
  await esperarServiceWorker(pagina);
  await pagina.locator('button[data-key="ArrowUp"]:enabled').waitFor();
  const codigo3dEnCache = () => pagina.evaluate(async () =>
    Boolean(await caches.match(new URL("escena3d.js", location.href).href)));
  assert.equal(await codigo3dEnCache(), false, "la visita con fotos no debe guardar el código 3D");
  assert.equal(await pagina.evaluate(async () =>
    Boolean(await caches.match(new URL("escenarios/v2/escena.glb", location.href).href))), false, "ni los modelos");

  await pagina.goto(origen + BASE + "?escenario=escenarios/v2/escenario.json");
  await pagina.waitForFunction(
    () => document.getElementById("estado").textContent === "Entrada · Norte" &&
      document.querySelector("button[data-key]:enabled") !== null);
  assert.equal(await pagina.getAttribute("#escena3d", "aria-label"), "Vista desde Entrada hacia el norte");
  await esperar(pagina, async () => await caches.match(new URL("escena3d.js", location.href).href));
  assert.equal(await codigo3dEnCache(), true);
  assert.deepEqual(errores, []);

  await contexto.setOffline(true);
  const disponible = await pagina.evaluate(async () => (await fetch("escena3d.js")).ok);
  assert.equal(disponible, true, "el código 3D queda disponible sin conexión tras la primera visita");
  assert.equal(await pagina.evaluate(async () => (await fetch("escenarios/v2/escena.glb")).ok), true, "y el modelo visitado");
});
