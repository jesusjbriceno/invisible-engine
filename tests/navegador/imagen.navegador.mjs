// Pruebas de la imagen servida por nginx en Chromium:
//   IMAGEN_URL=http://127.0.0.1:<puerto> node --test tests/navegador/imagen.navegador.mjs
// Sin IMAGEN_URL se omiten: la imagen se arranca con scripts/probar-imagen.mjs
// o a mano. La extensión .navegador.mjs las deja fuera de `npm run check`.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE = (process.env.IMAGEN_URL || "").replace(/\/+$/, "");
const omitir = BASE ? false : "define IMAGEN_URL con la URL de la imagen en marcha";

let navegador;

before(async () => {
  if (!BASE) return;
  navegador = await chromium.launch();
});

after(async () => {
  await navegador?.close();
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
  pagina.on("console", mensaje => {
    if (mensaje.type() === "error" && !mensaje.location().url.endsWith("/favicon.ico")) {
      errores.push(mensaje.text());
    }
  });
  t.after(() => pagina.close().catch(() => {}));
  return { pagina, errores };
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
    // `ready` no se resuelve nunca si el registro falla: se consulta el estado.
    const registro = await navigator.serviceWorker.getRegistration();
    return !!navigator.serviceWorker.controller && !!registro?.active &&
      registro.active.state === "activated" && !registro.waiting && !registro.installing;
  });

test("Imagen: visor, manifiesto e imágenes data:/blob: sin errores de CSP", { skip: omitir }, async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await nuevaPagina(t, contexto);
  await pagina.goto(BASE + "/");
  await pagina.locator('button[data-key="ArrowUp"]:enabled').waitFor();
  assert.match(await pagina.title(), /Invisible Engine/);

  const manifiesto = await pagina.evaluate(async () => {
    const enlace = document.querySelector('link[rel="manifest"]');
    const respuesta = await fetch(enlace.href);
    return {
      href: enlace.href,
      estado: respuesta.status,
      tipo: respuesta.headers.get("content-type"),
      nombre: (await respuesta.json()).name
    };
  });
  assert.match(manifiesto.href, /\/manifest\.webmanifest$/);
  assert.equal(manifiesto.estado, 200);
  assert.match(manifiesto.tipo ?? "", /^application\/manifest\+json/);
  assert.match(manifiesto.nombre, /Invisible/);

  const imagenes = await pagina.evaluate(async () => {
    const cargar = src => new Promise((resolve, reject) => {
      const imagen = new Image();
      imagen.onload = () => resolve(true);
      imagen.onerror = () => reject(new Error("no cargó " + src.slice(0, 30)));
      imagen.src = src;
      document.body.append(imagen);
    });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>';
    const dato = "data:image/svg+xml," + encodeURIComponent(svg);
    const blob = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    return Promise.all([cargar(dato), cargar(blob)]);
  });
  assert.deepEqual(imagenes, [true, true]);

  await esperarServiceWorker(pagina);
  assert.equal(await pagina.evaluate(() => new URL(navigator.serviceWorker.controller.scriptURL).pathname), "/sw.js");
  assert.deepEqual(errores, []);
});

test("Imagen: visor sin conexión tras la primera visita", { skip: omitir }, async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await nuevaPagina(t, contexto);
  await pagina.goto(BASE + "/");
  await esperarServiceWorker(pagina);
  await pagina.locator('button[data-key="ArrowUp"]:enabled').waitFor();

  await contexto.setOffline(true);
  await pagina.reload();
  const avanzar = pagina.locator('button[data-key="ArrowUp"]:enabled');
  await avanzar.waitFor();
  const inicial = await pagina.getAttribute("#marker", "transform");
  await avanzar.click();
  await pagina.waitForFunction(antes => document.getElementById("marker").getAttribute("transform") !== antes, inicial);
  assert.deepEqual(errores, []);
});

test("Imagen: Studio arranca con su CSP, funciona sin conexión y bloquea scripts ajenos", { skip: omitir }, async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await nuevaPagina(t, contexto);
  await pagina.goto(BASE + "/studio/");
  await pagina.waitForFunction(() => typeof ProyectoStudio === "object" && !document.body.inert);
  assert.equal(await pagina.title(), "Invisible Engine · Studio");

  assert.deepEqual(errores, []);
  const antesDeInyectar = errores.length;
  const ajeno = await pagina.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.ajenoImagen = true";
    document.body.append(script);
    return window.ajenoImagen === true;
  });
  assert.equal(ajeno, false);
  // El bloqueo intencionado deja el aviso de CSP en consola; no es un fallo de la página.
  const avisos = errores.splice(antesDeInyectar);
  assert.ok(avisos.every(aviso => /Content Security Policy/.test(aviso)), avisos.join("\n"));

  await esperarServiceWorker(pagina);
  await pagina.locator("#title").fill("Borrador sin red");
  await pagina.locator("#title").press("Tab");
  await pagina.waitForFunction(() => document.getElementById("status").textContent.includes("Borrador guardado automáticamente"));

  await contexto.setOffline(true);
  await pagina.reload();
  await pagina.waitForFunction(() => document.getElementById("status").textContent.includes("Borrador restaurado"));
  assert.equal(await pagina.inputValue("#title"), "Borrador sin red");
  assert.equal(await pagina.evaluate(() => typeof ProyectoStudio === "object"), true);
  assert.deepEqual(errores, []);
});
