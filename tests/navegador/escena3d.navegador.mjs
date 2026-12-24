// Pruebas del visor 3D con una escena v2 mínima generada en la prueba.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { cspDeHtml } from "../../servir-visor.mjs";
import { crearGlbV2, escenarioBase } from "./v2-ayuda.mjs";

const VISOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../visor");
const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2",
  ".glb": "model/gltf-binary"
};

let navegador, servidor, origen, baseTemporal, cspBase, glbLento = null;

before(async () => {
  baseTemporal = await mkdtemp(path.join(os.tmpdir(), "escena3d-navegador-"));
  const glb = await crearGlbV2();
  const escenas = path.join(baseTemporal, "escenas");
  const densa = escenarioBase();
  densa.titulo = "Escena densa";
  densa.nodos = {};
  for (let i = 0; i < 45; i++) {
    densa.nodos["p" + i] = {
      nombre: i === 0 ? "Entrada" : "Nodo " + i,
      xy: [i % 9, Math.floor(i / 9)],
      salidas: i + 1 < 45 && (i + 1) % 9 !== 0 ? { "90": "p" + (i + 1) } : {}
    };
  }
  densa.inicio = { nodo: "p0", rumbo: 0 };
  for (const [nombre, datos, modelo] of [
    ["v2", escenarioBase(), glb],
    ["densa", densa, glb],
    ["lenta", { ...escenarioBase(), titulo: "Escena lenta" }, glb],
    ["invalida", { version: 2 }, null],
    ["modelo-roto", { ...escenarioBase(), modelo: "no-existe.glb" }, null]
  ]) {
    const carpeta = path.join(escenas, nombre);
    await mkdir(carpeta, { recursive: true });
    await writeFile(path.join(carpeta, "escenario.json"), JSON.stringify(datos));
    if (modelo) await writeFile(path.join(carpeta, "escena.glb"), modelo);
  }
  glbLento = glb;
  cspBase = cspDeHtml("<!doctype html>");
  servidor = http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      if (pathname.endsWith("/escenas/lenta/escena.glb")) {
        res.writeHead(200, {
          "Content-Type": TIPOS[".glb"], "Content-Length": String(glbLento.length),
          "Content-Security-Policy": cspBase, "Cache-Control": "no-store"
        });
        res.write(glbLento.subarray(0, Math.floor(glbLento.length / 2)));
        setTimeout(() => res.end(glbLento.subarray(Math.floor(glbLento.length / 2))), 700);
        return;
      }
      const ruta = decodeURIComponent(pathname);
      let archivo;
      if (ruta.startsWith("/escenas/")) {
        archivo = path.join(baseTemporal, ruta);
      } else {
        archivo = path.join(VISOR, ruta === "/" ? "index.html" : ruta.slice(1));
      }
      if (!archivo.startsWith(baseTemporal) && !archivo.startsWith(VISOR)) throw Error();
      const datos = await readFile(archivo);
      const tipo = TIPOS[path.extname(archivo)] ?? "application/octet-stream";
      const csp = tipo.startsWith("text/html") ? cspDeHtml(datos.toString("utf8")) : cspBase;
      res.writeHead(200, {
        "Content-Type": tipo, "Cache-Control": "no-store",
        "Content-Security-Policy": csp,
        "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"
      });
      res.end(datos);
    } catch {
      res.writeHead(404, { "Content-Security-Policy": cspBase });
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
  if (baseTemporal) await rm(baseTemporal, { recursive: true, force: true });
});

async function abrir(t, { ruta = "/index.html?escenario=escenas/v2/escenario.json", ...opciones } = {}) {
  const contexto = await navegador.newContext({ locale: "es-ES", viewport: { width: 1000, height: 900 }, ...opciones });
  t.after(() => contexto.close());
  if (opciones.sinWebGL) {
    await contexto.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
        if (/webgl/i.test(String(tipo))) return null;
        return original.call(this, tipo, ...resto);
      };
    });
  }
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(10_000);
  const errores = [];
  pagina.on("pageerror", error => errores.push(error.message));
  await pagina.goto(origen + ruta);
  return { pagina, errores };
}

const estadoEs = (pagina, texto) => pagina.waitForFunction(
  esperado => document.getElementById("estado").textContent === esperado &&
    document.querySelector("button[data-key]:enabled") !== null, texto);
const activos = pagina => pagina.$$eval("button[data-key]:enabled", bs => bs.map(b => b.getAttribute("data-key")));
const hash = buffer => createHash("sha256").update(buffer).digest("hex");

test("Abre una escena v2, avanza, gira, respeta bloqueos y actualiza el plano", async t => {
  const { pagina, errores } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  assert.equal(await pagina.title(), "Escena de prueba · Invisible Engine");
  assert.equal(await pagina.isVisible("#escena3d"), true);
  assert.equal(await pagina.isVisible("#base"), false);
  assert.equal(await pagina.getAttribute("#escena3d", "aria-label"), "Vista desde Entrada hacia el norte");
  assert.equal(await pagina.getAttribute("#escena3d", "role"), "img");
  assert.deepEqual(await activos(pagina), ["ArrowUp", "e", "ArrowLeft", "ArrowRight"]);
  const medidas = await pagina.evaluate(() => {
    const visor = document.querySelector(".visor").getBoundingClientRect();
    return { ratio: visor.width / visor.height, desborda: document.documentElement.scrollWidth > innerWidth };
  });
  assert.ok(Math.abs(medidas.ratio - 16 / 9) < 0.04, JSON.stringify(medidas));
  assert.equal(medidas.desborda, false);
  assert.equal(await pagina.locator("#paths line").count() >= 2, true, "el plano dibuja los caminos");

  const marcador = await pagina.getAttribute("#marker", "transform");
  const inicial = await pagina.locator("#escena3d").screenshot();
  await pagina.keyboard.press("ArrowDown"); // bloqueado: no hay salida al sur
  await pagina.waitForTimeout(100);
  assert.equal(await pagina.textContent("#estado"), "Entrada · Norte");
  await pagina.keyboard.press("ArrowUp");
  await estadoEs(pagina, "Pasillo · Norte");
  await pagina.waitForTimeout(80);
  assert.notEqual(await pagina.getAttribute("#marker", "transform"), marcador);
  assert.notEqual(hash(await pagina.locator("#escena3d").screenshot()), hash(inicial));
  const enPasillo = await pagina.locator("#escena3d").screenshot();
  await pagina.keyboard.press("ArrowRight");
  await estadoEs(pagina, "Pasillo · Este");
  await pagina.waitForTimeout(80);
  assert.match(await pagina.getAttribute("#marker", "transform"), /rotate\(90\)$/);
  assert.notEqual(hash(await pagina.locator("#escena3d").screenshot()), hash(enPasillo));
  await pagina.keyboard.press("ArrowLeft");
  await estadoEs(pagina, "Pasillo · Norte");
  await pagina.keyboard.press("ArrowDown");
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.keyboard.press("ArrowRight");
  await estadoEs(pagina, "Entrada · Este");
  await pagina.keyboard.press("ArrowUp");
  await estadoEs(pagina, "Ala · Este");
  assert.deepEqual(errores, []);
});

test("Entrada rápida: las acciones durante otra se ignoran sin desincronizar estado y cámara", async t => {
  const { pagina, errores } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.$eval("#dur", d => { d.value = "300"; d.dispatchEvent(new Event("input")); });
  await pagina.evaluate(() => {
    for (const key of ["ArrowRight", "ArrowRight", "ArrowUp", "ArrowLeft"]) {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
  });
  await estadoEs(pagina, "Entrada · Este");
  await pagina.waitForTimeout(500);
  assert.equal(await pagina.textContent("#estado"), "Entrada · Este");
  assert.match(await pagina.getAttribute("#marker", "transform"), /rotate\(90\)$/);
  assert.equal(await pagina.getAttribute("#escena3d", "aria-label"), "Vista desde Entrada hacia el este");
  const activosAhora = await activos(pagina);
  assert.ok(activosAhora.includes("ArrowLeft"));
  // El estado y la cámara final coinciden con la pose publicada.
  const foto1 = await pagina.locator("#escena3d").screenshot();
  await pagina.waitForTimeout(200);
  assert.equal(hash(await pagina.locator("#escena3d").screenshot()), hash(foto1));
  assert.deepEqual(errores, []);
});

test("Movimiento reducido: gira y avanza sin animación", async t => {
  const { pagina } = await abrir(t, { reducedMotion: "reduce" });
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.$eval("#dur", d => { d.value = "1200"; d.dispatchEvent(new Event("input")); });
  const inicio = Date.now();
  await pagina.click('[data-key="ArrowRight"]');
  await estadoEs(pagina, "Entrada · Este");
  assert.ok(Date.now() - inicio < 700, "el giro reducido no debe esperar 1200 ms");
  const inicioAvance = Date.now();
  await pagina.click('[data-key="ArrowUp"]');
  await estadoEs(pagina, "Ala · Este");
  assert.ok(Date.now() - inicioAvance < 700, "el avance reducido no debe animarse");
});

test("Táctil: deslizar sobre la escena gira y avanza", async t => {
  const { pagina, errores } = await abrir(t, { hasTouch: true });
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
  await estadoEs(pagina, "Pasillo · Norte");
  await deslizar(80, 5);
  await estadoEs(pagina, "Pasillo · Este");
  assert.deepEqual(errores, []);
});

test("Cartela v2: se abre solo en su vista y bloquea la navegación", async t => {
  const { pagina, errores } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  assert.equal(await pagina.isVisible(".obra"), true);
  await pagina.click(".obra");
  assert.equal(await pagina.textContent("#obraTitulo"), "Cartel de prueba");
  assert.equal(await pagina.textContent("#textoCartela"), "Texto de la cartela de prueba.");
  await pagina.keyboard.press("ArrowRight");
  await pagina.waitForTimeout(300);
  assert.equal(await pagina.textContent("#estado"), "Entrada · Norte");
  await pagina.click("#cartela button");
  await pagina.keyboard.press("ArrowRight");
  await estadoEs(pagina, "Entrada · Este");
  assert.equal(await pagina.isVisible(".obra"), false);
  assert.deepEqual(errores, []);
});

test("Muestra el progreso de carga y ambos idiomas", async t => {
  const { pagina, errores } = await abrir(t, { ruta: "/index.html?escenario=escenas/lenta/escenario.json", locale: "es-ES" });
  await pagina.waitForFunction(() => /Cargando escena 3D… \d+%/.test(document.getElementById("estado").textContent));
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.click("#idioma");
  await pagina.waitForFunction(() => / · North$/.test(document.getElementById("estado").textContent));
  assert.equal(await pagina.getAttribute("#escena3d", "aria-label"), "View from Entrada facing north");
  assert.equal(await pagina.locator('[data-key="ArrowLeft"]').textContent(), "← Turn");
  await pagina.click("#idioma");
  await estadoEs(pagina, "Entrada · Norte");
  assert.deepEqual(errores, []);
});

test("Escena inválida: mensaje claro en español e inglés", async t => {
  const es = await abrir(t, { ruta: "/index.html?escenario=escenas/invalida/escenario.json" });
  await es.pagina.waitForFunction(() => document.getElementById("estado").textContent.includes("Error al cargar"));
  assert.match(await es.pagina.textContent("#estado"), /Campo titulo inválido/);
  const en = await abrir(t, { ruta: "/index.html?escenario=escenas/invalida/escenario.json", locale: "en-US" });
  await en.pagina.waitForFunction(() => document.getElementById("estado").textContent.includes("Error loading"));
  assert.match(await en.pagina.textContent("#estado"), /Invalid field titulo/);
});

test("Fallo del modelo: mensaje claro y reintento con otra escena", async t => {
  const es = await abrir(t, { ruta: "/index.html?escenario=escenas/modelo-roto/escenario.json" });
  await es.pagina.waitForFunction(() => document.getElementById("estado").textContent.includes("Error al cargar"));
  assert.match(await es.pagina.textContent("#estado"), /No se pudo cargar el modelo 3D/);
  const en = await abrir(t, { ruta: "/index.html?escenario=escenas/modelo-roto/escenario.json", locale: "en-US" });
  await en.pagina.waitForFunction(() => document.getElementById("estado").textContent.includes("Error loading"));
  assert.match(await en.pagina.textContent("#estado"), /The 3D model could not be loaded/);
});

test("Sin WebGL: mensaje claro en español e inglés y sin errores de script", async t => {
  const es = await abrir(t, { sinWebGL: true });
  await es.pagina.waitForFunction(() => document.getElementById("estado").textContent.includes("Error al cargar"));
  assert.match(await es.pagina.textContent("#estado"), /Este navegador no tiene WebGL/);
  assert.deepEqual(es.errores, []);
  const en = await abrir(t, { sinWebGL: true, locale: "en-US" });
  await en.pagina.waitForFunction(() => document.getElementById("estado").textContent.includes("Error loading"));
  assert.match(await en.pagina.textContent("#estado"), /This browser has no WebGL/);
  assert.deepEqual(en.errores, []);
});

test("Pérdida y recuperación del contexto WebGL", async t => {
  const { pagina, errores } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.waitForTimeout(300);
  const antes = hash(await pagina.locator("#escena3d").screenshot());
  const extension = await pagina.evaluate(() => {
    const canvas = document.getElementById("escena3d");
    const gl = canvas.getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_lose_context");
    if (!ext) return false;
    window.__extPerdida = ext;
    ext.loseContext();
    return true;
  });
  if (extension === false) return t.skip("WEBGL_lose_context no está disponible");
  await pagina.waitForFunction(() => document.getElementById("estado").textContent.includes("contexto de WebGL"));
  // Sin imagen no se avanza a ciegas ni se pierde el aviso.
  assert.deepEqual(await activos(pagina), []);
  await pagina.keyboard.press("ArrowUp");
  await pagina.waitForTimeout(600);
  assert.match(await pagina.textContent("#estado"), /contexto de WebGL/);
  await pagina.evaluate(() => window.__extPerdida.restoreContext());
  await pagina.waitForFunction(() => document.getElementById("estado").textContent === "Entrada · Norte");
  await pagina.waitForTimeout(500);
  assert.equal(hash(await pagina.locator("#escena3d").screenshot()), antes, "la vista debe volver igual, con sus sombras");
  assert.deepEqual(errores, []);
});

test("Cambiar el tamaño de la ventana no deja la escena en blanco", async t => {
  const { pagina, errores } = await abrir(t);
  await estadoEs(pagina, "Entrada · Norte");
  await pagina.waitForTimeout(300);
  const antes = hash(await pagina.locator("#escena3d").screenshot());
  // Como la barra del navegador en un móvil: cambia la ventana y no la escena.
  await pagina.evaluate(() => window.dispatchEvent(new Event("resize")));
  await pagina.waitForTimeout(300);
  assert.equal(hash(await pagina.locator("#escena3d").screenshot()), antes);
  assert.deepEqual(errores, []);
});

test("Abrir solo el JSON de una escena 3D explica que falta el modelo", async t => {
  for (const [locale, esperado] of [["es-ES", /necesita también su modelo/], ["en-US", /also needs its model/]]) {
    const { pagina, errores } = await abrir(t, { ruta: "/index.html?abrir=1", locale });
    await pagina.setInputFiles("#archivo", {
      name: "escenario.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(escenarioBase()))
    });
    await pagina.waitForFunction(() => document.getElementById("estado").classList.contains("error"));
    assert.match(await pagina.textContent("#estado"), esperado);
    assert.equal(await pagina.isVisible("#selector"), true);
    assert.deepEqual(errores, []);
  }
});

test("El recorrido con fotos no descarga three.js ni el módulo 3D", async t => {
  const contexto = await navegador.newContext({ locale: "es-ES", viewport: { width: 1000, height: 900 } });
  t.after(() => contexto.close());
  const pagina = await contexto.newPage();
  const pedidas = [];
  pagina.on("request", peticion => pedidas.push(peticion.url()));
  await pagina.goto(origen + "/index.html?escenario=escenarios/sala/escenario.json");
  await estadoEs(pagina, "Entrada · Norte");
  assert.equal(pedidas.some(url => /escena3d\.js/.test(url)), false, pedidas.join("\n"));
  // El lienzo 3D está en la página, pero ni se ve ni se interpone.
  assert.equal(await pagina.isVisible("#escena3d"), false);
  assert.equal(await pagina.evaluate(() => {
    const caja = document.querySelector(".visor").getBoundingClientRect();
    return document.elementFromPoint(caja.x + caja.width / 2, caja.y + caja.height / 2).id;
  }), "base");
  assert.equal(pedidas.some(url => /three/i.test(url)), false, pedidas.join("\n"));
});

test("Plano denso: oculta rótulos y reduce puntos y caminos para que se lea", async t => {
  const { pagina, errores } = await abrir(t, { ruta: "/index.html?escenario=escenas/densa/escenario.json" });
  await estadoEs(pagina, "Entrada · Norte");
  const plano = await pagina.evaluate(() => {
    const textos = [...document.querySelectorAll("#nodes text")];
    const circulos = [...document.querySelectorAll("#nodes circle")];
    const lineas = [...document.querySelectorAll("#paths line")];
    return {
      textos: textos.length,
      ocultos: textos.every(t => getComputedStyle(t).display === "none"),
      radio: Math.max(...circulos.map(c => Number(c.getAttribute("r")))),
      borde: Math.max(...circulos.map(c => parseFloat(c.style.strokeWidth))),
      camino: lineas.length ? parseFloat(lineas[0].style.strokeWidth) : 0
    };
  });
  assert.equal(plano.textos, 45);
  assert.equal(plano.ocultos, true);
  assert.ok(plano.radio < 2, JSON.stringify(plano));
  assert.ok(plano.borde < 1, JSON.stringify(plano));
  assert.ok(plano.camino > 0 && plano.camino < 1, JSON.stringify(plano));
  assert.deepEqual(errores, []);
});
