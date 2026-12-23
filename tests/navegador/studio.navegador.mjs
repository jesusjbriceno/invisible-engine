// Pruebas del guardado automático de Studio en Chromium.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { crearServidor } from "../../servir-visor.mjs";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DA8J8BAAf/Af8Bf4mnAAAAAElFTkSuQmCC";
const ESTADO_GUARDADO = "Borrador guardado automáticamente";
const ESTADO_RESTAURADO = "Borrador restaurado";

let navegador;
let servidor;
let origen;

before(async () => {
  servidor = crearServidor({ env: {} });
  await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
  origen = "http://127.0.0.1:" + servidor.address().port;
  navegador = await chromium.launch();
});

after(async () => {
  await navegador?.close();
  servidor?.closeAllConnections();
  servidor?.close();
});

async function abrirStudio(t, contexto) {
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(10_000);
  t.after(() => pagina.close().catch(() => {}));
  const errores = [];
  pagina.on("pageerror", error => errores.push(error.message));
  pagina.on("console", mensaje => {
    if (mensaje.type() === "error" && !mensaje.location().url.endsWith("/favicon.ico")) {
      errores.push(mensaje.text());
    }
  });
  await pagina.goto(origen + "/studio/index.html");
  return { pagina, errores };
}

async function nuevoContexto(t) {
  const contexto = await navegador.newContext();
  t.after(() => contexto.close());
  return contexto;
}

const esperarEstado = (pagina, texto) =>
  pagina.waitForFunction(esperado => document.getElementById("status").textContent.includes(esperado), texto);

async function cambiarTitulo(pagina, texto) {
  await pagina.locator("#title").fill(texto);
  await pagina.locator("#title").press("Tab");
}

const avisaAlCerrar = pagina =>
  pagina.evaluate(() => {
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    return evento.defaultPrevented;
  });

async function subirFoto(pagina) {
  const [selector] = await Promise.all([
    pagina.waitForEvent("filechooser"),
    pagina.click("#upload")
  ]);
  await selector.setFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") });
}

const leerGuardado = (pagina, clave = "borrador") =>
  pagina.evaluate(
    clave =>
      new Promise((resolve, reject) => {
        const solicitud = indexedDB.open("invisible-engine-studio", 1);
        solicitud.onerror = () => reject(solicitud.error);
        solicitud.onsuccess = () => {
          const db = solicitud.result;
          const transaccion = db.transaction("borradores", "readonly");
          const peticion = transaccion.objectStore("borradores").get(clave);
          peticion.onerror = () => reject(peticion.error);
          peticion.onsuccess = () => {
            db.close();
            resolve(peticion.result ?? null);
          };
        };
      }),
    clave
  );

test("Guardado automático: editar, deshacer, subir foto, recargar y restaurar", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);

  await cambiarTitulo(pagina, "Mapa guardado");
  assert.equal(await avisaAlCerrar(pagina), true, "avisa mientras el guardado está pendiente");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  assert.equal(await avisaAlCerrar(pagina), false);

  await pagina.click("#undo");
  await pagina.waitForFunction(() => document.getElementById("title").value === "Mi primer mapa");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  await pagina.reload();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.inputValue("#title"), "Mi primer mapa");
  assert.equal(await pagina.evaluate(() => dirty), true);
  assert.equal(await avisaAlCerrar(pagina), false);

  await cambiarTitulo(pagina, "Mapa final");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  await subirFoto(pagina);
  await pagina.waitForFunction(() => !document.getElementById("photo").hidden);
  await pagina.waitForFunction(() => !autoguardado.debeAvisarAlCerrar());
  assert.match(await pagina.textContent("#status"), /Vista añadida/, "guardar no tapa otros mensajes");

  await pagina.reload();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.inputValue("#title"), "Mapa final");
  assert.equal(await pagina.getAttribute("#photo", "hidden"), null);
  assert.match(await pagina.getAttribute("#photo", "src"), /^data:image\/png;base64,/);
  assert.equal(await pagina.evaluate(() => dirty), true);
  assert.equal(await avisaAlCerrar(pagina), false);
  assert.deepEqual(errores, []);
});

test("Studio no admite ediciones hasta recuperar el borrador", async t => {
  const contexto = await nuevoContexto(t);
  const primera = await abrirStudio(t, contexto);
  await cambiarTitulo(primera.pagina, "Con muchas fotos");
  await esperarEstado(primera.pagina, ESTADO_GUARDADO);
  await primera.pagina.close();

  await contexto.addInitScript(() => {
    const original = IDBFactory.prototype.open;
    window.soltar = [];
    IDBFactory.prototype.open = function (...args) {
      const solicitud = original.apply(this, args);
      let manejador;
      Object.defineProperty(solicitud, "onsuccess", { set: f => { manejador = f; } });
      solicitud.addEventListener("success", e => window.soltar.push(() => manejador.call(solicitud, e)));
      return solicitud;
    };
  });
  const { pagina, errores } = await abrirStudio(t, contexto);
  await pagina.waitForFunction(() => window.soltar.length > 0);
  assert.equal(await pagina.evaluate(() => document.body.inert), true);
  await pagina.evaluate(() => window.soltar.forEach(f => f()));
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.evaluate(() => document.body.inert), false);
  assert.equal(await pagina.inputValue("#title"), "Con muchas fotos");
  assert.deepEqual(errores, []);
});

test("Nuevo: cancelar no toca el borrador y aceptar lo sustituye", async t => {
  const contexto = await nuevoContexto(t);
  const { pagina, errores } = await abrirStudio(t, contexto);
  await cambiarTitulo(pagina, "Antes de reiniciar");
  await esperarEstado(pagina, ESTADO_GUARDADO);

  let mensaje = "";
  pagina.once("dialog", dialogo => {
    mensaje = dialogo.message();
    dialogo.dismiss();
  });
  await pagina.click("#reset");
  await pagina.waitForTimeout(200);
  assert.match(mensaje, /Descartar/);
  assert.equal(await pagina.inputValue("#title"), "Antes de reiniciar");

  await pagina.reload();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.inputValue("#title"), "Antes de reiniciar");

  pagina.once("dialog", dialogo => dialogo.accept());
  const alSustituir = await pagina.evaluate(() => {
    document.getElementById("reset").click();
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    return evento.defaultPrevented;
  });
  assert.equal(alSustituir, true, "avisa si se cierra antes de sustituir el borrador");
  await pagina.waitForFunction(() => document.getElementById("title").value === "Mi primer mapa");
  await esperarEstado(pagina, ESTADO_GUARDADO);

  await pagina.reload();
  await esperarEstado(pagina, ESTADO_RESTAURADO);
  assert.equal(await pagina.inputValue("#title"), "Mi primer mapa");
  assert.equal(await pagina.evaluate(() => dirty), true);
  assert.deepEqual(errores, []);
});

test("Sin IndexedDB Studio funciona y avisa una vez de que no puede guardar", async t => {
  const contexto = await nuevoContexto(t);
  await contexto.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { configurable: true, value: undefined });
  });
  const { pagina, errores } = await abrirStudio(t, contexto);
  await esperarEstado(pagina, "No se puede guardar automáticamente");
  assert.equal(await pagina.getAttribute("#status", "class"), "warning");
  assert.equal(await pagina.inputValue("#title"), "Mi primer mapa");

  await cambiarTitulo(pagina, "Sin almacén");
  assert.equal(await pagina.inputValue("#title"), "Sin almacén");
  await pagina.waitForTimeout(1200);
  assert.equal(await avisaAlCerrar(pagina), true);

  await Promise.all([pagina.waitForEvent("download"), pagina.click("#save")]);
  assert.equal(await avisaAlCerrar(pagina), false, "ya descargado, no hay nada que perder");
  assert.deepEqual(errores, []);
});

test("Con dos pestañas solo guarda la primera y la otra avisa sin sobrescribir", async t => {
  const contexto = await nuevoContexto(t);
  const primera = await abrirStudio(t, contexto);
  await cambiarTitulo(primera.pagina, "Pestaña uno");
  await esperarEstado(primera.pagina, ESTADO_GUARDADO);

  const segunda = await abrirStudio(t, contexto);
  await esperarEstado(segunda.pagina, "Otra pestaña");
  assert.equal(await segunda.pagina.getAttribute("#status", "class"), "warning");

  await cambiarTitulo(segunda.pagina, "Pestaña dos");
  await segunda.pagina.waitForTimeout(1300);
  assert.equal(await segunda.pagina.inputValue("#title"), "Pestaña dos");

  await primera.pagina.reload();
  await esperarEstado(primera.pagina, ESTADO_RESTAURADO);
  assert.equal(await primera.pagina.inputValue("#title"), "Pestaña uno");
  assert.deepEqual(primera.errores, []);
  assert.deepEqual(segunda.errores, []);
});

test("Un borrador guardado dañado no impide arrancar ni se borra sin avisar", async t => {
  const contexto = await nuevoContexto(t);
  const semilla = await contexto.newPage();
  await semilla.goto(origen + "/index.html");
  await semilla.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const solicitud = indexedDB.open("invisible-engine-studio", 1);
        solicitud.onupgradeneeded = () => {
          if (!solicitud.result.objectStoreNames.contains("borradores")) {
            solicitud.result.createObjectStore("borradores");
          }
        };
        solicitud.onerror = () => reject(solicitud.error);
        solicitud.onsuccess = () => {
          const db = solicitud.result;
          const transaccion = db.transaction("borradores", "readwrite");
          transaccion.objectStore("borradores").put("{borrador roto", "borrador");
          transaccion.oncomplete = () => {
            db.close();
            resolve();
          };
          transaccion.onerror = () => reject(transaccion.error);
        };
      })
  );
  await semilla.close();

  const { pagina, errores } = await abrirStudio(t, contexto);
  await esperarEstado(pagina, "dañado");
  assert.equal(await pagina.getAttribute("#status", "class"), "warning");
  assert.equal(await pagina.inputValue("#title"), "Mi primer mapa");
  await pagina.waitForTimeout(1300);
  assert.equal(await leerGuardado(pagina), "{borrador roto");
  assert.equal(await leerGuardado(pagina, "borrador-apartado"), "{borrador roto");

  await cambiarTitulo(pagina, "Después del daño");
  await esperarEstado(pagina, ESTADO_GUARDADO);
  assert.equal(JSON.parse(await leerGuardado(pagina)).title, "Después del daño");
  assert.equal(await leerGuardado(pagina, "borrador-apartado"), "{borrador roto");
  assert.deepEqual(errores, []);
});
